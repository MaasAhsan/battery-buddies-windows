//! Which programs are busy, and where the taskbar is.
use crate::say;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Instant;
use windows::core::{w, BOOL, PCWSTR, PWSTR};
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::Storage::FileSystem::*;
use windows::Win32::System::Diagnostics::ToolHelp::*;
use windows::Win32::System::Threading::*;
use windows::Win32::UI::WindowsAndMessaging::*;

type Used = HashMap<u32, (String, u64)>;
static PAST: Mutex<Vec<(Instant, Used)>> = Mutex::new(Vec::new());

struct Handle(HANDLE);
impl Drop for Handle { fn drop(&mut self) { unsafe { let _ = CloseHandle(self.0); } } }
fn open(pid: u32) -> Option<Handle> { unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok().map(Handle) } }
fn exe(h: &Handle) -> Option<String> {
    let mut b = [0u16; 1024];
    let mut n = b.len() as u32;
    unsafe { QueryFullProcessImageNameW(h.0, PROCESS_NAME_WIN32, PWSTR(b.as_mut_ptr()), &mut n).ok()?; }
    Some(String::from_utf16_lossy(&b[..n as usize]))
}
fn read() -> Used {
    let mut out = Used::new();
    unsafe {
        let Ok(s) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0).map(Handle) else { return out };
        let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut more = Process32FirstW(s.0, &mut e).is_ok();
        while more {
            if let Some(h) = open(e.th32ProcessID) {
                let (mut a, mut b, mut k, mut u) = Default::default();
                if let (Some(x), true) = (exe(&h), GetProcessTimes(h.0, &mut a, &mut b, &mut k, &mut u).is_ok()) {
                    let t = |f: FILETIME| (f.dwHighDateTime as u64) << 32 | f.dwLowDateTime as u64;
                    out.insert(e.th32ProcessID, (x, t(k) + t(u)));
                }
            }
            more = Process32NextW(s.0, &mut e).is_ok();
        }
    }
    out
}
pub fn sample() {
    let mut p = PAST.lock().unwrap();
    if p.last().is_some_and(|l| l.0.elapsed().as_secs() < 5) { return }
    p.push((Instant::now(), read()));
    p.retain(|x| x.0.elapsed().as_secs() < 400);
}
pub fn forget() { PAST.lock().unwrap().clear() }

/// Every window a person can see and close, with its process.
fn windows() -> Vec<(HWND, u32)> {
    unsafe extern "system" fn each(h: HWND, l: LPARAM) -> BOOL {
        let list = &mut *(l.0 as *mut Vec<(HWND, u32)>);
        let mut cloaked = 0u32;
        let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut cloaked as *mut _ as _, 4);
        if IsWindowVisible(h).as_bool() && cloaked == 0 && GetWindow(h, GW_OWNER).unwrap_or_default().is_invalid() && GetWindowTextLengthW(h) > 0
            && GetWindowLongPtrW(h, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0 == 0 {
            let mut pid = 0;
            GetWindowThreadProcessId(h, Some(&mut pid));
            list.push((h, pid));
        }
        true.into()
    }
    let mut v = Vec::new();
    unsafe { let _ = EnumWindows(Some(each), LPARAM(&mut v as *mut _ as isize)); }
    v
}
fn wide(s: &str) -> Vec<u16> { s.encode_utf16().chain([0]).collect() }
/// "Google Chrome" for chrome.exe, from the file's own description.
fn name(path: &str) -> String {
    let stem = path.rsplit('\\').next().unwrap_or(path).trim_end_matches(".exe").to_string();
    unsafe {
        let p = wide(path);
        let n = GetFileVersionInfoSizeW(PCWSTR(p.as_ptr()), None);
        if n == 0 { return stem }
        let mut b = vec![0u8; n as usize];
        if GetFileVersionInfoW(PCWSTR(p.as_ptr()), None, n, b.as_mut_ptr() as _).is_err() { return stem }
        let (mut v, mut len) = (std::ptr::null_mut(), 0u32);
        if !VerQueryValueW(b.as_ptr() as _, w!("\\VarFileInfo\\Translation"), &mut v, &mut len).as_bool() || len < 4 { return stem }
        let (lang, page) = (*(v as *const u16), *(v as *const u16).add(1));
        let q = wide(&format!("\\StringFileInfo\\{lang:04x}{page:04x}\\FileDescription"));
        if !VerQueryValueW(b.as_ptr() as _, PCWSTR(q.as_ptr()), &mut v, &mut len).as_bool() || len < 2 { return stem }
        let s = String::from_utf16_lossy(std::slice::from_raw_parts(v as *const u16, len as usize - 1));
        let s = s.trim_matches(['\0', ' ']).to_string();
        if s.is_empty() || s.len() > 40 { stem } else { s }
    }
}
/// The app with windows that used the most processor time lately. `share` is part of the whole processor, 0 to 1.
pub fn busiest() -> Value {
    let p = PAST.lock().unwrap();
    let none = |span: f64| json!({"t":"busy","app":null,"span":span});
    let (Some(a), Some(b)) = (p.first(), p.last()) else { return none(0.0) };
    let span = b.0.duration_since(a.0).as_secs_f64();
    if span < 4.0 { return none(span) }
    let cores = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1) as f64;
    let mut sum: HashMap<&str, u64> = HashMap::new();
    for (id, (x, t)) in &b.1 { if let Some((y, u)) = a.1.get(id) { if x == y && t > u { *sum.entry(x).or_default() += t - u } } }
    let me = std::env::current_exe().ok().and_then(|p| p.parent().map(|p| p.to_string_lossy().to_lowercase())).unwrap_or_default();
    // the app itself lives in the folder above the helper's
    let home = me.rsplit_once("\\resources").map(|x| x.0.to_string()).unwrap_or(me);
    let open: std::collections::HashSet<&str> = windows().iter().filter_map(|(_, id)| b.1.get(id).map(|x| x.0.as_str())).collect();
    let front = unsafe { let mut id = 0; GetWindowThreadProcessId(GetForegroundWindow(), Some(&mut id)); b.1.get(&id).map(|x| x.0.as_str()) };
    let best = sum.into_iter().filter(|(x, _)| { let l = x.to_lowercase(); open.contains(x) && !l.ends_with("\\explorer.exe") && !l.starts_with(&home) }).max_by_key(|x| x.1);
    let Some((x, t)) = best else { return none(span) };
    json!({"t":"busy","span":span,"app":{"exe":x,"name":name(x),"share":t as f64 / 1e7 / span / cores,"front":front == Some(x)}})
}
/// Asks an app to close, the same as its own X, so it can still ask about unsaved work.
pub fn close(path: &str) {
    if path.is_empty() { return }
    let mut asked = 0;
    for (h, id) in windows() { if open(id).and_then(|p| exe(&p)).as_deref() == Some(path) { unsafe { if PostMessageW(Some(h), WM_CLOSE, WPARAM(0), LPARAM(0)).is_ok() { asked += 1 } } } }
    let path = path.to_string();
    if asked > 0 { std::thread::spawn(move || for _ in 0..40 {
        std::thread::sleep(std::time::Duration::from_millis(250));
        if !windows().iter().any(|(_, id)| open(*id).and_then(|p| exe(&p)).as_deref() == Some(&path)) { forget(); say(json!({"t":"closed","name":name(&path)})); return }
    }); }
}

fn rect(h: HWND) -> Option<[i32; 4]> { let mut r = RECT::default(); unsafe { GetWindowRect(h, &mut r).ok()?; } Some([r.left, r.top, r.right, r.bottom]) }
fn class(h: HWND) -> String { let mut b = [0u16; 128]; let n = unsafe { GetClassNameW(h, &mut b) }; String::from_utf16_lossy(&b[..n.max(0) as usize]) }
/// Follows a taskbar that hides itself while it slides, so the character can ride along. Costs next to nothing for one that stays put.
pub fn follow_bar() {
    use windows::Win32::UI::Shell::{SHAppBarMessage, ABM_GETSTATE, ABS_AUTOHIDE, APPBARDATA};
    use std::time::{Duration, Instant};
    loop {
        let mut d = APPBARDATA { cbSize: std::mem::size_of::<APPBARDATA>() as u32, ..Default::default() };
        if unsafe { SHAppBarMessage(ABM_GETSTATE, &mut d) } as u32 & ABS_AUTOHIDE == 0 { std::thread::sleep(Duration::from_secs(3)); continue }
        let Ok(bar) = (unsafe { FindWindowW(w!("Shell_TrayWnd"), None) }) else { std::thread::sleep(Duration::from_secs(3)); continue };
        let tray = unsafe { FindWindowExW(Some(bar), None, w!("TrayNotifyWnd"), None).ok() };
        let (mut last, since, mut moved) = (rect(bar), Instant::now(), None::<Instant>);
        // look again now and then whether it still hides itself, but never in the middle of a slide
        while since.elapsed().as_secs() < 5 || moved.is_some() {
            let r = rect(bar);
            if r.is_none() { break }
            if r != last { last = r; moved = Some(Instant::now()); say(json!({"t":"bar","bar":r,"tray":tray.and_then(rect)})); }
            if moved.is_some_and(|m| m.elapsed().as_millis() > 400) { moved = None }
            std::thread::sleep(Duration::from_millis(if moved.is_some() { 8 } else { 40 }));
        }
    }
}
/// The taskbar, its corner with the clock, and whether the window in front fills the main screen. All in real pixels.
pub fn place() -> Value {
    unsafe {
        let bar = FindWindowW(w!("Shell_TrayWnd"), None).ok();
        let tray = bar.and_then(|b| FindWindowExW(Some(b), None, w!("TrayNotifyWnd"), None).ok());
        let shown = bar.is_some_and(|b| IsWindowVisible(b).as_bool());
        let f = GetForegroundWindow();
        let (mut full, mut large) = (false, false);
        if !f.is_invalid() {
            let m = MonitorFromWindow(f, MONITOR_DEFAULTTONEAREST);
            let mut i = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
            let mut pid = 0;
            GetWindowThreadProcessId(f, Some(&mut pid));
            let c = class(f);
            if GetMonitorInfoW(m, &mut i).as_bool() && i.dwFlags & 1 == 1 && !["#32769", "Progman", "WorkerW", "Shell_TrayWnd", "XamlExplorerHostIslandWindow", "Windows.UI.Core.CoreWindow"].contains(&c.as_str()) {
                if let Some(r) = rect(f) {
                    large = IsZoomed(f).as_bool();
                    full = !large && r[0] <= i.rcMonitor.left && r[1] <= i.rcMonitor.top && r[2] >= i.rcMonitor.right && r[3] >= i.rcMonitor.bottom;
                }
            }
        }
        json!({"t":"place","bar":bar.and_then(rect),"tray":tray.and_then(rect),"shown":shown,"full":full,"large":large})
    }
}

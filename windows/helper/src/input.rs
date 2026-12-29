//! Everything that needs a message loop: the keyboard while you clean it, fingers on the touchpad's edges, and the lid.
use crate::{levels, power, say, trouble};
use serde_json::json;
use std::cell::RefCell;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering::SeqCst};
use std::sync::{mpsc, Mutex};
use std::time::{Duration, Instant};
use windows::core::w;
use windows::Win32::Devices::HumanInterfaceDevice::*;
use windows::Win32::Foundation::*;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Power::{RegisterPowerSettingNotification, POWERBROADCAST_SETTING};
use windows::Win32::System::SystemServices::GUID_LIDSWITCH_STATE_CHANGE;
use windows::Win32::UI::Accessibility::{SetWinEventHook, HWINEVENTHOOK};
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::Input::*;
use windows::Win32::UI::WindowsAndMessaging::*;

const CLEAN: u32 = WM_APP + 1;
const EDGES: u32 = WM_APP + 2;
const LENGTH: u32 = 60;
static WINDOW: AtomicIsize = AtomicIsize::new(0);
static HOLD: AtomicBool = AtomicBool::new(false);

fn tell(m: u32, on: bool) {
    let h = WINDOW.load(SeqCst);
    if h != 0 { unsafe { let _ = PostMessageW(Some(HWND(h as _)), m, WPARAM(on as usize), LPARAM(0)); } }
}
pub fn clean(on: bool) { tell(CLEAN, on) }
pub fn edges(on: bool) { tell(EDGES, on) }
pub fn button_down() -> bool {
    // people who swapped their buttons drag with the other one
    unsafe { let k = if GetSystemMetrics(SM_SWAPBUTTON) != 0 { VK_RBUTTON } else { VK_LBUTTON }; GetAsyncKeyState(k.0 as i32) < 0 }
}

#[derive(Default)]
struct Local { keys: Option<HHOOK>, until: Option<Instant>, esc: Option<Instant>, mouse: Option<HHOOK>, pads: HashMap<isize, Option<Pad>> }
thread_local!(static L: RefCell<Local> = RefCell::new(Local::default()));

pub fn start() {
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || unsafe {
        let i = GetModuleHandleW(None).unwrap_or_default();
        let c = WNDCLASSW { lpfnWndProc: Some(proc), hInstance: i.into(), lpszClassName: w!("BatteryBuddiesHelper"), ..Default::default() };
        RegisterClassW(&c);
        match CreateWindowExW(WINDOW_EX_STYLE(0), c.lpszClassName, w!(""), WINDOW_STYLE(0), 0, 0, 0, 0, Some(HWND_MESSAGE), None, Some(i.into()), None) {
            Ok(h) => { WINDOW.store(h.0 as isize, SeqCst); let _ = RegisterPowerSettingNotification(HANDLE(h.0), &GUID_LIDSWITCH_STATE_CHANGE, REGISTER_NOTIFICATION_FLAGS(0)); }
            Err(e) => trouble("window", e),
        }
        let _ = SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, None, Some(front), 0, 0, WINEVENT_OUTOFCONTEXT);
        let _ = tx.send(());
        let mut m = MSG::default();
        while GetMessageW(&mut m, None, 0, 0).as_bool() { DispatchMessageW(&m); }
    });
    let _ = rx.recv_timeout(Duration::from_secs(3));
}

/// Clicking the taskbar lifts it over the character: the app puts itself back on top.
unsafe extern "system" fn front(_: HWINEVENTHOOK, _: u32, _: HWND, _: i32, _: i32, _: u32, _: u32) { say(json!({"t":"front"})) }

unsafe extern "system" fn proc(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    match m {
        CLEAN => clean_now(h, w.0 != 0, "done"),
        EDGES => edges_now(h, w.0 != 0),
        WM_TIMER => {
            let end = L.with_borrow(|x| (x.until.is_some_and(|u| Instant::now() >= u), x.esc.is_some_and(|e| e.elapsed().as_secs_f32() >= 3.0)));
            if end.0 { clean_now(h, false, "time") } else if end.1 { clean_now(h, false, "escape") }
        }
        WM_INPUT => { touch(HRAWINPUT(l.0 as _)); return DefWindowProcW(h, m, w, l) }
        WM_POWERBROADCAST if w.0 as u32 == PBT_POWERSETTINGCHANGE && l.0 != 0 => {
            let p = &*(l.0 as *const POWERBROADCAST_SETTING);
            if p.PowerSetting == GUID_LIDSWITCH_STATE_CHANGE { power::LID.store(p.Data[0].min(1), SeqCst) }
        }
        _ => return DefWindowProcW(h, m, w, l),
    }
    LRESULT(0)
}

// MARK: cleaning. Presses are swallowed, never looked at: only Esc is noticed, to stop early. Releases go through, so no key gets stuck.
unsafe extern "system" fn key(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if code >= 0 {
        let k = &*(l.0 as *const KBDLLHOOKSTRUCT);
        let down = matches!(w.0 as u32, WM_KEYDOWN | WM_SYSKEYDOWN);
        if k.vkCode == VK_ESCAPE.0 as u32 { L.with_borrow_mut(|x| if down { x.esc.get_or_insert_with(Instant::now); } else { x.esc = None }) }
        if down { return LRESULT(1) }
    }
    CallNextHookEx(None, code, w, l)
}
unsafe fn clean_now(h: HWND, on: bool, why: &str) {
    let was = L.with_borrow(|x| x.keys);
    if on && was.is_none() {
        match SetWindowsHookExW(WH_KEYBOARD_LL, Some(key), None, 0) {
            Ok(k) => {
                L.with_borrow_mut(|x| { x.keys = Some(k); x.esc = None; x.until = Some(Instant::now() + Duration::from_secs(LENGTH as u64)) });
                SetTimer(Some(h), 1, 200, None);
                say(json!({"t":"clean","on":true,"seconds":LENGTH}));
            }
            Err(e) => say(json!({"t":"clean","on":false,"error":e.message()})),
        }
    } else if let (false, Some(k)) = (on, was) {
        let _ = UnhookWindowsHookEx(k);
        let _ = KillTimer(Some(h), 1);
        L.with_borrow_mut(|x| { x.keys = None; x.until = None; x.esc = None });
        say(json!({"t":"clean","on":false,"why":why}));
    }
}

// MARK: touchpad edges. All sizes in millimetres.
#[derive(Clone, Copy, PartialEq)]
pub enum Side { Left, Right }
#[derive(Clone, Copy)]
pub struct Finger { pub id: u32, pub x: f64, pub y: f64 }
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Event { Begin, Move(f64), End }
enum State { Ready, Landed(Side, Finger), Sliding(Side, Finger), Ignored }
const STRIP: f64 = 8.0;
const DRIFT: f64 = 16.0;
const TRAVEL: f64 = 62.0;

/// Decides whether one finger is sliding along the very left or right edge. y grows towards you.
pub struct Slide { state: State, pub holding: bool, pub side: Side }
impl Slide {
    pub fn new() -> Self { Slide { state: State::Ready, holding: false, side: Side::Left } }
    fn give_up(&mut self, s: State) -> Option<Event> {
        self.holding = false;
        let was = std::mem::replace(&mut self.state, s);
        matches!(was, State::Sliding(..)).then_some(Event::End)
    }
    pub fn feed(&mut self, f: &[Finger], width: f64) -> Option<Event> {
        if f.is_empty() { return self.give_up(State::Ready) }
        // a second finger means scrolling, zooming or a swipe
        if f.len() > 1 { return self.give_up(State::Ignored) }
        let p = f[0];
        match self.state {
            State::Ignored => None,
            State::Ready => {
                let side = if p.x < STRIP { Some(Side::Left) } else if p.x > width - STRIP { Some(Side::Right) } else { None };
                self.state = match side { Some(s) => { self.side = s; State::Landed(s, p) } None => State::Ignored };
                None
            }
            State::Landed(s, from) => {
                let (x, y) = ((p.x - from.x).abs(), (p.y - from.y).abs());
                if p.id != from.id || x > 2.5 && x * 2.0 > y { return self.give_up(State::Ignored) }
                if y > 0.6 && y > x * 2.0 { self.holding = true }
                if y > 3.0 && y > x * 2.0 { self.state = State::Sliding(s, p); return Some(Event::Begin) }
                None
            }
            State::Sliding(s, from) => {
                if p.id != from.id || (if s == Side::Left { p.x } else { width - p.x }) > DRIFT { return self.give_up(State::Ignored) }
                let y = from.y - p.y;
                if y.abs() < 0.05 { return None }
                self.state = State::Sliding(s, p);
                Some(Event::Move(y / TRAVEL))
            }
        }
    }
}

struct Axis { min: i32, scale: f64 }
struct Pad { data: Vec<u64>, fingers: Vec<u16>, x: Axis, y: Axis, width: f64, slide: Slide, seen: Vec<Finger>, due: u32, level: Option<f64> }
impl Pad {
    unsafe fn new(dev: HANDLE) -> Option<Pad> {
        let mut n = 0u32;
        GetRawInputDeviceInfoW(Some(dev), RIDI_PREPARSEDDATA, None, &mut n);
        if n == 0 { return None }
        let mut data = vec![0u64; n as usize / 8 + 1];
        if GetRawInputDeviceInfoW(Some(dev), RIDI_PREPARSEDDATA, Some(data.as_mut_ptr() as _), &mut n) as i32 <= 0 { return None }
        let pre = PHIDP_PREPARSED_DATA(data.as_ptr() as isize);
        let mut caps = HIDP_CAPS::default();
        if HidP_GetCaps(pre, &mut caps) != HIDP_STATUS_SUCCESS || caps.NumberInputValueCaps == 0 { return None }
        let mut v = vec![HIDP_VALUE_CAPS::default(); caps.NumberInputValueCaps as usize];
        let mut n = caps.NumberInputValueCaps;
        if HidP_GetValueCaps(HidP_Input, v.as_mut_ptr(), &mut n, pre) != HIDP_STATUS_SUCCESS { return None }
        let axis = |c: &HIDP_VALUE_CAPS, usual: f64| {
            let logical = (c.LogicalMax - c.LogicalMin).max(1) as f64;
            // the unit says inches or centimetres, and the exponent is four signed bits
            let e = (c.UnitsExp & 15) as i32;
            let e = if e > 7 { e - 16 } else { e };
            let unit = match c.Units & 15 { 1 => 10.0, 3 => 25.4, _ => 0.0 };
            let mm = (c.PhysicalMax - c.PhysicalMin) as f64 * unit * 10f64.powi(e);
            let mm = if (30.0..300.0).contains(&mm) { mm } else { usual };
            (Axis { min: c.LogicalMin, scale: mm / logical }, mm)
        };
        let (mut x, mut y, mut fingers) = (None, None, vec![]);
        for c in &v[..n as usize] {
            let u = if c.IsRange { c.Anonymous.Range.UsageMin } else { c.Anonymous.NotRange.Usage };
            if c.UsagePage == 1 && u == 0x30 { x.get_or_insert(axis(c, 105.0)); fingers.push(c.LinkCollection) }
            if c.UsagePage == 1 && u == 0x31 { y.get_or_insert(axis(c, 65.0)); }
        }
        let ((x, width), (y, _)) = (x?, y?);
        Some(Pad { data, fingers, x, y, width, slide: Slide::new(), seen: vec![], due: 0, level: None })
    }
    /// One report. Some pads send all fingers at once, others a few at a time: the first says how many are coming.
    unsafe fn report(&mut self, r: &mut [u8]) -> Option<Vec<Finger>> {
        let pre = PHIDP_PREPARSED_DATA(self.data.as_ptr() as isize);
        let value = |r: &[u8], page: u16, link: u16, usage: u16| { let mut v = 0u32; (HidP_GetUsageValue(HidP_Input, page, Some(link), usage, &mut v, pre, r) == HIDP_STATUS_SUCCESS).then_some(v) };
        let n = value(r, 13, 0, 0x54)?;
        if n > 0 { self.due = n; self.seen.clear() }
        for i in 0..self.fingers.len() {
            if self.due == 0 { break }
            let k = self.fingers[i];
            let (Some(id), Some(x), Some(y)) = (value(r, 13, k, 0x51), value(r, 1, k, 0x30), value(r, 1, k, 0x31)) else { continue };
            let mut on = [0u16; 16];
            let mut c = 16u32;
            let tip = HidP_GetUsages(HidP_Input, 13, Some(k), on.as_mut_ptr(), &mut c, pre, r) == HIDP_STATUS_SUCCESS && on[..c as usize].contains(&0x42);
            self.due -= 1;
            if tip { self.seen.push(Finger { id, x: (x as i32 - self.x.min) as f64 * self.x.scale, y: (y as i32 - self.y.min) as f64 * self.y.scale }) }
        }
        (self.due == 0).then(|| self.seen.clone())
    }
}

enum Job { Read(Side), Set(Side, f64) }
static JOBS: Mutex<Option<mpsc::Sender<Job>>> = Mutex::new(None);
/// Bits of the level last read, or none. Changing the brightness can take a while, so that happens beside the message loop.
static LEVEL: Mutex<Option<f64>> = Mutex::new(None);
fn job(j: Job) {
    let mut t = JOBS.lock().unwrap();
    let tx = t.get_or_insert_with(|| {
        let (tx, rx) = mpsc::channel::<Job>();
        std::thread::spawn(move || while let Ok(mut j) = rx.recv() {
            // only the newest wish counts
            while let Ok(n) = rx.try_recv() { j = n }
            match j {
                Job::Read(s) => *LEVEL.lock().unwrap() = if s == Side::Right { levels::volume().map(|v| v as f64) } else { levels::brightness() },
                Job::Set(Side::Right, v) => levels::set_volume(v as f32),
                Job::Set(Side::Left, v) => levels::set_brightness(v),
            }
        });
        tx
    });
    let _ = tx.send(j);
}

unsafe fn edges_now(h: HWND, on: bool) {
    let d = RAWINPUTDEVICE { usUsagePage: 13, usUsage: 5, dwFlags: if on { RIDEV_INPUTSINK } else { RIDEV_REMOVE }, hwndTarget: if on { h } else { HWND::default() } };
    if let Err(e) = RegisterRawInputDevices(&[d], std::mem::size_of::<RAWINPUTDEVICE>() as u32) { if on { trouble("edges", e) } }
    hold(false);
    L.with_borrow_mut(|x| x.pads.clear());
}
unsafe extern "system" fn still(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if code >= 0 && w.0 as u32 == WM_MOUSEMOVE && HOLD.load(SeqCst) { return LRESULT(1) }
    CallNextHookEx(None, code, w, l)
}
/// Keeps the pointer where it is while you slide.
unsafe fn hold(on: bool) {
    HOLD.store(on, SeqCst);
    L.with_borrow_mut(|x| {
        if on && x.mouse.is_none() { x.mouse = SetWindowsHookExW(WH_MOUSE_LL, Some(still), None, 0).ok() }
        else if !on { if let Some(m) = x.mouse.take() { let _ = UnhookWindowsHookEx(m); } }
    });
}
unsafe fn touch(i: HRAWINPUT) {
    let head = std::mem::size_of::<RAWINPUTHEADER>() as u32;
    let mut n = 0u32;
    GetRawInputData(i, RID_INPUT, None, &mut n, head);
    if n == 0 { return }
    let mut buf = vec![0u64; n as usize / 8 + 1];
    if GetRawInputData(i, RID_INPUT, Some(buf.as_mut_ptr() as _), &mut n, head) == u32::MAX { return }
    let r = &*(buf.as_ptr() as *const RAWINPUT);
    if r.header.dwType != RIM_TYPEHID.0 { return }
    let (size, count) = (r.data.hid.dwSizeHid as usize, r.data.hid.dwCount as usize);
    let raw = r.data.hid.bRawData.as_ptr() as *mut u8;
    if size == 0 || (raw as usize - buf.as_ptr() as usize) + size * count > n as usize { return }
    let dev = r.header.hDevice;
    let mut want = None;
    L.with_borrow_mut(|x| {
        let Some(p) = x.pads.entry(dev.0 as isize).or_insert_with(|| Pad::new(dev)) else { return };
        for k in 0..count {
            let Some(f) = p.report(std::slice::from_raw_parts_mut(raw.add(k * size), size)) else { continue };
            let was = p.slide.holding;
            let ready = matches!(p.slide.state, State::Ready);
            let e = p.slide.feed(&f, p.width);
            let side = p.slide.side;
            if ready && matches!(p.slide.state, State::Landed(..)) { *LEVEL.lock().unwrap() = None; p.level = None; job(Job::Read(side)) }
            if p.slide.holding != was { want = Some(p.slide.holding) }
            if let Some(Event::Move(d)) = e {
                if p.level.is_none() { p.level = *LEVEL.lock().unwrap() }
                if let Some(v) = &mut p.level {
                    // the screen never goes fully dark
                    *v = (*v + d).clamp(if side == Side::Left { 0.02 } else { 0.0 }, 1.0);
                    job(Job::Set(side, *v));
                    say(json!({"t":"level","kind":if side == Side::Left { "brightness" } else { "volume" },"v":*v}));
                }
            }
        }
    });
    if let Some(w) = want { hold(w) }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn f(x: f64, y: f64) -> Vec<Finger> { vec![Finger { id: 1, x, y }] }
    #[test]
    fn slides_up_the_right_edge() {
        let mut s = Slide::new();
        assert_eq!(s.feed(&f(103.0, 50.0), 105.0), None);
        assert_eq!(s.feed(&f(103.0, 49.0), 105.0), None);
        assert!(s.holding);
        assert_eq!(s.feed(&f(103.0, 46.0), 105.0), Some(Event::Begin));
        assert_eq!(s.feed(&f(103.0, 15.0), 105.0), Some(Event::Move(0.5)));
        assert_eq!(s.feed(&[], 105.0), Some(Event::End));
        assert!(!s.holding);
    }
    #[test]
    fn leaves_everything_else_alone() {
        let mut s = Slide::new();
        s.feed(&f(50.0, 50.0), 105.0);
        assert_eq!(s.feed(&f(50.0, 20.0), 105.0), None);
        s.feed(&[], 105.0);
        // inwards from the edge is an ordinary move
        s.feed(&f(2.0, 50.0), 105.0);
        s.feed(&f(8.0, 50.0), 105.0);
        assert_eq!(s.feed(&f(8.0, 20.0), 105.0), None);
        s.feed(&[], 105.0);
        // two fingers scroll
        s.feed(&f(2.0, 50.0), 105.0);
        let two = vec![Finger { id: 1, x: 2.0, y: 40.0 }, Finger { id: 2, x: 20.0, y: 40.0 }];
        assert_eq!(s.feed(&two, 105.0), None);
        assert_eq!(s.feed(&f(2.0, 20.0), 105.0), None);
    }
}

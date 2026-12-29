use crate::{say, trouble};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU8, Ordering::SeqCst};
use std::sync::Mutex;
use windows::core::GUID;
use windows::Win32::Foundation::{LocalFree, ERROR_SUCCESS, HLOCAL};
use windows::Win32::System::Performance::*;
use windows::Win32::System::Power::*;

const SAVER_GROUP: GUID = GUID::from_u128(0xde830923_a562_41af_a086_e3a2c6bad2da);
const SAVER_LEVEL: GUID = GUID::from_u128(0xe69653ca_cf7f_4f05_aa73_cb833fa90ad4);
const BUTTONS: GUID = GUID::from_u128(0x4f971e89_eebd_4455_a8de_9e59040e7347);
const LID_ACTION: GUID = GUID::from_u128(0x5ca83367_6e45_459f_a27b_476b1d01c936);
const LOWEST: u8 = 15;
/// Kelvin. About 90 degrees.
const HOT: f64 = 363.0;

/// What a setting was before this app changed it.
#[derive(Clone)]
struct Before { scheme: GUID, ac: Option<u32>, dc: u32 }
struct State { file: Option<PathBuf>, saver: Option<Before>, lid: Option<Before> }
static STATE: Mutex<State> = Mutex::new(State { file: None, saver: None, lid: None });
/// 0 closed, 1 open, 2 not known yet.
pub static LID: AtomicU8 = AtomicU8::new(2);

fn scheme() -> Option<GUID> {
    unsafe {
        let mut p: *mut GUID = std::ptr::null_mut();
        if PowerGetActiveScheme(None, &mut p) != ERROR_SUCCESS || p.is_null() { return None }
        let g = *p;
        let _ = LocalFree(Some(HLOCAL(p as _)));
        Some(g)
    }
}
fn read(s: &GUID, group: &GUID, set: &GUID, ac: bool) -> Option<u32> {
    let mut v = 0u32;
    let ok = unsafe {
        if ac { PowerReadACValueIndex(None, Some(s), Some(group), Some(set), &mut v).0 }
        else { PowerReadDCValueIndex(None, Some(s), Some(group), Some(set), &mut v) }
    };
    (ok == 0).then_some(v)
}
fn write(s: &GUID, group: &GUID, set: &GUID, ac: Option<u32>, dc: u32) -> Result<(), String> {
    unsafe {
        if let Some(a) = ac { let r = PowerWriteACValueIndex(None, s, Some(group), Some(set), a).0; if r != 0 { return Err(format!("Windows said no ({r}).")) } }
        let r = PowerWriteDCValueIndex(None, s, Some(group), Some(set), dc);
        if r != 0 { return Err(format!("Windows said no ({r}).")) }
        // only takes hold once the plan is made active again; never switch to a plan the person has left
        if scheme() == Some(*s) { let r = PowerSetActiveScheme(None, Some(s)); if r != ERROR_SUCCESS { return Err(format!("Windows said no ({}).", r.0)) } }
    }
    Ok(())
}

// MARK: remembering, so a crash or a flat battery never leaves a setting behind
pub fn remember_in(p: PathBuf) {
    let mut s = STATE.lock().unwrap();
    if let Ok(v) = std::fs::read(&p).map(|b| serde_json::from_slice::<Value>(&b).unwrap_or(Value::Null)) {
        let get = |k: &str| {
            let b = &v[k];
            Some(Before { scheme: GUID::from_u128(u128::from_str_radix(b["scheme"].as_str()?, 16).ok()?), ac: b["ac"].as_u64().map(|x| x as u32), dc: b["dc"].as_u64()? as u32 })
        };
        s.saver = get("saver");
        s.lid = get("lid");
    }
    s.file = Some(p);
}
fn save(s: &State) -> bool {
    let Some(f) = &s.file else { return true };
    let put = |b: &Option<Before>| b.as_ref().map(|b| json!({"scheme":format!("{:032x}", b.scheme.to_u128()),"ac":b.ac,"dc":b.dc}));
    if s.saver.is_none() && s.lid.is_none() { let _ = std::fs::remove_file(f); return true }
    std::fs::write(f, json!({"saver":put(&s.saver),"lid":put(&s.lid)}).to_string()).is_ok()
}
pub fn restore_all() {
    let mut s = STATE.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(b) = s.saver.clone() { if write(&b.scheme, &SAVER_GROUP, &SAVER_LEVEL, b.ac, b.dc).is_ok() { s.saver = None } }
    if let Some(b) = s.lid.clone() { if write(&b.scheme, &BUTTONS, &LID_ACTION, b.ac, b.dc).is_ok() { s.lid = None } }
    save(&s);
    unsafe { SetThreadExecutionState(ES_CONTINUOUS); }
}

// MARK: battery
pub fn battery() -> Value {
    unsafe {
        let mut p = SYSTEM_POWER_STATUS::default();
        if GetSystemPowerStatus(&mut p).is_err() { return json!({"t":"battery","present":false,"plugged":true,"level":100}) }
        let present = p.BatteryFlag != 255 && p.BatteryFlag & 128 == 0 && p.BatteryLifePercent != 255;
        let mut s = SYSTEM_BATTERY_STATE::default();
        let more = CallNtPowerInformation(SystemBatteryState, None, 0, Some(&mut s as *mut _ as _), std::mem::size_of::<SYSTEM_BATTERY_STATE>() as u32).is_ok() && s.BatteryPresent;
        let plugged = p.ACLineStatus == 1;
        // Rate is a signed number in an unsigned box, and "unknown" is the smallest one
        let rate = s.Rate as i32;
        let rate = (more && rate != i32::MIN && rate != 0).then_some(rate);
        let charging = plugged && (p.BatteryFlag & 8 != 0 || more && s.Charging);
        let left = p.BatteryLifeTime;
        let minutes = if charging { rate.filter(|r| *r > 0).map(|r| (s.MaxCapacity.saturating_sub(s.RemainingCapacity)) as i64 * 60 / r as i64) }
            else if plugged || left == u32::MAX { None } else { Some(left as i64 / 60) };
        let real = more && s.MaxCapacity > 0 && s.RemainingCapacity != u32::MAX;
        json!({"t":"battery","present":present,"level":if present { p.BatteryLifePercent.min(100) } else { 100 },"plugged":plugged || !present,"charging":present && charging,
            "minutes":minutes.filter(|m| *m > 0),"charge":real.then_some(s.RemainingCapacity),"full":real.then_some(s.MaxCapacity),"rate":rate,"saver":p.SystemStatusFlag == 1})
    }
}

fn saving() -> bool { let mut p = SYSTEM_POWER_STATUS::default(); unsafe { GetSystemPowerStatus(&mut p).is_ok() && p.SystemStatusFlag == 1 } }
fn on_battery() -> bool { let mut p = SYSTEM_POWER_STATUS::default(); unsafe { GetSystemPowerStatus(&mut p).is_ok() && p.ACLineStatus == 0 } }

// MARK: Battery Saver. Windows has no switch for apps, but it does let you choose the level where it starts: 100% means now.
// Newer versions can also save energy while plugged in, so the plugged-in level is set too where there is one. Older ones ignore it.
pub fn saver(on: bool) {
    let mut s = STATE.lock().unwrap();
    let r = (|| {
        if on {
            if s.saver.is_some() { return Ok(()) }
            let g = scheme().ok_or("No power plan found.")?;
            let was = read(&g, &SAVER_GROUP, &SAVER_LEVEL, false).ok_or("This PC has no Battery Saver.")?;
            let ac = read(&g, &SAVER_GROUP, &SAVER_LEVEL, true);
            s.saver = Some(Before { scheme: g, ac, dc: if was >= 100 { 20 } else { was } });
            if !save(&s) { s.saver = None; return Err("Couldn’t save the old setting, so nothing was changed.".to_string()) }
            if let Err(e) = write(&g, &SAVER_GROUP, &SAVER_LEVEL, ac.map(|_| 100), 100) {
                // one half may have been written already: put it back
                if let Some(b) = s.saver.clone() { if write(&b.scheme, &SAVER_GROUP, &SAVER_LEVEL, b.ac, b.dc).is_ok() { s.saver = None } }
                save(&s); return Err(e)
            }
            Ok(())
        } else {
            let Some(b) = s.saver.clone() else { return Err("Battery Saver was switched on by Windows. Turn it off in Quick Settings.".to_string()) };
            write(&b.scheme, &SAVER_GROUP, &SAVER_LEVEL, b.ac, b.dc)?;
            s.saver = None; save(&s); Ok(())
        }
    })();
    let mine = s.saver.is_some();
    drop(s);
    // look whether Windows really did it, instead of taking its word for it
    let mut error = r.err();
    if error.is_none() {
        for _ in 0..30 { if saving() == on { break } std::thread::sleep(std::time::Duration::from_millis(100)); }
        if on && !saving() && on_battery() { error = Some("Windows hasn’t switched it on. Try Quick Settings (Win+A).".to_string()) }
        if !on && saving() { error = Some("Windows is keeping it on. Turn it off in Quick Settings (Win+A).".to_string()) }
    }
    say(battery());
    say(json!({"t":"saver","mine":mine,"error":error}));
}

// MARK: working with the lid closed
fn heat() -> Option<f64> {
    unsafe {
        let mut q = PDH_HQUERY::default();
        if PdhOpenQueryW(None, 0, &mut q) != 0 { return None }
        let mut c = PDH_HCOUNTER::default();
        let mut hot = None;
        if PdhAddEnglishCounterW(q, windows::core::w!("\\Thermal Zone Information(*)\\Temperature"), 0, &mut c) == 0 && PdhCollectQueryData(q) == 0 {
            let (mut size, mut n) = (0u32, 0u32);
            PdhGetFormattedCounterArrayW(c, PDH_FMT_DOUBLE, &mut size, &mut n, None);
            if size > 0 {
                // u64s, so the items are aligned
                let mut buf = vec![0u64; size as usize / 8 + 1];
                let items = buf.as_mut_ptr() as *mut PDH_FMT_COUNTERVALUE_ITEM_W;
                if PdhGetFormattedCounterArrayW(c, PDH_FMT_DOUBLE, &mut size, &mut n, Some(items)) == 0 {
                    for i in 0..n as usize { let v = (*items.add(i)).FmtValue.Anonymous.doubleValue; if v > 200.0 && v < 500.0 { hot = Some(f64::max(hot.unwrap_or(0.0), v)) } }
                }
            }
        }
        PdhCloseQuery(q);
        hot
    }
}
fn reason_to_stop() -> Option<&'static str> {
    if heat().is_some_and(|k| k > HOT) { return Some("hot") }
    let b = battery();
    (b["present"] == true && b["plugged"] == false && b["level"].as_u64().unwrap_or(100) < LOWEST as u64).then_some("low")
}
pub fn lid(on: bool) {
    if on { if let Some(w) = reason_to_stop() {
        say(json!({"t":"lid","on":false,"error":if w == "hot" { "Your PC is too hot right now. Try again when it cools down." } else { "Plug in first: your battery is under 15%." }}));
        return;
    } }
    change_lid(on, None);
}
fn change_lid(on: bool, note: Option<&str>) {
    let mut s = STATE.lock().unwrap();
    let r = (|| {
        if on {
            if s.lid.is_some() { return Ok(()) }
            let g = scheme().ok_or("No power plan found.")?;
            let (Some(ac), Some(dc)) = (read(&g, &BUTTONS, &LID_ACTION, true), read(&g, &BUTTONS, &LID_ACTION, false)) else { return Err("This PC has no lid setting.".to_string()) };
            s.lid = Some(Before { scheme: g, ac: Some(ac), dc });
            if !save(&s) { s.lid = None; return Err("Couldn’t save the old setting, so nothing was changed.".to_string()) }
            if let Err(e) = write(&g, &BUTTONS, &LID_ACTION, Some(0), 0) {
                let _ = write(&g, &BUTTONS, &LID_ACTION, Some(ac), dc); s.lid = None; save(&s); return Err(e)
            }
            Ok(())
        } else {
            let Some(b) = s.lid.clone() else { return Ok(()) };
            write(&b.scheme, &BUTTONS, &LID_ACTION, b.ac, b.dc)?;
            s.lid = None; save(&s); Ok(())
        }
    })();
    let now = s.lid.is_some();
    drop(s);
    say(json!({"t":"lid","on":now,"note":note,"error":r.err()}));
}
/// Every two seconds. A closed laptop that never sleeps can run flat or get hot in a bag, so this turns itself off.
pub fn check_lid() {
    thread_local!(static HELD: std::cell::Cell<bool> = const { std::cell::Cell::new(false) });
    let on = STATE.lock().map(|s| s.lid.is_some()).unwrap_or(false);
    // the wish to stay awake belongs to this thread
    if on != HELD.get() { HELD.set(on); unsafe { SetThreadExecutionState(if on { ES_CONTINUOUS | ES_SYSTEM_REQUIRED } else { ES_CONTINUOUS }); } }
    if !on || LID.load(SeqCst) == 1 { return }
    if let Some(w) = reason_to_stop() {
        change_lid(false, Some(if w == "hot" { "Turned off because your PC got hot." } else { "Turned off: battery went under 15%." }));
        HELD.set(false);
        unsafe {
            SetThreadExecutionState(ES_CONTINUOUS);
            // the lid is already shut, so Windows won't notice it closing: sleep now
            if LID.load(SeqCst) == 0 && !SetSuspendState(false, false, false) { trouble("sleep", windows::core::Error::from_win32()) }
        }
    }
}

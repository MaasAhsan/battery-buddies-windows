//! Talks to Windows for the app. One JSON object per line: commands on stdin, news on stdout.
//! When stdin closes (the app quit or crashed) every power setting it changed is put back.
#![cfg(windows)]
#![cfg_attr(not(test), windows_subsystem = "windows")]
mod apps;
mod input;
mod levels;
mod music;
mod power;

use serde_json::{json, Value};
use std::io::{BufRead, Write};
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::time::Duration;

pub fn say(v: Value) {
    let mut o = std::io::stdout().lock();
    if writeln!(o, "{v}").and_then(|_| o.flush()).is_err() {
        // nobody is listening any more
        power::restore_all();
        std::process::exit(0);
    }
}
pub fn trouble(what: &str, e: impl std::fmt::Display) {
    say(json!({"t":"error","what":what,"text":e.to_string()}));
}
pub static WATCH_APPS: AtomicBool = AtomicBool::new(false);

fn main() {
    unsafe {
        let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
        let _ = windows::Win32::UI::HiDpi::SetProcessDpiAwarenessContext(windows::Win32::UI::HiDpi::DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    }
    if let Some(p) = std::env::args().nth(1) { power::remember_in(p.into()); }
    // tidy up if the PC lost power while something was switched on
    power::restore_all();
    input::start();
    music::start();
    std::thread::spawn(apps::follow_bar);
    std::thread::spawn(|| {
        let mut n = 0u64;
        let (mut battery, mut place) = (Value::Null, Value::Null);
        loop {
            let p = apps::place();
            if p != place { place = p.clone(); say(p); }
            if n % 2 == 0 {
                let b = power::battery();
                // the charge itself drifts all the time: send it twice a minute, everything else at once
                let key = |v: &Value| ["present", "level", "plugged", "charging", "saver"].map(|k| v[k].clone());
                if n % 30 == 0 || key(&b) != key(&battery) { battery = b.clone(); say(b); }
                power::check_lid();
            }
            if WATCH_APPS.load(SeqCst) && n % 60 == 0 { apps::sample(); }
            n += 1;
            std::thread::sleep(Duration::from_millis(1000));
        }
    });
    for line in std::io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
        let on = v["on"].as_bool().unwrap_or(false);
        match v["c"].as_str().unwrap_or("") {
            "battery" => say(power::battery()),
            "saver" => power::saver(on),
            "lid" => power::lid(on),
            "clean" => input::clean(on),
            "edges" => input::edges(on),
            "button" => say(json!({"t":"button","id":v["id"],"down":input::button_down()})),
            "apps" => { WATCH_APPS.store(on, SeqCst); if on { apps::sample() } else { apps::forget() } }
            "busy" => { apps::sample(); say(apps::busiest()); }
            "close" => apps::close(v["exe"].as_str().unwrap_or("")),
            "music" => music::press(v["key"].as_str().unwrap_or("")),
            "volume" => if let Some(x) = v["v"].as_f64() { levels::set_volume(x as f32) },
            "brightness" => if let Some(x) = v["v"].as_f64() { levels::set_brightness(x) },
            "levels" => say(json!({"t":"levels","volume":levels::volume(),"brightness":levels::brightness()})),
            "quit" => break,
            _ => {}
        }
    }
    input::clean(false);
    power::restore_all();
}

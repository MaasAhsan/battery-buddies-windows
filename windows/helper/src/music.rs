//! Whatever is playing, from the same place as the media controls in Quick Settings.
use crate::say;
use base64::Engine;
use serde_json::{json, Value};
use std::sync::{mpsc, Mutex};
use std::time::{Duration, SystemTime};
use windows::Foundation::TypedEventHandler;
use windows::Media::Control::*;
use windows::Storage::Streams::{DataReader, IRandomAccessStreamReference};

enum Msg { Look, Press(String) }
static TX: Mutex<Option<mpsc::Sender<Msg>>> = Mutex::new(None);
fn poke() { if let Some(t) = &*TX.lock().unwrap() { let _ = t.send(Msg::Look); } }
pub fn press(k: &str) { if let Some(t) = &*TX.lock().unwrap() { let _ = t.send(Msg::Press(k.into())); } }

fn picture(r: &IRandomAccessStreamReference) -> windows::core::Result<Option<String>> {
    let s = r.OpenReadAsync()?.get()?;
    let n = s.Size()?;
    if n == 0 || n > 4_000_000 { return Ok(None) }
    let d = DataReader::CreateDataReader(&s)?;
    d.LoadAsync(n as u32)?.get()?;
    let mut b = vec![0u8; n as usize];
    d.ReadBytes(&mut b)?;
    let kind = if b.starts_with(&[0x89, b'P']) { "png" } else { "jpeg" };
    Ok(Some(format!("data:image/{kind};base64,{}", base64::engine::general_purpose::STANDARD.encode(b))))
}
/// Seconds since 1970 from Windows' own count of tenths of microseconds since 1601.
fn unix(t: i64) -> f64 { t as f64 / 1e7 - 11_644_473_600.0 }

fn look(s: &GlobalSystemMediaTransportControlsSession) -> windows::core::Result<(Value, Option<IRandomAccessStreamReference>)> {
    let p = s.TryGetMediaPropertiesAsync()?.get()?;
    let title = p.Title()?.to_string();
    if title.is_empty() { return Ok((Value::Null, None)) }
    let playing = s.GetPlaybackInfo()?.PlaybackStatus()? == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing;
    let (mut length, mut reached, mut at) = (0.0, 0.0, 0.0);
    if let Ok(t) = s.GetTimelineProperties() {
        length = (t.EndTime()?.Duration - t.StartTime()?.Duration) as f64 / 1e7;
        reached = t.Position()?.Duration as f64 / 1e7;
        at = unix(t.LastUpdatedTime()?.UniversalTime);
    }
    let now = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).map(|d| d.as_secs_f64()).unwrap_or(0.0);
    if at < now - 86400.0 || at > now + 5.0 { length = 0.0; at = now }
    Ok((json!({"title":title,"artist":p.Artist()?.to_string(),"app":s.SourceAppUserModelId()?.to_string(),"playing":playing,"length":length,"reached":reached,"at":at}), p.Thumbnail().ok()))
}

pub fn start() {
    let (tx, rx) = mpsc::channel();
    *TX.lock().unwrap() = Some(tx);
    std::thread::spawn(move || {
        crate::levels::com();
        let Ok(m) = GlobalSystemMediaTransportControlsSessionManager::RequestAsync().and_then(|a| a.get()) else { return };
        let _ = m.CurrentSessionChanged(&TypedEventHandler::new(|_, _| { poke(); Ok(()) }));
        let mut held: Option<(GlobalSystemMediaTransportControlsSession, i64, i64, i64)> = None;
        let (mut last, mut cover_for) = (Value::Null, String::new());
        poke();
        // a slow look now and then, for players that forget to tell
        loop {
            match rx.recv_timeout(Duration::from_secs(20)) {
                Ok(Msg::Press(k)) => {
                    if let Some((s, ..)) = &held {
                        let _ = match k.as_str() { "back" => s.TrySkipPreviousAsync(), "next" => s.TrySkipNextAsync(), _ => s.TryTogglePlayPauseAsync() }.and_then(|a| a.get());
                    }
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => return,
                _ => {}
            }
            // players send several changes at once
            std::thread::sleep(Duration::from_millis(120));
            let mut keys = vec![];
            while let Ok(x) = rx.try_recv() { if let Msg::Press(k) = x { keys.push(k) } }
            for k in keys { press(&k) }
            let now = m.GetCurrentSession().ok();
            if now.as_ref() != held.as_ref().map(|h| &h.0) {
                if let Some((s, a, b, c)) = held.take() { let _ = s.RemoveMediaPropertiesChanged(a); let _ = s.RemovePlaybackInfoChanged(b); let _ = s.RemoveTimelinePropertiesChanged(c); }
                if let Some(s) = &now {
                    let a = s.MediaPropertiesChanged(&TypedEventHandler::new(|_, _| { poke(); Ok(()) })).unwrap_or_default();
                    let b = s.PlaybackInfoChanged(&TypedEventHandler::new(|_, _| { poke(); Ok(()) })).unwrap_or_default();
                    let c = s.TimelinePropertiesChanged(&TypedEventHandler::new(|_, _| { poke(); Ok(()) })).unwrap_or_default();
                    held = Some((s.clone(), a, b, c));
                }
            }
            let (v, pic) = now.as_ref().and_then(|s| look(s).ok()).unwrap_or((Value::Null, None));
            let key = format!("{}\n{}\n{}", v["app"], v["title"], v["artist"]);
            if v != last { last = v.clone(); say(json!({"t":"music","song":v})); }
            if key != cover_for {
                if v.is_null() { cover_for = key; continue }
                let c = pic.and_then(|p| picture(&p).ok().flatten());
                // no picture yet: some players add it a moment later, and tell
                if c.is_some() { cover_for = key }
                say(json!({"t":"cover","image":c}));
            }
        }
    });
}

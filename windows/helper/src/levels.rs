use windows::core::{Interface, BSTR, w};
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::*;
use windows::Win32::System::Com::*;
use windows::Win32::System::Variant::VARIANT;
use windows::Win32::System::Wmi::*;

pub fn com() { thread_local!(static ONCE: () = unsafe { let _ = CoInitializeEx(None, COINIT_MULTITHREADED); }); ONCE.with(|_| ()); }

fn endpoint() -> windows::core::Result<IAudioEndpointVolume> {
    com();
    unsafe {
        let e: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        e.GetDefaultAudioEndpoint(eRender, eMultimedia)?.Activate(CLSCTX_ALL, None)
    }
}
pub fn volume() -> Option<f32> {
    let v = endpoint().ok()?;
    unsafe { if v.GetMute().ok()?.as_bool() { return Some(0.0) } v.GetMasterVolumeLevelScalar().ok() }
}
pub fn set_volume(x: f32) {
    if let Ok(v) = endpoint() { unsafe { let _ = v.SetMasterVolumeLevelScalar(x.clamp(0.0, 1.0), std::ptr::null()); let _ = v.SetMute(x < 0.004, std::ptr::null()); } }
}

fn wmi() -> windows::core::Result<IWbemServices> {
    com();
    unsafe {
        let l: IWbemLocator = CoCreateInstance(&WbemLocator, None, CLSCTX_INPROC_SERVER)?;
        let s = l.ConnectServer(&BSTR::from("root\\wmi"), &BSTR::new(), &BSTR::new(), &BSTR::new(), 0, &BSTR::new(), None)?;
        CoSetProxyBlanket(&s, 10, 0, None, RPC_C_AUTHN_LEVEL_CALL, RPC_C_IMP_LEVEL_IMPERSONATE, None, EOAC_NONE)?;
        Ok(s)
    }
}
fn first(s: &IWbemServices, q: &str) -> windows::core::Result<IWbemClassObject> {
    unsafe {
        let e = s.ExecQuery(&BSTR::from("WQL"), &BSTR::from(q), WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY, None)?;
        let mut row = [None];
        let mut n = 0;
        e.Next(3000, &mut row, &mut n).ok()?;
        row[0].take().ok_or_else(windows::core::Error::empty)
    }
}
/// The brightness of the built-in screen, 0 to 1. None for outside screens.
pub fn brightness() -> Option<f64> {
    let o = first(&wmi().ok()?, "SELECT CurrentBrightness FROM WmiMonitorBrightness WHERE Active=TRUE").ok()?;
    let mut v = VARIANT::default();
    unsafe { o.Get(w!("CurrentBrightness"), 0, &mut v, None, None).ok()?; }
    u32::try_from(&v).or_else(|_| i32::try_from(&v).map(|x| x as u32)).ok().map(|x| x as f64 / 100.0)
}
pub fn set_brightness(x: f64) {
    let _ = (|| -> windows::core::Result<()> {
        unsafe {
            let s = wmi()?;
            let o = first(&s, "SELECT * FROM WmiMonitorBrightnessMethods WHERE Active=TRUE")?;
            let mut path = VARIANT::default();
            o.Get(w!("__PATH"), 0, &mut path, None, None)?;
            let mut class = None;
            s.GetObject(&BSTR::from("WmiMonitorBrightnessMethods"), WBEM_FLAG_RETURN_WBEM_COMPLETE, None, Some(&mut class), None)?;
            let mut sig = None;
            class.ok_or_else(windows::core::Error::empty)?.GetMethod(w!("WmiSetBrightness"), 0, &mut sig, std::ptr::null_mut())?;
            let args = sig.ok_or_else(windows::core::Error::empty)?.SpawnInstance(0)?;
            args.Put(w!("Timeout"), 0, &VARIANT::from(0i32), 0)?;
            args.Put(w!("Brightness"), 0, &VARIANT::from((x.clamp(0.0, 1.0) * 100.0).round() as u8), 0)?;
            let p = (*path.Anonymous.Anonymous.Anonymous.bstrVal).clone();
            s.ExecMethod(&p, &BSTR::from("WmiSetBrightness"), WBEM_GENERIC_FLAG_TYPE(0), None, &args.cast::<IWbemClassObject>()?, None, None)
        }
    })();
}

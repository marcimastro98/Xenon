//! macOS: the name System Settings gives each screen ("Built-in Retina Display", "DELL U2720Q").
//! tao names every Mac screen "Monitor #<model number>", which tells a person nothing, so the name
//! comes from NSScreen's `localizedName` (macOS 10.15 and later), matched to each monitor by where
//! it sits. Read the way tao itself reads NSScreen for the scale factor, from whichever thread asks.

use std::ffi::{c_char, CStr};

use objc2::msg_send;
use objc2::rc::{autoreleasepool, Retained};
use objc2::runtime::{AnyClass, AnyObject};
use tauri::Monitor;

#[repr(C)]
#[derive(Clone, Copy)]
struct CgPoint {
    x: f64,
    y: f64,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct CgSize {
    width: f64,
    height: f64,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct CgRect {
    origin: CgPoint,
    size: CgSize,
}

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGDisplayBounds(display: u32) -> CgRect;
}

/// The name of each screen, in the order of `monitors`; `None` where no screen sits at that
/// monitor's place (the menu then says a number and the size, as before).
pub fn local_names(monitors: &[Monitor]) -> Vec<Option<String>> {
    let named = screens();
    monitors
        .iter()
        .map(|m| {
            // tao's position is CGDisplayBounds' origin in points, times the scale.
            let at = m.position().to_logical::<f64>(m.scale_factor());
            named
                .iter()
                .find(|(id, _)| {
                    let b = unsafe { CGDisplayBounds(*id) };
                    (b.origin.x - at.x).abs() < 1.0 && (b.origin.y - at.y).abs() < 1.0
                })
                .map(|(_, name)| name.clone())
        })
        .collect()
}

/// Every NSScreen's display id and name.
fn screens() -> Vec<(u32, String)> {
    autoreleasepool(|_| {
        let (Some(class), Some(key)) = (AnyClass::get(c"NSScreen"), ns_string(c"NSScreenNumber")) else {
            return Vec::new();
        };
        let list: Option<Retained<AnyObject>> = unsafe { msg_send![class, screens] };
        let Some(list) = list else { return Vec::new() };
        let count: usize = unsafe { msg_send![&*list, count] };
        (0..count)
            .filter_map(|i| {
                let screen: Retained<AnyObject> = unsafe { msg_send![&*list, objectAtIndex: i] };
                let about: Option<Retained<AnyObject>> = unsafe { msg_send![&*screen, deviceDescription] };
                let number: Option<Retained<AnyObject>> = unsafe { msg_send![&*about?, objectForKey: &*key] };
                let id: u32 = unsafe { msg_send![&*number?, unsignedIntValue] };
                let name: Option<Retained<AnyObject>> = unsafe { msg_send![&*screen, localizedName] };
                let name = text(&*name?)?;
                (!name.trim().is_empty()).then(|| (id, name.trim().to_owned()))
            })
            .collect()
    })
}

fn ns_string(text: &CStr) -> Option<Retained<AnyObject>> {
    let class = AnyClass::get(c"NSString")?;
    unsafe { msg_send![class, stringWithUTF8String: text.as_ptr()] }
}

fn text(string: &AnyObject) -> Option<String> {
    let utf8: *const c_char = unsafe { msg_send![string, UTF8String] };
    (!utf8.is_null()).then(|| unsafe { CStr::from_ptr(utf8) }.to_string_lossy().into_owned())
}

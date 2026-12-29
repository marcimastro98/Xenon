//! Best-effort control of Windows' touch **edge swipes** for the kiosk.
//!
//! On a touchscreen, swipes that start at the screen edge are claimed by the
//! Windows shell (taskbar reveal, Start, notification centre), so they never
//! reach our webview and the kiosk's "swipe up to the desktop" gesture loses
//! the race. The only switch Windows honours is the MACHINE policy
//! `AllowEdgeSwipe = 0` under **HKLM** — the HKCU twin is silently ignored
//! (learned the hard way) — and the shell only re-reads it when Explorer
//! restarts or the user signs in again.
//!
//! HKLM needs elevation and the kiosk normally runs unelevated, so the policy
//! is **owned by the installer**: `install.ps1` writes it for native installs
//! and restarts Explorer so it applies immediately; `uninstall.ps1` removes it.
//! The calls below are a best-effort mirror for elevated runs — they fail
//! silently without admin rights — and nothing restores the policy on exit:
//! dropping it on every clean shutdown would undo the installer's work and
//! hand the gesture back to Windows on the next launch.
//!
//! A window can also ask for it by itself, with no admin rights: Windows then
//! leaves the edges alone while that window is the active one and fills its screen
//! (`keep_edges`, `System.EdgeGesture.DisableTouchWhenFullscreen`). It covers an
//! install that never had them, as long as Xenon was the last thing touched.
//!
//! The policy turns edge swipes off for the whole machine, so it is written
//! only on a PC with a touchscreen, the one place the gesture can be stolen
//! (a user reported Xenon "changing Windows by itself" on a PC without one).

use std::ffi::c_void;
use std::os::windows::process::CommandExt;
use std::process::Command;

use tauri::WebviewWindow;

/// Don't flash a console window for the `reg` calls (release builds hide the
/// console, but a spawned child would otherwise pop one up).
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Machine policy key that governs touch edge swipes (per-user is ignored).
pub(crate) const KEY: &str = r"HKLM\SOFTWARE\Policies\Microsoft\Windows\EdgeUI";

/// `GetSystemMetrics` indexes: the digitizer kinds and the most touch points.
const SM_DIGITIZER: i32 = 94;
const SM_MAXIMUMTOUCHES: i32 = 95;
/// `NID_INTEGRATED_TOUCH | NID_EXTERNAL_TOUCH` in the `SM_DIGITIZER` mask.
const TOUCH_DIGITIZERS: i32 = 0x01 | 0x02;

/// Whether Windows reports a touchscreen, built in or plugged in (the Xeneon
/// Edge is an external one).
fn has_touchscreen() -> bool {
    #[link(name = "user32")]
    extern "system" {
        fn GetSystemMetrics(index: i32) -> i32;
    }
    let digitizer = unsafe { GetSystemMetrics(SM_DIGITIZER) };
    let touches = unsafe { GetSystemMetrics(SM_MAXIMUMTOUCHES) };
    is_touchscreen(digitizer, touches)
}

/// A touch digitizer in the mask, or any touch points at all: Microsoft documents
/// the mask as set only while the Tablet PC Input service runs, so the count is
/// asked too.
fn is_touchscreen(digitizer: i32, max_touches: i32) -> bool {
    digitizer & TOUCH_DIGITIZERS != 0 || max_touches > 0
}

/// Disable Windows edge swipes so the kiosk's swipe-up-to-desktop gesture reaches
/// the webview instead of being swallowed by the taskbar reveal. Only on a PC
/// with a touchscreen: without one there is no edge swipe to take back. Best-effort:
/// succeeds only when the process is elevated (the installer is the usual owner).
pub fn disable() {
    if !has_touchscreen() {
        return;
    }
    let _ = Command::new(crate::system32_exe("reg.exe"))
        .args([
            "add", KEY, "/v", "AllowEdgeSwipe", "/t", "REG_DWORD", "/d", "0", "/f",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .status();
}

/// Give Windows its edge swipes back by removing the policy value. Called only
/// when the user explicitly turns the gesture off in Settings — never on exit.
/// Best-effort: succeeds only when elevated (UNINSTALL.bat covers the rest).
pub fn restore() {
    let _ = Command::new(crate::system32_exe("reg.exe"))
        .args(["delete", KEY, "/v", "AllowEdgeSwipe", "/f"])
        .creation_flags(CREATE_NO_WINDOW)
        .status();
}

#[repr(C)]
struct Guid(u32, u16, u16, [u8; 8]);

#[repr(C)]
struct PropertyKey(Guid, u32);

/// A PROPVARIANT holding a boolean: its type, three reserved words, the value in a
/// union two pointers wide.
#[repr(C)]
struct BoolVariant {
    kind: u16,
    reserved: [u16; 3],
    value: i16,
    rest: [u16; 3],
    tail: usize,
}

/// The start of `IPropertyStore`'s table: what is not called is only counted.
#[repr(C)]
struct PropertyStoreTable {
    query_interface: usize,
    add_ref: usize,
    release: unsafe extern "system" fn(*mut c_void) -> u32,
    get_count: usize,
    get_at: usize,
    get_value: usize,
    set_value: unsafe extern "system" fn(*mut c_void, *const PropertyKey, *const BoolVariant) -> i32,
}

const IID_PROPERTY_STORE: Guid = Guid(0x886D_8EEB, 0x8CF2, 0x4446, [0x8D, 0x02, 0xCD, 0xBA, 0x1D, 0xBD, 0xCF, 0x99]);
const DISABLE_TOUCH_WHEN_FULLSCREEN: PropertyKey =
    PropertyKey(Guid(0x32CE_38B2, 0x2C9A, 0x41B1, [0x9B, 0xC5, 0xB3, 0x78, 0x43, 0x94, 0xAA, 0x44]), 2);
const VT_BOOL: u16 = 11;

/// Ask Windows to leave the screen edges to this window while it is active and full
/// screen, or to take them back. Main thread. Best-effort, like the policy.
pub fn keep_edges(window: &WebviewWindow, on: bool) {
    #[link(name = "shell32")]
    extern "system" {
        fn SHGetPropertyStoreForWindow(hwnd: isize, iid: *const Guid, out: *mut *mut c_void) -> i32;
    }
    let Ok(hwnd) = window.hwnd() else { return };
    let mut store: *mut c_void = std::ptr::null_mut();
    // VARIANT_TRUE is -1.
    let value = BoolVariant { kind: VT_BOOL, reserved: [0; 3], value: -i16::from(on), rest: [0; 3], tail: 0 };
    // SAFETY: a COM object starts with the pointer to its table, whose order is the interface's own.
    let result = unsafe {
        let got = SHGetPropertyStoreForWindow(hwnd.0 as isize, &IID_PROPERTY_STORE, &mut store);
        if got < 0 || store.is_null() {
            got
        } else {
            let table = &**store.cast::<*const PropertyStoreTable>();
            let set = (table.set_value)(store, &DISABLE_TOUCH_WHEN_FULLSCREEN, &value);
            (table.release)(store);
            set
        }
    };
    if result < 0 {
        crate::crash_log::note("display", &format!("Windows kept its edge swipes for itself ({result:#x})"));
    }
}

#[cfg(test)]
mod tests {
    use super::is_touchscreen;

    #[test]
    fn a_pc_without_a_touchscreen_keeps_its_edge_swipes() {
        assert!(!is_touchscreen(0, 0));
        // A pen alone (NID_INTEGRATED_PEN | NID_READY) is no touchscreen.
        assert!(!is_touchscreen(0x04 | 0x80, 0));
    }

    #[test]
    fn a_built_in_or_external_touchscreen_counts() {
        assert!(is_touchscreen(0x01 | 0x80, 10));
        assert!(is_touchscreen(0x02 | 0x80, 10));
        // No mask (the tablet input service not running): the touch points tell.
        assert!(is_touchscreen(0, 10));
    }
}

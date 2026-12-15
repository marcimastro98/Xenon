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
//! The policy turns edge swipes off for the whole machine, so it is written
//! only on a PC with a touchscreen, the one place the gesture can be stolen
//! (a user reported Xenon "changing Windows by itself" on a PC without one).

use std::os::windows::process::CommandExt;
use std::process::Command;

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

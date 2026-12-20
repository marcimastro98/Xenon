//! The system's own switch for the app's login entry, read so the user's choice wins.
//!
//! Windows: Task Manager > Startup apps (and Settings > Apps > Startup) turn the Run
//! value off by writing `StartupApproved\Run\Xenon`, never by deleting it. Linux: the
//! desktop's startup-apps panel marks `autostart/Xenon.desktop` with
//! `X-GNOME-Autostart-enabled=false` or `Hidden=true`. The app used to rewrite
//! both at every start, so a user who switched Xenon off saw it come back at the next
//! sign-in. Now that switch and the tray's "Open at sign-in" are the same switch:
//! whichever was moved last is read here and kept in the prefs (`open_at_sign_in`).
//!
//! macOS has no switch here to read: the login item also starts the engine, so it
//! stays, and a login launch with the switch off only opens hidden (startup.rs).

/// What the system says about the app's login entry. `Missing` only when the system
/// says it is not there (phone mode removed it, it was never written, or the user
/// deleted it); a read that failed for any other reason is `Unreadable`, which
/// decides nothing.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum SystemSwitch {
    On,
    Off,
    Missing,
    #[cfg_attr(target_os = "macos", allow(dead_code))]
    Unreadable,
}

impl SystemSwitch {
    #[cfg_attr(target_os = "macos", allow(dead_code))]
    fn from_on(on: bool) -> Self {
        if on { Self::On } else { Self::Off }
    }
}

/// `StartupApproved` data: the low bit of the first byte is set when the entry is
/// switched off (02/06 on, 03/07 off, followed by the time of the change). Pure.
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn approved_is_on(data: &[u8]) -> Option<bool> {
    data.first().map(|b| b & 1 == 0)
}

/// The 12 bytes Task Manager writes to switch an entry off: 03, then the moment as a
/// FILETIME, which is how it lists "Disabled" with no date missing. Pure.
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn approved_off_data(filetime: u64) -> [u8; 12] {
    let mut data = [0u8; 12];
    data[0] = 0x03;
    data[4..].copy_from_slice(&filetime.to_le_bytes());
    data
}

/// Whether a login desktop file is left on: the freedesktop `Hidden=true` and GNOME's
/// own `X-GNOME-Autostart-enabled=false` both mean the user turned it off. Pure.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub(crate) fn desktop_entry_is_on(text: &str) -> bool {
    !text.lines().map(str::trim).any(|line| {
        let Some((key, value)) = line.split_once('=') else { return false };
        let value = value.trim().eq_ignore_ascii_case("true");
        match key.trim() {
            "Hidden" => value,
            "X-GNOME-Autostart-enabled" => !value,
            _ => false,
        }
    })
}

/// Whether a scheduled task's own `Enabled` (inside `<Settings>`, not the trigger's)
/// is on. Absent means the default, which is on. Pure.
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn task_xml_is_enabled(xml: &str) -> bool {
    let Some(start) = xml.find("<Settings>") else { return true };
    let block = &xml[start..xml[start..].find("</Settings>").map_or(xml.len(), |end| start + end)];
    !block.contains("<Enabled>false</Enabled>")
}

#[cfg(windows)]
pub(crate) use windows::{mark_off, read, task_switched_off};
#[cfg(target_os = "linux")]
pub(crate) use linux::{read, user_switched_off};

#[cfg(not(any(windows, target_os = "linux")))]
pub(crate) fn read(_app: &tauri::AppHandle) -> SystemSwitch {
    SystemSwitch::Missing
}

#[cfg(windows)]
mod windows;

#[cfg(target_os = "linux")]
mod linux;

#[cfg(test)]
mod unit_tests;

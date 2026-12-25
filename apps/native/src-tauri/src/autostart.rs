// The app's own login entry: kept in step with the choice made in Settings.

#[cfg(desktop)]
use crate::prefs;
#[cfg(windows)]
#[cfg(desktop)]
use crate::login_task;
// The engine's own entries: Windows keeps them in step from here, macOS has one that opens the app.
#[cfg(any(windows, target_os = "macos"))]
use crate::engine_install;

/// Register or remove the kiosk's own login entry to match the user's choice.
///
/// Called at startup and again whenever the placement changes, because the choice
/// is only honoured if the autostart entry follows it. The system's own switch is
/// read first (`adopt_system_switch`): a user who turned Xenon off in Task Manager
/// or in their desktop's startup apps is never turned back on from here. Note this
/// touches ONLY the app's entry (`Xenon`); the backend has its own login mechanism
/// on every platform — the "Xenon Edge Widget" scheduled task, the
/// `com.marcimastro98.xenon.backend` LaunchAgent, `xenon-backend.service` — and
/// none of them is affected. In phone mode the backend keeps starting, hidden,
/// which is the whole point.
#[cfg(desktop)]
pub(crate) fn sync_autostart(app: &tauri::AppHandle) {
    adopt_system_switch(app);
    if let Err(reason) = apply(app) {
        crate::crash_log::note("autostart", &format!("login entry not matched to the choice: {reason}"));
    }
}

/// "Open at sign-in" in Settings or the tray: the user's own click, so it also turns
/// the system's switch back on when that was off. A change the system refused leaves
/// the choice as it was: the switch must not say what will not happen.
#[cfg(desktop)]
pub(crate) fn set_open_at_sign_in(app: &tauri::AppHandle, on: bool) -> Result<(), String> {
    let before = prefs::load(app).open_at_sign_in;
    prefs::update(app, |p| p.open_at_sign_in = on);
    apply(app).inspect_err(|_| {
        prefs::update(app, |p| p.open_at_sign_in = before);
        adopt_system_switch(app);
        // Its task may have followed the refused choice already.
        #[cfg(windows)]
        login_task::sync(app.clone());
    })
}

/// Take the system's switch into the prefs, both ways: Task Manager or the
/// desktop's panel may have turned it off, or back on, since the last start.
#[cfg(desktop)]
pub(crate) fn adopt_system_switch(app: &tauri::AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    let saved = prefs::load(app);
    let next = adopted(crate::sign_in_switch::read(app), saved.open_at_sign_in, saved.sign_in_entry_written);
    if next != (saved.open_at_sign_in, saved.sign_in_entry_written) {
        prefs::update(app, |p| (p.open_at_sign_in, p.sign_in_entry_written) = next);
    }
}

/// The switch and the "entry written" mark after reading the system: its switch
/// wins both ways, and an entry the app wrote that is gone now was removed by the
/// user, which is "off". With no entry and none written, or a read that failed,
/// nothing changes. Pure.
fn adopted(system: crate::sign_in_switch::SystemSwitch, open: bool, written: bool) -> (bool, bool) {
    use crate::sign_in_switch::SystemSwitch::*;
    match system {
        On => (true, written),
        Off => (false, written),
        Missing if written => (false, false),
        Missing | Unreadable => (open, written),
    }
}

#[cfg(not(desktop))]
pub(crate) fn adopt_system_switch(_app: &tauri::AppHandle) {}

/// Match the login entries to the prefs; the error is why one still says otherwise.
#[cfg(desktop)]
pub(crate) fn apply(app: &tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_autostart::ManagerExt;
    // A development build leaves the login entries alone: one run from the build
    // folder would point the PC at an unoptimized shell at every sign-in.
    if cfg!(debug_assertions) {
        return Ok(());
    }
    let saved = prefs::load(app);
    let want = saved.app_starts_at_sign_in();
    let manager = app.autolaunch();
    #[cfg(windows)]
    login_task::sync(app.clone());
    #[cfg(windows)]
    engine_install::keep_one_entry();
    #[cfg(windows)]
    if !saved.shows_on_this_pc() {
        engine_install::keep_task_for_phone();
    }
    if want {
        // Idempotent, and it REWRITES the entry — which is what migrates an
        // existing registration onto the new `--autostart` argument. On Windows
        // it also writes Task Manager's switch on, which is why it only runs
        // after the switch was read into `saved`.
        manager.enable().map_err(|e| e.to_string())?;
        #[cfg(windows)]
        quote_login_entry(app);
        #[cfg(target_os = "linux")]
        start_by_name(app);
        mark_written(app, true);
        return Ok(());
    }
    // Off with a screen on this PC, on Windows: the Run value stays, switched off
    // the way Task Manager does it, so Startup apps lists Xenon as "Disabled" and
    // can turn it back on. Phone mode removes it, as it always has.
    #[cfg(windows)]
    if saved.shows_on_this_pc() {
        if manager.enable().is_ok() {
            quote_login_entry(app);
            mark_written(app, true);
        }
        return crate::sign_in_switch::mark_off(app);
    }
    // A file the desktop itself switched off stays as the user left it.
    #[cfg(target_os = "linux")]
    if crate::sign_in_switch::user_switched_off(app) {
        return Ok(());
    }
    if manager.is_enabled().unwrap_or(false) {
        // Gated on is_enabled: the underlying crate's Windows `disable()` deletes
        // a registry value and returns an error when it is already absent.
        manager.disable().map_err(|e| e.to_string())?;
    }
    // Its second login entry, which opens the app for the engine.
    #[cfg(target_os = "macos")]
    engine_install::remove_login_item()?;
    mark_written(app, false);
    Ok(())
}

/// Whether the app's own login entry is there by its hand (see `sign_in_entry_written`).
#[cfg(desktop)]
fn mark_written(app: &tauri::AppHandle, written: bool) {
    // macOS has no entry to read back (sign_in_switch::read is None there), so a
    // mark would read as "removed by the user" at the next start.
    if cfg!(target_os = "macos") {
        return;
    }
    if prefs::load(app).sign_in_entry_written != written {
        prefs::update(app, |p| p.sign_in_entry_written = written);
    }
}


#[cfg(not(desktop))]
pub(crate) fn sync_autostart(_app: &tauri::AppHandle) {}

#[cfg(not(desktop))]
pub(crate) fn set_open_at_sign_in(_app: &tauri::AppHandle, _on: bool) -> Result<(), String> {
    Ok(())
}

/// Under a package manager the autostart crate's entry names the bare program
/// in the store: a path the next upgrade retires, and without the wrapper that
/// sets up its libraries. The entry starts it by name instead, through PATH.
/// Same file, so the crate's `is_enabled` and `disable` still find it.
#[cfg(target_os = "linux")]
fn start_by_name(app: &tauri::AppHandle) {
    use crate::managed;
    if !managed::is_managed() {
        return;
    }
    let Some(home) = std::env::var_os("HOME") else { return };
    let file = std::path::Path::new(&home)
        .join(".config/autostart")
        .join(format!("{}.desktop", app.package_info().name));
    if let Err(e) = managed::name_login_entry(&file) {
        crate::crash_log::note("autostart", &format!("could not point the login entry at {}: {e}", managed::PROGRAM));
    }
}

/// Rewrite the Windows login entry with the program path in quotes.
///
/// The autostart crate writes `C:\Users\John Smith\...\xenon-native.exe --autostart`
/// with no quotes. Under a user folder with a space in it Windows then has to
/// guess where the program name ends, and it can drop the `--autostart`
/// argument (the same bug in another Tauri app: localsend/localsend#1293), so a
/// login launch would be taken for a deliberate one. Same value name, so the
/// crate's `is_enabled` and `disable` still find it.
#[cfg(windows)]
fn quote_login_entry(app: &tauri::AppHandle) {
    #[link(name = "advapi32")]
    extern "system" {
        fn RegSetKeyValueW(
            hkey: isize,
            sub_key: *const u16,
            value_name: *const u16,
            kind: u32,
            data: *const core::ffi::c_void,
            bytes: u32,
        ) -> i32;
    }
    // HKEY_CURRENT_USER is the sign-extended (LONG)0x80000001.
    const HKEY_CURRENT_USER: isize = 0x8000_0001_u32 as i32 as isize;
    const REG_SZ: u32 = 1;
    let Ok(exe) = std::env::current_exe() else { return };
    let wide = |s: &str| s.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
    let sub_key = wide(r"Software\Microsoft\Windows\CurrentVersion\Run");
    let name = wide(&app.package_info().name);
    let data = wide(&format!("\"{}\" --autostart", exe.display()));
    let status = unsafe {
        RegSetKeyValueW(
            HKEY_CURRENT_USER,
            sub_key.as_ptr(),
            name.as_ptr(),
            REG_SZ,
            data.as_ptr().cast(),
            (data.len() * 2) as u32,
        )
    };
    if status != 0 {
        crate::crash_log::note("autostart", &format!("could not quote the login entry (error {status})"));
    }
}

#[cfg(test)]
mod tests {
    use super::adopted;
    use crate::sign_in_switch::SystemSwitch::*;

    #[test]
    fn the_system_switch_wins_both_ways() {
        assert_eq!(adopted(Off, true, true), (false, true));
        assert_eq!(adopted(On, false, true), (true, true));
    }

    #[test]
    fn an_entry_the_app_wrote_and_someone_removed_means_off() {
        assert_eq!(adopted(Missing, true, true), (false, false));
    }

    #[test]
    fn no_entry_and_none_written_changes_nothing() {
        // A first start, phone mode, or macOS, where there is nothing to read.
        assert_eq!(adopted(Missing, true, false), (true, false));
        assert_eq!(adopted(Missing, false, false), (false, false));
    }

    #[test]
    fn a_read_that_failed_changes_nothing() {
        assert_eq!(adopted(Unreadable, true, true), (true, true));
        assert_eq!(adopted(Unreadable, false, false), (false, false));
    }
}

//! Windows: the Run value, Task Manager's switch for it, and the app's task.

use super::SystemSwitch;
use std::os::windows::process::CommandExt;

const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const APPROVED_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
// HKEY_CURRENT_USER is the sign-extended (LONG)0x80000001.
const HKEY_CURRENT_USER: isize = 0x8000_0001_u32 as i32 as isize;
const RRF_RT_ANY: u32 = 0x0000_ffff;
const ERROR_FILE_NOT_FOUND: i32 = 2;
const REG_BINARY: u32 = 3;
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[link(name = "advapi32")]
extern "system" {
    fn RegGetValueW(hkey: isize, sub_key: *const u16, value: *const u16, flags: u32,
        kind: *mut u32, data: *mut core::ffi::c_void, bytes: *mut u32) -> i32;
    fn RegSetKeyValueW(hkey: isize, sub_key: *const u16, value_name: *const u16, kind: u32,
        data: *const core::ffi::c_void, bytes: u32) -> i32;
}
#[link(name = "kernel32")]
extern "system" {
    fn GetSystemTimeAsFileTime(time: *mut u64);
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// A value's bytes, `Ok(None)` when the registry says it is not there, `Err` when
/// it could not be read. Sized by asking first: a Run command under a long install
/// path passes any fixed buffer, and a value read as missing counts as removed.
fn value(key: &str, name: &str) -> Result<Option<Vec<u8>>, i32> {
    let (key, name) = (wide(key), wide(name));
    let mut len = 0u32;
    let sized = unsafe {
        RegGetValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr(), RRF_RT_ANY,
            std::ptr::null_mut(), std::ptr::null_mut(), &mut len)
    };
    if sized == ERROR_FILE_NOT_FOUND {
        return Ok(None);
    }
    if sized != 0 {
        return Err(sized);
    }
    let mut data = vec![0u8; len as usize];
    let status = unsafe {
        RegGetValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr(), RRF_RT_ANY,
            std::ptr::null_mut(), data.as_mut_ptr().cast(), &mut len)
    };
    if status != 0 {
        return Err(status);
    }
    data.truncate(len as usize);
    Ok(Some(data))
}

/// The Run value and Task Manager's switch for it.
pub(crate) fn read(app: &tauri::AppHandle) -> SystemSwitch {
    read_named(&app.package_info().name)
}

/// `read` by the value's name.
fn read_named(name: &str) -> SystemSwitch {
    match value(RUN_KEY, name) {
        Ok(None) => return SystemSwitch::Missing,
        Err(_) => return SystemSwitch::Unreadable,
        Ok(Some(_)) => {}
    }
    match value(APPROVED_KEY, name) {
        // Never switched in Task Manager: the Run value alone means on.
        Ok(None) => SystemSwitch::On,
        Ok(Some(data)) => SystemSwitch::from_on(super::approved_is_on(&data).unwrap_or(true)),
        Err(_) => SystemSwitch::Unreadable,
    }
}

/// Switch the Run value off the way Task Manager does, so it lists Xenon as
/// "Disabled" and the user can turn it back on from there.
pub(crate) fn mark_off(app: &tauri::AppHandle) {
    if let Err(status) = mark_off_named(&app.package_info().name) {
        crate::crash_log::note("autostart", &format!("could not switch the login entry off (error {status})"));
    }
}

/// `mark_off` by the value's name; the registry's error code when it fails.
fn mark_off_named(name: &str) -> Result<(), i32> {
    let mut now = 0u64;
    unsafe { GetSystemTimeAsFileTime(&mut now) };
    let data = super::approved_off_data(now);
    let (key, name) = (wide(APPROVED_KEY), wide(name));
    let status = unsafe {
        RegSetKeyValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr(), REG_BINARY,
            data.as_ptr().cast(), data.len() as u32)
    };
    if status == 0 { Ok(()) } else { Err(status) }
}

/// True when the app's own task is there and switched off (Task Scheduler).
/// Blocks on schtasks: call it off the main thread.
pub(crate) fn task_switched_off(task: &str) -> bool {
    let Ok(out) = std::process::Command::new(crate::system32_exe("schtasks.exe"))
        .args(["/Query", "/TN", task, "/XML", "ONE"])
        .creation_flags(CREATE_NO_WINDOW)
        .stderr(std::process::Stdio::null())
        .output()
    else {
        return false;
    };
    out.status.success() && !super::task_xml_is_enabled(&decode(&out.stdout))
}

// schtasks writes its XML as UTF-16LE with a BOM; read as UTF-8 it would hold a
// NUL between every letter and no tag would ever match.
fn decode(bytes: &[u8]) -> String {
    match bytes {
        [0xFF, 0xFE, rest @ ..] => {
            let units: Vec<u16> = rest.as_chunks::<2>().0.iter().map(|c| u16::from_le_bytes(*c)).collect();
            String::from_utf16_lossy(&units)
        }
        _ => String::from_utf8_lossy(bytes).into_owned(),
    }
}

// Against this user's real registry, under a value name of its own: never
// Xenon's entry. Deletes what it wrote whatever the outcome.
#[cfg(test)]
mod registry_tests {
    use super::*;

    #[link(name = "advapi32")]
    extern "system" {
        fn RegDeleteKeyValueW(hkey: isize, sub_key: *const u16, value: *const u16) -> i32;
    }

    const NAME: &str = "XenonSignInSwitchTest";

    fn set(key: &str, kind: u32, data: &[u8]) {
        let (key, name) = (wide(key), wide(NAME));
        let status = unsafe {
            RegSetKeyValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr(), kind, data.as_ptr().cast(), data.len() as u32)
        };
        assert_eq!(status, 0);
    }

    fn clean() {
        for key in [RUN_KEY, APPROVED_KEY] {
            let (key, name) = (wide(key), wide(NAME));
            unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr()) };
        }
    }

    #[test]
    fn task_manager_and_xenon_read_and_write_the_same_switch() {
        clean();
        let outcome = std::panic::catch_unwind(|| {
            assert_eq!(read_named(NAME), SystemSwitch::Missing, "no Run value");
            let command: Vec<u8> = "\"C:\\x.exe\" --autostart\0".encode_utf16().flat_map(u16::to_le_bytes).collect();
            set(RUN_KEY, 1, &command);
            assert_eq!(read_named(NAME), SystemSwitch::On, "a Run value Task Manager never touched is on");
            let long = format!("\"C:\\{}\\xenon-native.exe\" --autostart\0", "Folder name ".repeat(60));
            let long: Vec<u8> = long.encode_utf16().flat_map(u16::to_le_bytes).collect();
            assert!(long.len() > 1024);
            set(RUN_KEY, 1, &long);
            assert_eq!(read_named(NAME), SystemSwitch::On, "a long install path is still there");
            set(APPROVED_KEY, REG_BINARY, &[0x03, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8]);
            assert_eq!(read_named(NAME), SystemSwitch::Off, "switched off in Task Manager");
            set(APPROVED_KEY, REG_BINARY, &[0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
            assert_eq!(read_named(NAME), SystemSwitch::On, "switched back on in Task Manager");
            mark_off_named(NAME).expect("written");
            assert_eq!(read_named(NAME), SystemSwitch::Off, "switched off by Xenon, as Task Manager does");
            let data = value(APPROVED_KEY, NAME).ok().flatten().expect("there");
            assert_eq!(data.len(), 12);
            assert_ne!(data[4..], [0u8; 8], "the moment is recorded, as Task Manager lists it");
        });
        clean();
        assert!(outcome.is_ok(), "see the assertion above");
    }
}

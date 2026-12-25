//! Windows: the sign-in trigger of the "Xenon Edge Widget" task.

use std::os::windows::process::CommandExt;
use std::process::{Command, Output};

use crate::BACKEND_TASK;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn schtasks(args: &[&str]) -> Result<Output, String> {
    let out = Command::new(crate::system32_exe("schtasks.exe"))
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| e.to_string())?;
    if out.status.success() { Ok(out) } else { Err(format!("schtasks exited with {}", out.status)) }
}

fn task_xml(task: &str) -> Result<String, String> {
    Ok(crate::decode_console_bytes(&schtasks(&["/Query", "/TN", task, "/XML"])?.stdout))
}

/// `None` with no task: there is nothing here to switch. Blocks on schtasks.
pub(crate) fn starts(_app: &tauri::AppHandle) -> Option<bool> {
    task_xml(BACKEND_TASK).ok().map(|xml| super::starts_at_sign_in(&xml))
}

/// The task about to be registered over the one that is there keeps a sign-in start the
/// user switched off: a repair of the engine is no reason to turn it back on.
pub(crate) fn keep_choice(fresh: String) -> String {
    let off = task_xml(BACKEND_TASK).is_ok_and(|old| super::triggers_switched_off(&old));
    if off { super::without_sign_in(&fresh) } else { fresh }
}

/// Blocks on schtasks, and on the Windows consent prompt where the task needs one.
pub(crate) fn set(_app: &tauri::AppHandle, on: bool) -> Result<(), String> {
    match set_task(BACKEND_TASK, on) {
        Ok(()) => Ok(()),
        // INSTALL.bat runs as administrator, and only an administrator may change
        // the task it registered.
        Err(reason) => set_elevated(BACKEND_TASK, on).map_err(|e| format!("{reason}; {e}")),
    }
}

/// The change made on the registered task itself, with this user's rights. Never by
/// registering its XML again: into a pipe schtasks may write the console's code page, and
/// a folder with letters outside it would come back as another folder.
fn set_task(task: &str, on: bool) -> Result<(), String> {
    let status = Command::new(powershell()?)
        .raw_arg(change_line(task, on))
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| e.to_string())?;
    if status.success() { Ok(()) } else { Err(format!("PowerShell exited with {status}")) }
}

/// The same change behind one Windows consent prompt. What runs elevated is System32's
/// PowerShell with a fixed command: it changes the triggers of the registered task and
/// reads no file. It starts with the user's environment, as the sensors' prompt does.
fn set_elevated(task: &str, on: bool) -> Result<(), String> {
    crate::engine_install::run_elevated(&powershell()?, &change_line(task, on));
    // Asked again rather than believed: a declined prompt and a failed command look alike.
    if super::starts_at_sign_in(&task_xml(task)?) == on { Ok(()) } else { Err("not changed as administrator".into()) }
}

fn powershell() -> Result<std::path::PathBuf, String> {
    use crate::engine_install::{known_folder, FOLDERID_SYSTEM};
    Ok(known_folder(&FOLDERID_SYSTEM).ok_or("no system folder")?.join(r"WindowsPowerShell\v1.0\powershell.exe"))
}

/// PSModulePath first: a module in the user's folders must not be the one that answers.
fn change_line(task: &str, on: bool) -> String {
    let (flag, enable) = if on { ("$true", " $t.Settings.Enabled = $true;") } else { ("$false", "") };
    format!(
        "-NoProfile -NonInteractive -WindowStyle Hidden -Command \"$env:PSModulePath = $PSHOME + '\\Modules'; \
         $ErrorActionPreference = 'Stop'; $t = Get-ScheduledTask -TaskPath '\\' -TaskName '{task}'; \
         foreach ($r in $t.Triggers) {{ if ($r.CimClass.CimClassName -eq 'MSFT_TaskLogonTrigger') {{ $r.Enabled = {flag} }} }};{enable} \
         Set-ScheduledTask -InputObject $t | Out-Null\""
    )
}

// For real, against a throwaway task of this user: never Xenon's own.
#[cfg(test)]
mod task_tests {
    use super::*;
    use std::path::Path;

    struct Throwaway(String);
    impl Drop for Throwaway {
        fn drop(&mut self) {
            let _ = schtasks(&["/Delete", "/TN", &self.0, "/F"]);
        }
    }

    fn register(name: &str, root: &str) -> Throwaway {
        let task = Throwaway(format!("Xenon Sign-in Test {name} {}", std::process::id()));
        let xml = crate::engine_install::task_xml(Path::new(root), &crate::engine_install::task_user())
            .replace(BACKEND_TASK, &task.0);
        let file = std::env::temp_dir().join(format!("xenon-sign-in-test-{name}-{}.xml", std::process::id()));
        std::fs::write(&file, crate::engine_install::utf16_with_bom(&xml)).unwrap();
        let made = schtasks(&["/Create", "/TN", &task.0, "/F", "/XML", &file.to_string_lossy()]);
        let _ = std::fs::remove_file(&file);
        made.expect("registered");
        task
    }

    #[test]
    fn windows_keeps_the_task_and_only_forgets_the_sign_in() {
        let task = register("plain", r"C:\Xenon test");
        let before = task_xml(&task.0).unwrap();
        assert!(super::super::starts_at_sign_in(&before), "{before}");
        set_task(&task.0, false).expect("off");
        let off = task_xml(&task.0).unwrap();
        assert!(!super::super::starts_at_sign_in(&off), "{off}");
        assert!(crate::sign_in_switch::task_xml_is_enabled(&off), "still runs on demand: {off}");
        assert_eq!(crate::engine_install::root_from_task_xml(&off), crate::engine_install::root_from_task_xml(&before));
        set_task(&task.0, true).expect("on");
        assert!(super::super::starts_at_sign_in(&task_xml(&task.0).unwrap()));
    }

    #[test]
    fn a_folder_with_an_accent_stays_as_it_was() {
        let task = register("accent", r"C:\Xenon perché");
        let before = schtasks(&["/Query", "/TN", &task.0, "/XML"]).unwrap().stdout;
        for on in [false, true] {
            set_task(&task.0, on).expect("changed");
            assert_eq!(super::super::starts_at_sign_in(&task_xml(&task.0).unwrap()), on);
        }
        let after = schtasks(&["/Query", "/TN", &task.0, "/XML"]).unwrap().stdout;
        let arguments = |raw: &[u8]| crate::decode_console_bytes(raw).split_once("<Arguments>").map(|(_, t)| t.split("</Arguments>").next().unwrap_or("").to_string());
        assert_eq!(arguments(&after), arguments(&before));
    }
}

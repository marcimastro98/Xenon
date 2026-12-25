//! Linux: the engine's `systemd --user` unit, enabled or not.

const UNIT: &str = "xenon-backend.service";

/// systemctl is a host binary: never hand it the AppImage's environment.
fn systemctl(args: &[&str]) -> Option<std::process::Output> {
    let exe = crate::find_in_path("systemctl")?;
    crate::host_env_command(&exe).arg("--user").args(args).output().ok()
}

/// `is-enabled` answers in words and by its exit code: only the words tell "disabled"
/// from "no such unit". `None` where there is no unit to switch, which covers a
/// desktop with no user manager: its autostart entry is the only thing that can start
/// the engine there, so without it opening Xenon would start nothing.
pub(crate) fn starts(_app: &tauri::AppHandle) -> Option<bool> {
    state(&String::from_utf8_lossy(&systemctl(&["is-enabled", UNIT])?.stdout))
}

/// True only when the unit is there and the user keeps it from starting at sign-in.
pub(crate) fn switched_off() -> bool {
    systemctl(&["is-enabled", UNIT]).is_some_and(|out| state(&String::from_utf8_lossy(&out.stdout)) == Some(false))
}

fn state(said: &str) -> Option<bool> {
    match said.trim() {
        "enabled" => Some(true),
        "disabled" => Some(false),
        _ => None,
    }
}

/// Neither verb touches the engine that is running now.
pub(crate) fn set(_app: &tauri::AppHandle, on: bool) -> Result<(), String> {
    let out = systemctl(&[if on { "enable" } else { "disable" }, UNIT]).ok_or("systemctl did not run")?;
    if out.status.success() {
        Ok(())
    } else {
        Err(format!("systemctl {}: {}", out.status, String::from_utf8_lossy(&out.stderr).trim()))
    }
}

#[cfg(test)]
mod tests {
    use super::state;

    #[test]
    fn only_a_unit_that_can_be_switched_has_a_state() {
        assert_eq!(state("enabled\n"), Some(true));
        assert_eq!(state("disabled\n"), Some(false));
        for other in ["", "not-found\n", "masked\n", "static\n"] {
            assert_eq!(state(other), None, "{other:?}");
        }
    }
}

// Tests of what the app's uninstaller runs as administrator, and what it leaves alone.

use std::path::Path;

#[test]
fn the_elevated_uninstall_runs_system_tools_with_fixed_commands() {
    use super::super::uninstall::elevated_command;
    let sys = Path::new(r"C:\Windows\System32");
    let dirs = [std::path::PathBuf::from(r"C:\Program Files\Xenon Sensors"), std::path::PathBuf::from(r"C:\ProgramData\Xenon Sensors")];
    let (exe, line) = elevated_command(sys, &dirs, true).expect("a command");
    assert_eq!(exe, sys.join("cmd.exe"), "never this program, which sits in a folder the user can write");
    assert!(line.starts_with("/d /c \""), "no AutoRun from the user's registry");
    assert!(line.contains(r#""C:\Windows\System32\schtasks.exe" /Delete /TN "Xenon Sensors" /F"#));
    assert!(line.contains(r#""C:\Windows\System32\schtasks.exe" /Delete /TN "Xenon Edge Widget" /F"#));
    // The service's PresentMon dies with it, its traces do not: stopped by name.
    assert!(line.contains(r#""C:\Windows\System32\logman.exe" stop XenonFpsService -ets"#));
    assert!(line.contains(r#""C:\Windows\System32\logman.exe" stop XenonFpsServiceGame -ets"#));
    assert!(line.find("logman.exe").unwrap() > line.find("/End").unwrap(), "after the service ended");
    assert!(line.contains(r#"rd /s /q "C:\Program Files\Xenon Sensors""#));
    assert!(line.contains(r#"rd /s /q "C:\ProgramData\Xenon Sensors""#));
    // The machine-wide edge-swipe policy goes too, as UNINSTALL.bat removes it.
    assert!(line.contains(r#""C:\Windows\System32\reg.exe" delete "HKLM\SOFTWARE\Policies\Microsoft\Windows\EdgeUI" /v AllowEdgeSwipe /f"#));
    // Only the block Xenon writes: a value someone else set is left alone.
    let (_, kept) = elevated_command(sys, &dirs, false).expect("a command");
    assert!(!kept.contains("AllowEdgeSwipe"));
    // A path cmd would read as syntax is never put on the line.
    for bad in [r#"C:\x"y"#, r"C:\%TEMP%", r"C:\a^b"] {
        assert!(elevated_command(sys, &[std::path::PathBuf::from(bad)], true).is_none(), "{bad}");
    }
}

#[test]
fn only_the_edge_swipe_block_xenon_writes_is_removed_on_uninstall() {
    use super::super::uninstall::blocks_edge_swipe;
    let query = |v: &str| format!("\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\Policies\\Microsoft\\Windows\\EdgeUI\r\n    AllowEdgeSwipe    REG_DWORD    {v}\r\n\r\n");
    assert!(blocks_edge_swipe(&query("0x0")));
    assert!(!blocks_edge_swipe(&query("0x1")), "turned on by someone else");
    assert!(!blocks_edge_swipe(""), "no value");
}

#[test]
fn the_dashboards_answer_is_taken_only_when_it_is_one_answer() {
    use super::super::uninstall_steps::chosen;
    let args = |list: &[&str]| chosen(list.iter().map(|a| a.to_string()));
    assert_eq!(args(&["--uninstall", "--keep-data"]), Some(true));
    assert_eq!(args(&["--uninstall", "--delete-data"]), Some(false));
    // "Installed apps" passes nothing, and a doubled or unknown flag is no answer: the window asks.
    assert_eq!(args(&["--uninstall"]), None);
    assert_eq!(args(&["--uninstall", "--keep-data", "--delete-data"]), None);
    assert_eq!(args(&["--uninstall", "--yes"]), None);
}

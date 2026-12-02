//! Starts the installed engine's own updater on the build the handoff staged.
//!
//! The engine would do the same on `POST /update/apply`, but engines up to
//! 5.3.2-beta.1 ignore the request's quiet flag and their updater then opens the
//! dashboard in a browser tab: the app already shows it, and nobody asked for a
//! tab. Every updater since 5.0 reads XENON_PORT and XENON_UPDATE_QUIET from its
//! environment and takes -NoElevate on Windows, so the app starts it the way
//! self-update-apply.js does, with quiet set. A build the engine staged itself
//! keeps the handoff away (`Plan::Leave("staged")`), and so does the automatic
//! update of that engine, which only applies what it staged.

use std::path::Path;
use std::process::{Command, Stdio};

pub(super) fn launch(root: &Path, port: u16) -> Result<(), String> {
    let mut command = command(root, port)?;
    command
        .env("XENON_PORT", port.to_string())
        .env("XENON_UPDATE_QUIET", "1")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    started(command)
}

/// Windows: powershell with a console it does not show (a console-less one exits
/// without running the script). The updater starts itself again as a -Worker of
/// its own, which outlives everything that started it.
#[cfg(windows)]
fn command(root: &Path, _port: u16) -> Result<Command, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let applier = updater(root, "update-apply.ps1")?;
    let system = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
    let powershell = Path::new(&system).join("System32").join("WindowsPowerShell").join("v1.0").join("powershell.exe");
    let mut command = Command::new(powershell);
    command
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"])
        .arg(applier)
        .arg("-NoElevate")
        .creation_flags(CREATE_NO_WINDOW);
    Ok(command)
}

/// macOS: in a process group of its own, so quitting Xenon.app, which the
/// updater does to restart the engine with the app, does not take it along.
#[cfg(target_os = "macos")]
fn command(root: &Path, _port: u16) -> Result<Command, String> {
    use std::os::unix::process::CommandExt;
    let mut command = Command::new("/bin/bash");
    command.arg(updater(root, "update-apply.sh")?).process_group(0);
    Ok(command)
}

/// Linux: in a transient systemd unit when there is one, as the engine does: the
/// updater stops the engine's service and must not be inside anything it stops.
/// A unit is given its environment only through --setenv. Without systemd-run, a
/// process group of its own. Host binaries, so not the AppImage's libraries.
#[cfg(target_os = "linux")]
fn command(root: &Path, port: u16) -> Result<Command, String> {
    use crate::backend_nudge_linux::{find_in_path, host_env_command};
    use std::os::unix::process::CommandExt;
    let applier = updater(root, "update-apply.sh")?;
    if let Some(systemd_run) = find_in_path("systemd-run") {
        let mut command = host_env_command(&systemd_run);
        command
            .args(["--user", "--collect", "--quiet", "--unit=xenon-update", "--description=Xenon self-update applier"])
            .arg(format!("--setenv=XENON_PORT={port}"))
            .arg("--setenv=XENON_UPDATE_QUIET=1")
            .arg("/bin/bash")
            .arg(applier);
        return Ok(command);
    }
    let mut command = host_env_command(Path::new("/bin/bash"));
    command.arg(applier).process_group(0);
    Ok(command)
}

fn updater(root: &Path, name: &str) -> Result<std::path::PathBuf, String> {
    let path = root.join("server").join(name);
    if path.is_file() {
        Ok(path)
    } else {
        Err(format!("launch: no {name}"))
    }
}

/// systemd-run hands the updater to systemd and ends: its status says whether the
/// unit started (it fails while an update of the engine's own still runs in
/// `xenon-update`). Anything else is the updater itself, left to run on its own.
fn started(mut command: Command) -> Result<(), String> {
    let is_systemd_run = Path::new(command.get_program()).file_name().is_some_and(|n| n == "systemd-run");
    if is_systemd_run {
        let status = command.status().map_err(|e| format!("launch: {e}"))?;
        return if status.success() { Ok(()) } else { Err(format!("launch: systemd-run {status}")) };
    }
    let mut child = command.spawn().map_err(|e| format!("launch: {e}"))?;
    // Reaped when it ends, so a finished updater leaves no zombie behind the app.
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

//! `xenon-native.exe --uninstall`, the one "Installed apps" entry of an engine
//! this app installed. One question in the Windows language (keep the user's
//! data or not), then: the login tasks go, whatever runs from Xenon's folders
//! stops, the engine's files go, and the app's own uninstaller finishes
//! silently. No console, no PowerShell, no administrator prompt: everything
//! here is the user's own, except the sensor service ("Enable sensors": a task
//! and two folders only an administrator can remove), an engine task raised
//! to run as administrator before 5.1.0 and the machine-wide edge-swipe
//! policy, which ask once together. An engine
//! installed with INSTALL.bat keeps its UNINSTALL.bat, which also undoes what
//! that installer did as administrator.

use std::path::{Path, PathBuf};
use std::time::Duration;

use super::uninstall_words::{self as words, Words};
use super::win_api::{self as api, is_inside};
use super::windows::{local_app_data, quiet, UNINSTALL_KEY};
use crate::BACKEND_TASK;

const APP_TASK: &str = "Xenon App";
/// enable-sensors.ps1's task and folder name (under Program Files and ProgramData).
const SENSOR_SERVICE: &str = "Xenon Sensors";
/// fps-relay.ps1's trace names: its PresentMon ends with the service, the traces
/// stay until a reboot unless stopped by name.
const SENSOR_TRACES: [&str; 2] = ["XenonFpsService", "XenonFpsServiceGame"];
const RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
const APPROVED_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"; // Task Manager's switch
const APP_DATA_DIR: &str = "com.marcimastro98.xenon";
/// The words server/performance/fps-outcome.js writes (its STATES), and nothing else.
const FPS_STATES: [&str; 8] = ["service", "own", "nopm", "signin", "rights", "stopping", "behind", "quiet"];

pub fn run() -> i32 {
    let words = words::for_language(api::ui_language());
    let root = super::target_root().ok();
    // A copy that never finished still carries this app's marker: it is ours to remove.
    let engine = root.as_deref().filter(|r| super::has_engine(r) || is_carried(r));
    if let Some(root) = engine.filter(|r| !is_carried(r)) {
        say(words, &words.not_ours.replace("{path}", &root.to_string_lossy()), api::MB_ICONINFORMATION);
        return 1;
    }
    let keep = match api::message(words.title, words.ask, api::MB_YESNOCANCEL | api::MB_ICONQUESTION) {
        api::IDYES => true,
        api::IDNO => false,
        _ => return 0,
    };
    let shell = std::env::current_exe().ok();
    unregister();
    if !remove_elevated_parts() {
        say(words, &words.task_left.replace("{task}", BACKEND_TASK), api::MB_ICONWARNING);
    }
    stop_processes(engine, shell.as_deref());
    remove_engine_files_beside_app();
    // Read before the engine's files go: the goodbye page may carry it.
    let fps = engine.and_then(fps_outcome);
    let left = engine.and_then(|root| remove_engine(root, keep));
    if !keep {
        remove_app_data();
    }
    match (left, engine) {
        (Some(dir), _) => say(words, &words.partial.replace("{path}", &dir.to_string_lossy()), api::MB_ICONWARNING),
        (None, Some(root)) if keep => {
            let data = root.join("server").join("data");
            say(words, &words.done_kept.replace("{path}", &data.to_string_lossy()), api::MB_ICONINFORMATION);
        }
        _ if keep => say(words, words.done, api::MB_ICONINFORMATION),
        _ => say(words, words.done_all, api::MB_ICONINFORMATION),
    }
    // One optional question on the site: why Xenon is leaving. Nothing is sent unless
    // the person answers there (xenon-app.com/bye.html, the hub's /feedback/leave).
    api::open_web_page(&bye_page(api::ui_language(), fps));
    run_app_uninstaller(shell.as_deref());
    0
}

/// The goodbye page in the Windows language when the site has it (docs/<lang>/bye.html),
/// in English otherwise, with what the Game performance tile last said about the FPS.
/// Primary language ids from winnt.h.
pub(super) fn bye_page(primary: u16, fps: Option<&str>) -> String {
    let lang = match primary {
        0x10 => "it/",
        0x0a => "es/",
        0x0c => "fr/",
        0x11 => "ja/",
        0x12 => "ko/",
        0x04 => "zh/",
        _ => "",
    };
    let fps = fps.filter(|s| FPS_STATES.contains(s)).map(|s| format!("&fps={s}")).unwrap_or_default();
    format!("https://xenon-app.com/{lang}bye.html?os=win{fps}")
}

/// server/data/fps-outcome.json: one word from FPS_STATES, or nothing.
pub(super) fn fps_outcome(root: &Path) -> Option<&'static str> {
    let text = std::fs::read_to_string(root.join("server").join("data").join("fps-outcome.json")).ok()?;
    let value: serde_json::Value = serde_json::from_str(&text).ok()?;
    let state = value.get("state")?.as_str()?;
    FPS_STATES.iter().copied().find(|s| *s == state)
}

fn say(words: &Words, text: &str, icon: u32) {
    api::message(words.title, text, api::MB_OK | icon);
}

/// Only an engine this app put there (install-mode.json says "carried").
pub(super) fn is_carried(root: &Path) -> bool {
    let marker = root.join("server").join("data").join("install-mode.json");
    std::fs::read_to_string(marker)
        .ok()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .is_some_and(|v| v.get("engine").and_then(|e| e.as_str()) == Some("carried"))
}

/// Login tasks, the Run value and the engine's entry. Each may already be
/// gone, which is the wanted state.
fn unregister() {
    for task in [BACKEND_TASK, APP_TASK] {
        let _ = quiet("schtasks.exe").args(["/Delete", "/TN", task, "/F"]).status();
    }
    for key in [RUN_KEY, APPROVED_KEY] { let _ = quiet("reg.exe").args(["delete", key, "/v", "Xenon", "/f"]).status(); }
    let _ = quiet("reg.exe").args(["delete", UNINSTALL_KEY, "/f"]).status();
}

/// What only an administrator can remove: the sensor service, an engine task
/// still raised (unregister() already deleted it when it was not) and the
/// machine-wide edge-swipe block the app or its installer set. One
/// visible prompt, only when one of them is there, never a silent leftover that
/// runs a missing script at every sign-in. False when the engine task is still there.
///
/// What runs elevated is System32's cmd.exe with fixed commands, never this
/// program: it sits in a folder the user can write, beside DLLs it would load.
fn remove_elevated_parts() -> bool {
    let edge_swipe = edge_swipe_blocked();
    let present = task_exists(BACKEND_TASK)
        || task_exists(SENSOR_SERVICE)
        || sensor_service_dirs().iter().any(|d| d.exists())
        || edge_swipe;
    if present {
        if let Some((cmd, line)) = api::known_folder(&api::FOLDERID_SYSTEM).and_then(|sys| elevated_command(&sys, &sensor_service_dirs(), edge_swipe)) {
            api::run_elevated(&cmd, &line);
        }
    }
    !task_exists(BACKEND_TASK)
}

/// `cmd.exe /d /c` (no AutoRun from the user's registry) running schtasks, reg,
/// logman and ping by full path: end and delete the sensor task and stop its
/// frame traces, delete the engine task,
/// turn touch edge swipes back on (as UNINSTALL.bat does), wait for the
/// service's PowerShell to let go, remove both folders (`rd /s`
/// removes a link inside as a link). None when a path holds a character cmd
/// would read as syntax, which a known folder never should.
pub(super) fn elevated_command(system: &Path, dirs: &[PathBuf], edge_swipe: bool) -> Option<(PathBuf, String)> {
    let safe = |p: &Path| {
        let s = p.to_string_lossy().into_owned();
        (!s.is_empty() && !s.contains(['"', '%', '^', '!', '\r', '\n'])).then_some(s)
    };
    let sys = safe(system)?;
    let schtasks = format!("\"{sys}\\schtasks.exe\"");
    let mut steps = vec![
        format!("{schtasks} /End /TN \"{SENSOR_SERVICE}\""),
        format!("{schtasks} /Delete /TN \"{SENSOR_SERVICE}\" /F"),
        format!("{schtasks} /Delete /TN \"{BACKEND_TASK}\" /F"),
    ];
    for trace in SENSOR_TRACES {
        steps.push(format!("\"{sys}\\logman.exe\" stop {trace} -ets"));
    }
    if edge_swipe {
        steps.push(format!("\"{sys}\\reg.exe\" delete \"{}\" /v AllowEdgeSwipe /f", crate::edge_swipe::KEY));
    }
    steps.push(format!("\"{sys}\\PING.EXE\" -n 3 127.0.0.1"));
    for dir in dirs {
        steps.push(format!("rd /s /q \"{}\"", safe(dir)?));
    }
    // The outer quotes are the ones cmd strips from a /c line.
    Some((system.join("cmd.exe"), format!("/d /c \"{} >nul 2>&1\"", steps.join(" >nul 2>&1 & "))))
}

fn sensor_service_dirs() -> Vec<PathBuf> {
    [api::FOLDERID_PROGRAM_FILES, api::FOLDERID_PROGRAM_DATA]
        .iter()
        .filter_map(api::known_folder)
        .map(|dir| dir.join(SENSOR_SERVICE))
        .collect()
}

/// The block Xenon writes (AllowEdgeSwipe = 0). Any other value was set by
/// someone else, an administrator's policy for one, and stays.
fn edge_swipe_blocked() -> bool {
    quiet("reg.exe")
        .args(["query", crate::edge_swipe::KEY, "/v", "AllowEdgeSwipe"])
        .output()
        .is_ok_and(|out| out.status.success() && blocks_edge_swipe(&String::from_utf8_lossy(&out.stdout)))
}

/// `reg query` prints the value as `AllowEdgeSwipe    REG_DWORD    0x0`.
pub(super) fn blocks_edge_swipe(query: &str) -> bool {
    query.lines().any(|l| {
        let mut words = l.split_whitespace();
        words.next() == Some("AllowEdgeSwipe") && words.next() == Some("REG_DWORD") && words.next() == Some("0x0")
    })
}

fn task_exists(task: &str) -> bool {
    quiet("schtasks.exe").args(["/Query", "/TN", task]).output().is_ok_and(|out| out.status.success())
}

/// What the engine and its installer write beside the app (start-hidden.vbs
/// logs there): the app's own uninstaller removes only its own files, so a
/// folder holding these would outlive it. After the engine has stopped.
fn remove_engine_files_beside_app() {
    let Some(dir) = local_app_data().map(|d| d.join("Xenon")) else { return };
    for name in ["node-path.txt", "server.log", "server.log.1", "setup.log"] {
        let _ = std::fs::remove_file(dir.join(name));
    }
}

/// The engine (its Node, the helper, anything else run from its folder) and
/// every other window of this app, chosen by program path, never by port.
fn stop_processes(engine: Option<&Path>, shell: Option<&Path>) {
    let ended = api::end_processes(|program| {
        engine.is_some_and(|root| is_inside(program, root)) || shell.is_some_and(|exe| is_inside(program, exe))
    });
    if ended > 0 {
        // WebView2 and the engine's children let go of their files a moment later.
        std::thread::sleep(Duration::from_millis(1500));
    }
}

/// Removes the engine, or all of it but server\data when `keep`. Each entry on
/// its own, so one held folder does not stop the rest. Tries for about ten
/// seconds: the engine's PowerShell worker finishes the job it was on before it
/// notices the engine is gone, and holds server\ as its folder until then.
/// Returns the folder that still holds something it should not.
fn remove_engine(root: &Path, keep: bool) -> Option<PathBuf> {
    for attempt in 0..6 {
        if attempt > 0 {
            std::thread::sleep(Duration::from_secs(2));
        }
        if keep {
            remove_all_but(root, "server");
            remove_all_but(&root.join("server"), "data");
        } else {
            remove_all_but(root, "");
            let _ = std::fs::remove_dir(root);
        }
        leftovers(root, keep)?;
    }
    leftovers(root, keep)
}

pub(super) fn remove_all_but(dir: &Path, keep: &str) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        if !entry.file_name().to_string_lossy().eq_ignore_ascii_case(keep) {
            let _ = remove_tree(&entry.path());
        }
    }
}

/// A file, a folder, or a link (server\shared is a junction): a link is
/// removed itself, never followed into what it points at.
pub(super) fn remove_tree(path: &Path) -> std::io::Result<()> {
    let meta = std::fs::symlink_metadata(path)?;
    if meta.file_type().is_symlink() {
        return std::fs::remove_dir(path).or_else(|_| std::fs::remove_file(path));
    }
    if meta.is_dir() {
        std::fs::remove_dir_all(path)
    } else {
        std::fs::remove_file(path)
    }
}

pub(super) fn leftovers(root: &Path, keep: bool) -> Option<PathBuf> {
    if !keep {
        return root.exists().then(|| root.to_path_buf());
    }
    let other = |dir: &Path, name: &str| {
        std::fs::read_dir(dir).ok()?.flatten().find(|e| !e.file_name().to_string_lossy().eq_ignore_ascii_case(name))
    };
    (other(root, "server").is_some() || other(&root.join("server"), "data").is_some()).then(|| root.to_path_buf())
}

/// The app's settings and WebView2 data, as UNINSTALL.bat removes them.
fn remove_app_data() {
    let roaming = std::env::var_os("APPDATA").map(PathBuf::from);
    for base in [roaming, local_app_data()].into_iter().flatten().filter(|p| p.is_absolute()) {
        let _ = remove_tree(&base.join(APP_DATA_DIR));
    }
}

/// The installer's own uninstaller removes the app, its shortcuts and its
/// entry. It copies itself out first, so this process can end right away.
fn run_app_uninstaller(shell: Option<&Path>) {
    let Some(uninstaller) = shell.and_then(Path::parent).map(|d| d.join("uninstall.exe")) else { return };
    if uninstaller.is_file() {
        let _ = std::process::Command::new(uninstaller).arg("/S").spawn();
    }
}

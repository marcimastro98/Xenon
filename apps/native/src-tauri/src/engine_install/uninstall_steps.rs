//! The steps of an uninstall that are not about the engine's files: the answer
//! the dashboard already has, what starts Xenon at sign-in, and the hooks it
//! left in the AI tools.

use std::path::Path;

use super::windows::{quiet, quiet_at, runtime_node, UNINSTALL_KEY};
use crate::BACKEND_TASK;

const APP_TASK: &str = "Xenon App";
const RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
const APPROVED_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"; // Task Manager's switch

/// What the dashboard passes after `--uninstall`: whether to keep the data.
pub(super) fn chosen(args: impl Iterator<Item = String>) -> Option<bool> {
    let choices: Vec<bool> = args
        .filter_map(|a| match a.as_str() {
            "--keep-data" => Some(true),
            "--delete-data" => Some(false),
            _ => None,
        })
        .collect();
    // Both at once is nobody's answer: ask.
    (choices.len() == 1).then(|| choices[0])
}

/// Login tasks, the Run values and the engine's entry. Each may already be
/// gone, which is the wanted state.
pub(super) fn unregister() {
    for task in [BACKEND_TASK, APP_TASK] {
        let _ = quiet("schtasks.exe").args(["/Delete", "/TN", task, "/F"]).status();
    }
    for key in [RUN_KEY, APPROVED_KEY] { let _ = quiet("reg.exe").args(["delete", key, "/v", "Xenon", "/f"]).status(); }
    // "Start Ollama at login", which Xenon wrote. Ollama itself stays.
    let _ = quiet("reg.exe").args(["delete", RUN_KEY, "/v", "XenonEdgeOllama", "/f"]).status();
    let _ = quiet("reg.exe").args(["delete", UNINSTALL_KEY, "/f"]).status();
}

/// Xenon's hooks in Claude Code, Codex and Antigravity, taken out with the
/// engine's own Node while it and the engine are still there.
pub(super) fn unlink_integrations(root: &Path) {
    let node = runtime_node(root);
    let script = root.join("server").join("uninstall").join("unlink-integrations.js");
    if node.is_file() && script.is_file() {
        let _ = quiet_at(&node).arg(script).status();
    }
}

//! The handoff's files: the engine this app carries, copied where the installed
//! engine's own updater takes a prepared build from, and the note of the last
//! attempt, kept in the app's own folder.

use std::io;
use std::path::{Path, PathBuf};

use super::Bundle;

/// `<root>/server/data/update`: DATA_DIR/update, where self-update.js prepares a build.
pub(super) fn update_dir(root: &Path) -> PathBuf {
    root.join("server").join("data").join("update")
}

/// A build the engine would take as prepared (self-update.js `staged()`):
/// staged.json naming a version, beside app/server/server.js.
pub(super) fn staged_version(root: &Path) -> Option<String> {
    let dir = update_dir(root);
    if !dir.join("app").join("server").join("server.js").is_file() {
        return None;
    }
    let text = std::fs::read_to_string(dir.join("staged.json")).ok()?;
    let info: serde_json::Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    Some(info.get("version")?.as_str()?.to_string())
}

/// What the updater never takes from a prepared build (the applier's own list,
/// update-apply.ps1 `$protectedPrefixes` and update-apply.sh `is_protected_path`):
/// dependencies, the user's data and the programs the engine downloads itself.
/// The tag's source zip, which is what the engine prepares, has none of them.
pub(super) fn left_out(rel: &Path) -> bool {
    let parts: Vec<String> = rel.components().map(|c| c.as_os_str().to_string_lossy().to_lowercase()).collect();
    if parts.iter().any(|p| p == "node_modules" || p == ".git") {
        return true;
    }
    match parts.as_slice() {
        [top, ..] if top == "node-runtime" => true,
        [server, sub, ..] if server == "server" => matches!(
            sub.as_str(),
            "data" | "shared" | "helper" | "presentmon" | "icue-sdk" | "ffmpeg" | "whisper" | "mediaremote"
        ),
        _ => false,
    }
}

/// Whether the installed engine's updater can copy files here. Its macOS and
/// Linux applier copied only with rsync until copy_tree (5.3.2) added find and
/// tar: over an older engine on a Linux without rsync, every handoff would roll back.
pub(super) fn applier_copies(root: &Path) -> bool {
    if cfg!(windows) {
        return true;
    }
    let applier = std::fs::read_to_string(root.join("server").join("update-apply.sh")).unwrap_or_default();
    applier.contains("copy_tree() {")
        || std::env::var_os("PATH").is_some_and(|p| std::env::split_paths(&p).any(|d| d.join("rsync").is_file()))
}

/// Every file of the bundle's engine the updater would take, relative to it.
fn files_to_stage(src: &Path) -> io::Result<Vec<PathBuf>> {
    let mut out = Vec::new();
    let mut dirs = vec![PathBuf::new()];
    while let Some(rel) = dirs.pop() {
        for entry in std::fs::read_dir(src.join(&rel))? {
            let entry = entry?;
            let child = rel.join(entry.file_name());
            if left_out(&child) {
                continue;
            }
            let kind = entry.file_type()?;
            if kind.is_dir() {
                dirs.push(child);
            } else if kind.is_file() {
                out.push(child);
            }
        }
    }
    Ok(out)
}

/// Copies the engine into a scratch folder, then moves it to update/app and
/// writes staged.json, in that order: the engine takes a build as prepared only
/// once both are there, so a copy cut short is never one. `progress` gets
/// (files copied, files in all).
pub(super) fn stage(bundle: &Bundle, root: &Path, progress: &mut dyn FnMut(usize, usize)) -> io::Result<()> {
    let dir = update_dir(root);
    std::fs::create_dir_all(&dir)?;
    let scratch = dir.join("app.handoff");
    let _ = std::fs::remove_dir_all(&scratch);
    let src = bundle.dir.join("app");
    let files = files_to_stage(&src)?;
    if !files.iter().any(|f| f == Path::new("server").join("server.js").as_path()) {
        return Err(io::Error::new(io::ErrorKind::NotFound, "the carried engine has no server/server.js"));
    }
    for (i, rel) in files.iter().enumerate() {
        let to = scratch.join(rel);
        if let Some(parent) = to.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::copy(src.join(rel), &to)?;
        if i % 100 == 0 {
            progress(i, files.len());
        }
    }
    // A build the engine prepared by itself while this copied is the engine's.
    if staged_version(root).is_some() {
        let _ = std::fs::remove_dir_all(&scratch);
        return Err(io::Error::new(io::ErrorKind::AlreadyExists, "the engine prepared a build meanwhile"));
    }
    let app = dir.join("app");
    // Without staged.json a folder there is a leftover, not a build.
    let _ = std::fs::remove_dir_all(&app);
    std::fs::rename(&scratch, &app)?;
    let marker = serde_json::json!({ "version": bundle.version, "at": now_ms(), "from": "setup" });
    write_atomic(&dir.join("staged.json"), &serde_json::to_vec(&marker)?)
}

/// Takes back a build this handoff prepared, once the update failed or was refused,
/// so the engine's own automatic updater does not try it again on its own.
pub(super) fn unstage(root: &Path, version: &str) {
    let dir = update_dir(root);
    let _ = std::fs::remove_dir_all(dir.join("app.handoff"));
    if staged_version(root).as_deref() == Some(version) {
        let _ = std::fs::remove_file(dir.join("staged.json"));
        let _ = std::fs::remove_dir_all(dir.join("app"));
    }
}

fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, bytes)?;
    std::fs::rename(&tmp, path)
}

fn now_ms() -> u128 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0)
}

pub(super) fn now_secs() -> u64 {
    (now_ms() / 1000) as u64
}

/// The last handoff on this machine: which version, when, and how it ended
/// ("started" when the app was closed before it knew, as the macOS updater does).
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Attempt {
    pub version: String,
    pub at: u64,
    pub state: String,
}

fn attempt_path() -> Option<PathBuf> {
    Some(crate::crash_log::config_dir()?.join("engine-handoff.json"))
}

pub(super) fn last_attempt() -> Option<Attempt> {
    let text = std::fs::read_to_string(attempt_path()?).ok()?;
    let info: serde_json::Value = serde_json::from_str(&text).ok()?;
    Some(Attempt {
        version: info.get("version")?.as_str()?.to_string(),
        at: info.get("at")?.as_u64()?,
        state: info.get("state")?.as_str()?.to_string(),
    })
}

pub(super) fn note_attempt(version: &str, state: &str, reason: &str) {
    let Some(path) = attempt_path() else { return };
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let body = serde_json::json!({ "version": version, "at": now_secs(), "state": state, "reason": reason });
    if let Ok(bytes) = serde_json::to_vec(&body) {
        let _ = write_atomic(&path, &bytes);
    }
}

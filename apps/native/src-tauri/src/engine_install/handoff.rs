//! A newer setup over an older engine: the app hands the engine it carries to
//! the installed engine's own updater.
//!
//! `install` places the carried engine only where there is none. Someone who
//! ran a newer setup over an existing install (a beta over the last stable, or a
//! stable setup with automatic updates off) kept the engine they had, and with it
//! none of the fixes the setup's notes described (Discord, Dec 2026). This copies
//! nothing over the running install. It puts the carried files where the
//! engine's updater takes a prepared build from (`staged.json` + `app/`, what
//! self-update.js makes of the signed release zip) and asks the engine to apply
//! it (`POST /update/apply`). That updater, which every engine since 5.0 has,
//! backs the install up, stops the engine, swaps the files, runs npm, starts it
//! again, checks `/version` and rolls everything back when any step fails. The
//! files come from the signed setup that was just run: nothing is downloaded.
//!
//! The splash waits for the word this sends (`__XENON_HANDOFF__`), so the old
//! dashboard never opens only to drop out under the update.

use std::path::Path;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use super::handoff_stage::{self as files, Attempt};
use super::{has_engine, http, installed_version, log, packaged, target_root, version_newer, Bundle};

/// A failed handoff of one version is tried again after this long, not at every start.
const RETRY_AFTER_SECS: u64 = 24 * 60 * 60;
/// How long the engine may take to answer at all (a first install, a cold boot).
const WAIT_FOR_ENGINE: Duration = Duration::from_secs(10 * 60);
/// From the request to apply to the new version answering: npm included.
const WAIT_FOR_UPDATE: Duration = Duration::from_secs(6 * 60);
/// An updater that has not stopped the engine by then never started.
const WAIT_FOR_STOP: Duration = Duration::from_secs(3 * 60);

/// What decides whether to hand the carried engine over.
#[derive(Debug, Default)]
pub(super) struct Facts {
    pub bundle: String,
    /// The version the engine on the port says it runs.
    pub running: Option<String>,
    /// The version in the folder its login entry names.
    pub on_disk: Option<String>,
    /// The engine can update itself (not a git checkout, its applier is there).
    pub supported: bool,
    /// A build the engine prepared and has not applied yet.
    pub staged: Option<String>,
    /// A Linux package manager owns the files.
    pub managed: bool,
    /// The folder can be written without an administrator.
    pub writable: bool,
    pub last: Option<Attempt>,
    pub now: u64,
}

#[derive(Debug, PartialEq)]
pub(super) enum Plan {
    /// Nothing to do, and why (for the log).
    Leave(&'static str),
    Hand,
}

pub(super) fn decide(f: &Facts) -> Plan {
    let Some(running) = f.running.as_deref() else { return Plan::Leave("no_version") };
    if !version_newer(&f.bundle, running) {
        return Plan::Leave("current");
    }
    // The engine on the port must be the one in the registered folder: a
    // checkout started by hand, or another install, is not this app's to update.
    if f.on_disk.as_deref() != Some(running) {
        return Plan::Leave("other_engine");
    }
    if f.managed {
        return Plan::Leave("managed");
    }
    if !f.supported {
        return Plan::Leave("unsupported");
    }
    // Its own pending build goes first; the next start hands this one over.
    if f.staged.is_some() {
        return Plan::Leave("staged");
    }
    // A folder only an administrator can write would put a UAC prompt up at
    // start, on whichever screen Windows picks.
    if !f.writable {
        return Plan::Leave("read_only");
    }
    let tried = f.last.as_ref().is_some_and(|a| {
        a.version == f.bundle && a.state != "done" && f.now.saturating_sub(a.at) < RETRY_AFTER_SECS
    });
    if tried {
        return Plan::Leave("tried");
    }
    Plan::Hand
}

/// Off the UI thread, at every start of a build that carries an engine.
pub fn spawn(app: &tauri::AppHandle, port: u16) {
    let Some(bundle) = packaged(app) else { return };
    let _ = VERSION.set(bundle.version.clone());
    let pusher = app.clone();
    std::thread::spawn(move || push_until_settled(&pusher));
    std::thread::spawn(move || {
        let end = run(&bundle, port);
        tell(end, 100);
    });
}

/// The whole handoff; its end as the splash reads it: none, done or failed.
fn run(bundle: &Bundle, port: u16) -> &'static str {
    if !answers_within(port, WAIT_FOR_ENGINE) {
        return "none";
    }
    let root = target_root().ok().filter(|r| has_engine(r));
    let facts = gather(bundle, port, root.as_deref());
    let plan = decide(&facts);
    if let Plan::Leave(why) = plan {
        if why != "current" && why != "no_version" {
            log(&format!("handoff of {} left: {why} (running {:?})", bundle.version, facts.running));
        }
        return "none";
    }
    let Some(root) = root else { return "none" };
    let from = facts.running.unwrap_or_default();
    log(&format!("handing engine {} to the installed {from} in {}", bundle.version, root.display()));
    files::note_attempt(&bundle.version, "started", "");
    match hand_over(bundle, &root, port) {
        Ok(()) => {
            files::note_attempt(&bundle.version, "done", "");
            log(&format!("handoff done: the engine runs {}", bundle.version));
            "done"
        }
        Err(reason) => {
            files::note_attempt(&bundle.version, "failed", &reason);
            files::unstage(&root, &bundle.version);
            log(&format!("handoff of {} failed: {reason}; the engine keeps {from}", bundle.version));
            "failed"
        }
    }
}

pub(super) fn gather(bundle: &Bundle, port: u16, root: Option<&Path>) -> Facts {
    let version = http::get_json(port, "/version");
    let status = http::get_json(port, "/update/self-status");
    Facts {
        bundle: bundle.version.clone(),
        running: version.as_ref().and_then(|v| v.get("version")?.as_str().map(str::to_string)),
        on_disk: root.and_then(installed_version),
        supported: status.as_ref().and_then(|s| s.get("supported")?.as_bool()).unwrap_or(false),
        staged: status
            .as_ref()
            .and_then(|s| s.get("staged")?.get("version")?.as_str().map(str::to_string))
            .or_else(|| root.and_then(files::staged_version)),
        managed: cfg!(target_os = "linux") && crate::managed::is_managed(),
        writable: root.is_some_and(writable),
        last: files::last_attempt(),
        now: files::now_secs(),
    }
}

/// Whether this user can create a file in the engine's own folder.
fn writable(root: &Path) -> bool {
    let probe = root.join("server").join(format!(".xenon-write-{}", std::process::id()));
    let ok = std::fs::write(&probe, b"").is_ok();
    let _ = std::fs::remove_file(&probe);
    ok
}

pub(super) fn hand_over(bundle: &Bundle, root: &Path, port: u16) -> Result<(), String> {
    tell("updating", 2);
    files::stage(bundle, root, &mut |done, all| tell("updating", 2 + (58 * done / all.max(1)) as u8))
        .map_err(|e| format!("stage: {e}"))?;
    tell("updating", 60);
    let result_file = root.join("server").join("data").join("update-result.json");
    let result_before = modified(&result_file);
    ask_to_apply(port)?;
    wait_for_version(port, &bundle.version, &result_file, result_before)
}

/// `POST /update/apply`, again while the engine is busy preparing or applying
/// something of its own (it says so at once). `quiet`: an engine from 5.3.2 on
/// then opens no browser tab when done; older ones ignore the body.
fn ask_to_apply(port: u16) -> Result<(), String> {
    for _ in 0..12 {
        let answer = http::request(port, "POST", "/update/apply", r#"{"quiet":true}"#, Duration::from_secs(10));
        let Some((200, body)) = answer else { return Err(format!("apply: no answer ({answer:?})")) };
        let json: serde_json::Value = serde_json::from_str(&body).unwrap_or_default();
        if json.get("ok").and_then(|v| v.as_bool()) == Some(true) {
            return Ok(());
        }
        let error = json.get("error").and_then(|v| v.as_str()).unwrap_or("unknown").to_string();
        if error != "prepare_in_flight" && error != "apply_in_flight" {
            return Err(format!("apply: {error}"));
        }
        std::thread::sleep(Duration::from_secs(5));
    }
    Err("apply: the engine stayed busy".into())
}

/// Until the engine answers with the new version. The updater writes
/// update-result.json when it ends: a new one saying it failed ends the wait.
fn wait_for_version(port: u16, version: &str, result_file: &Path, before: Option<std::time::SystemTime>) -> Result<(), String> {
    let started = Instant::now();
    let mut stopped = false;
    while started.elapsed() < WAIT_FOR_UPDATE {
        let share = started.elapsed().as_secs() * 38 / WAIT_FOR_UPDATE.as_secs().max(1);
        tell("updating", 60 + share.min(38) as u8);
        match http::get_json(port, "/version") {
            Some(v) if v.get("version").and_then(|x| x.as_str()) == Some(version) => return Ok(()),
            Some(_) => {}
            None => stopped = true,
        }
        if modified(result_file) != before {
            if let Some(reason) = failed_result(result_file) {
                return Err(format!("the updater rolled back: {reason}"));
            }
        }
        if !stopped && started.elapsed() > WAIT_FOR_STOP {
            return Err("the updater did not start".into());
        }
        std::thread::sleep(Duration::from_secs(2));
    }
    Err("no answer with the new version in time".into())
}

fn modified(path: &Path) -> Option<std::time::SystemTime> {
    std::fs::metadata(path).and_then(|m| m.modified()).ok()
}

/// The reason of a failed update, from the updater's own result file.
fn failed_result(path: &Path) -> Option<String> {
    let text = std::fs::read_to_string(path).ok()?;
    let info: serde_json::Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    if info.get("ok")?.as_bool()? {
        return None;
    }
    Some(info.get("reason").and_then(|r| r.as_str()).unwrap_or("unknown").to_string())
}

fn answers_within(port: u16, total: Duration) -> bool {
    let started = Instant::now();
    while started.elapsed() < total {
        if super::engine_answers(port, Duration::from_millis(900)) {
            return true;
        }
        std::thread::sleep(Duration::from_secs(1));
    }
    false
}

// ── What the splash is told ─────────────────────────────────────────────────

/// The carried version, shown while the splash waits.
static VERSION: OnceLock<String> = OnceLock::new();
/// Nothing until the handoff has decided: the splash waits a few seconds for it.
static WORD: Mutex<Option<(&'static str, u8)>> = Mutex::new(None);

fn tell(state: &'static str, percent: u8) {
    if let Ok(mut w) = WORD.lock() {
        *w = Some((state, percent.min(100)));
    }
}

fn splash_js() -> Option<String> {
    let (state, percent) = (*WORD.lock().ok()?)?;
    let version = VERSION.get().map(String::as_str).unwrap_or("");
    let body = serde_json::json!({ "state": state, "percent": percent, "version": version });
    Some(format!("try{{window.__XENON_HANDOFF__={body};}}catch(e){{}}"))
}

/// An eval sent before the page has loaded is lost, so the word is sent again
/// every 400 ms until the handoff has ended, and a few times after.
fn push_until_settled(app: &tauri::AppHandle) {
    use tauri::Manager;
    let mut after_end = 0;
    while after_end < 10 {
        let js = splash_js();
        if let (Some(js), Some(win)) = (js, app.get_webview_window("main")) {
            let _ = win.eval(js);
        }
        let ended = WORD.lock().ok().and_then(|w| w.map(|(state, _)| state != "updating")).unwrap_or(false);
        if ended {
            after_end += 1;
        }
        std::thread::sleep(Duration::from_millis(400));
    }
}

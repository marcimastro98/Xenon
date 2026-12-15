//! A newer setup over an older engine: the app hands the engine it carries to
//! the installed engine's own updater.
//!
//! `install` places the carried engine only where there is none. Someone who
//! ran a newer setup over an existing install (a beta over the last stable, or a
//! stable setup with automatic updates off) kept the engine they had, and with it
//! none of the fixes the setup's notes described (Discord, Dec 2026). This copies
//! nothing over the running install. It puts the carried files where the
//! engine's updater takes a prepared build from (`staged.json` + `app/`, what
//! self-update.js makes of the signed release zip) and starts that engine's own
//! updater on it, told to open no browser tab (handoff_launch.rs). That updater,
//! which every engine since 5.0 has, backs the install up, stops the engine,
//! swaps the files, runs npm, starts it again, checks `/version` and rolls
//! everything back when any step fails. The files come from the signed setup
//! that was just run: nothing is downloaded.
//!
//! The splash waits for the word this sends (`__XENON_HANDOFF__`), so the old
//! dashboard never opens only to drop out under the update.

use std::path::Path;
use std::time::{Duration, Instant};

use super::handoff_launch::Updater;
use super::handoff_splash::{push_until_settled, tell, VERSION};
use super::handoff_stage::{self as files, Attempt};
use super::handoff_wait::{modified, wait_for_update, Next, UPDATER_CEILING};
use super::{has_engine, http, installed_version, log, packaged, target_root, version_newer, Bundle};

/// A failed handoff of one version is tried again after this long, not at every start.
const RETRY_AFTER_SECS: u64 = 24 * 60 * 60;
/// How long the engine may take to answer at all (a first install, a cold boot).
const WAIT_FOR_ENGINE: Duration = Duration::from_secs(10 * 60);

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
    /// The installed engine's updater can copy files on this machine.
    pub copies: bool,
    /// The engine on the port refuses to be stopped by this app, so by the updater
    /// it would start too (handoff_reach.rs).
    pub out_of_reach: bool,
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
    // Its updater would copy the new files under the engine it could not stop,
    // find the old version answering, roll back, and do it again every day.
    if f.out_of_reach {
        return Plan::Leave("engine_out_of_reach");
    }
    if !f.copies {
        return Plan::Leave("no_rsync");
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
            log(&format!("handoff of {} failed: {reason} (the engine was {from})", bundle.version));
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
        copies: root.is_some_and(files::applier_copies),
        out_of_reach: out_of_reach(port),
        last: files::last_attempt(),
        now: files::now_secs(),
    }
}

#[cfg(windows)]
fn out_of_reach(port: u16) -> bool {
    super::handoff_reach::engine_out_of_reach(port)
}

/// macOS and Linux: the engine runs as this user, and the updater stops it with a signal.
#[cfg(not(windows))]
fn out_of_reach(_port: u16) -> bool {
    false
}

/// Whether this user can create a file in the engine's own folder.
fn writable(root: &Path) -> bool {
    let probe = root.join("server").join(format!(".xenon-write-{}", std::process::id()));
    let ok = std::fs::write(&probe, b"").is_ok();
    let _ = std::fs::remove_file(&probe);
    ok
}

pub(super) fn hand_over(bundle: &Bundle, root: &Path, port: u16) -> Result<(), String> {
    hand_over_with(bundle, root, port, super::handoff_launch::launch)
}

/// `start` runs the installed engine's updater: handoff_launch::launch, or a
/// stand-in in the tests. What this staged is taken back only once nothing
/// started here can still read it: before the updater runs, or after it ended.
pub(super) fn hand_over_with(
    bundle: &Bundle,
    root: &Path,
    port: u16,
    start: impl FnOnce(&Path, u16) -> Result<Updater, String>,
) -> Result<(), String> {
    let began = Instant::now();
    tell("updating", 2);
    let result_file = root.join("server").join("data").join("update-result.json");
    let result_before = modified(&result_file);
    let started = files::stage(bundle, root, &mut |done, all| tell("updating", 2 + (58 * done / all.max(1)) as u8))
        .map_err(|e| format!("stage: {e}"))
        .and_then(|()| {
            tell("updating", 60);
            start(root, port)
        });
    let updater = match started {
        Ok(updater) => updater,
        Err(reason) => {
            files::unstage(root, &bundle.version);
            return Err(reason);
        }
    };
    match wait_for_update(port, &bundle.version, &result_file, result_before, &updater, began) {
        Next::Done => Ok(()),
        Next::Failed(reason) => {
            files::unstage(root, &bundle.version);
            Err(reason)
        }
        Next::Hung | Next::Wait => {
            log(&format!(
                "handoff of {}: the updater still runs after {} minutes; its staged build is left to it",
                bundle.version,
                UPDATER_CEILING.as_secs() / 60
            ));
            Err("the updater did not end in time".into())
        }
    }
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

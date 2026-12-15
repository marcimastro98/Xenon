//! The handoff's wait: the installed engine's updater works, the app looks every
//! two seconds and decides nothing while that updater still runs (handoff.rs).

use std::path::Path;
use std::time::{Duration, Instant};

use super::handoff_launch::Updater;
use super::handoff_splash::tell;
use super::http;

/// How long an update usually takes, npm included: the splash's bar fills over it.
const USUAL_UPDATE: Duration = Duration::from_secs(6 * 60);
/// An updater still running after this long is hung, not slow: the applier's own
/// waits (backup, npm, 60 s for the new version, 45 s for a rollback) end far
/// sooner. The app stops waiting then, so the person is not held on the splash
/// for good, but leaves its files to it (`Next::Hung`). The splash waits a little
/// longer than this (HANDOFF_MAX_MS in apps/native/splash/index.html).
pub(super) const UPDATER_CEILING: Duration = Duration::from_secs(30 * 60);

/// One look at the update while the updater works.
#[derive(Debug)]
pub(super) struct Look {
    /// The engine answers with the carried version.
    pub updated: bool,
    /// The updater the app started, or the one it handed the work to, still runs.
    pub updater_running: bool,
    /// A new update-result.json says the update failed, and why.
    pub rolled_back: Option<String>,
    /// The look before this one already found the updater ended.
    pub ended_before: bool,
    /// Since the handoff began: staging counts, as it does for the splash.
    pub elapsed: Duration,
}

#[derive(Debug, PartialEq)]
pub(super) enum Next {
    Wait,
    Done,
    /// The updater has ended without the new version: its staged build can go.
    Failed(String),
    /// Still running at the ceiling: given up on, its staged build left in place.
    Hung,
}

/// What to do after a look. Nothing is decided while the updater runs: a slow
/// one (a big backup, an antivirus, a slow npm) still reads the staged build, to
/// copy it and, if it rolls back, to know which files the update added.
pub(super) fn next(look: &Look) -> Next {
    if look.updated {
        return Next::Done;
    }
    if look.updater_running {
        return if look.elapsed >= UPDATER_CEILING { Next::Hung } else { Next::Wait };
    }
    // Ended without a word: one more look, so a single /version that did not
    // answer in time never turns an update that worked into a failed one.
    if look.rolled_back.is_none() && !look.ended_before {
        return Next::Wait;
    }
    Next::Failed(match &look.rolled_back {
        Some(reason) => format!("the updater rolled back: {reason}"),
        None => "the updater ended without the new version".into(),
    })
}

/// Looks every two seconds until `next` decides. Whether the updater runs is
/// asked BEFORE the version: an updater that ends right after its new version
/// answered is then never taken for one that ended without it.
pub(super) fn wait_for_update(
    port: u16,
    version: &str,
    result_file: &Path,
    before: Option<std::time::SystemTime>,
    updater: &Updater,
    started: Instant,
) -> Next {
    let mut ended_before = false;
    loop {
        let elapsed = started.elapsed();
        let share = elapsed.as_secs() * 38 / USUAL_UPDATE.as_secs().max(1);
        tell("updating", 60 + share.min(38) as u8);
        let updater_running = updater.running();
        let updated = http::get_json(port, "/version").is_some_and(|v| v.get("version").and_then(|x| x.as_str()) == Some(version));
        let rolled_back = if modified(result_file) != before { failed_result(result_file) } else { None };
        match next(&Look { updated, updater_running, rolled_back, ended_before, elapsed }) {
            Next::Wait => std::thread::sleep(Duration::from_secs(2)),
            end => return end,
        }
        ended_before = !updater_running;
    }
}

pub(super) fn modified(path: &Path) -> Option<std::time::SystemTime> {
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

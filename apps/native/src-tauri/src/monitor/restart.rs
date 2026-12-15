// Carries "the Edge was found in this run" across a restart of the app.

use std::sync::atomic::Ordering;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};
use super::EDGE_FOUND;

/// The file a restart leaves for the next start, beside display.json: when it was
/// written, in whole seconds since 1970.
const MARKER_FILE: &str = "edge-found-restart";

/// How old a marker may be and still count. A restart is back within seconds, an
/// update installs in between (a minute or two, with a permission prompt). An
/// older one means the relaunch never came, and the start reading it is a launch
/// by hand or at login, which must begin with the Edge unknown.
const MARKER_FRESH: Duration = Duration::from_secs(180);

/// Before the app restarts itself (tray, dashboard, update, see-through window): a
/// run that found the Edge says so to the next one. Otherwise a restart while the
/// Edge sleeps or is off starts with the Edge unknown and, past
/// `EDGE_STARTUP_GRACE`, shows the window on the main screen, which a loss while
/// Xenon runs must never do (issue #186).
pub fn note_restart(app: &AppHandle) {
    if !EDGE_FOUND.load(Ordering::SeqCst) {
        return;
    }
    let (Some(path), Some(now)) = (marker_path(app), unix_now()) else { return };
    if let Err(e) = std::fs::write(&path, now.to_string()) {
        crate::crash_log::note("display", &format!("could not tell the restart the Edge was found: {e}"));
    }
}

/// The restart `note_restart` announced is not coming (an update that failed).
pub fn forget_restart(app: &AppHandle) {
    if let Some(path) = marker_path(app) {
        let _ = std::fs::remove_file(path);
    }
}

/// At launch, before the first placement. Every start takes the marker away, so
/// only the start right after a restart can read it.
pub fn resume_after_restart(app: &AppHandle) {
    let Some(path) = marker_path(app) else { return };
    let Ok(text) = std::fs::read_to_string(&path) else { return };
    let _ = std::fs::remove_file(&path);
    if unix_now().is_some_and(|now| carried_over(parse_marker(&text), now)) {
        EDGE_FOUND.store(true, Ordering::SeqCst);
        crate::crash_log::note("display", "restarted by a run that had found the Edge: a missing Edge is waited for");
    }
}

/// Whether a marker written at `written` still speaks for the start at `now`.
fn carried_over(written: Option<u64>, now: u64) -> bool {
    written.is_some_and(|w| now >= w && now - w <= MARKER_FRESH.as_secs())
}

fn parse_marker(text: &str) -> Option<u64> {
    text.trim().parse().ok()
}

fn marker_path(app: &AppHandle) -> Option<std::path::PathBuf> {
    Some(app.path().app_config_dir().ok()?.join(MARKER_FILE))
}

fn unix_now() -> Option<u64> {
    SystemTime::now().duration_since(UNIX_EPOCH).ok().map(|d| d.as_secs())
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: u64 = 1_800_000_000;

    #[test]
    fn a_restart_moments_ago_carries_the_edge_found() {
        assert!(carried_over(Some(NOW), NOW));
        assert!(carried_over(Some(NOW - 20), NOW));
        assert!(carried_over(Some(NOW - MARKER_FRESH.as_secs()), NOW));
    }

    #[test]
    fn a_start_with_no_marker_carries_nothing() {
        // A launch by hand or at login: no restart wrote one.
        assert!(!carried_over(None, NOW));
    }

    #[test]
    fn a_marker_left_by_a_restart_that_never_came_back_is_ignored() {
        // The relaunch failed and a later start, by hand or at login, finds it.
        assert!(!carried_over(Some(NOW - MARKER_FRESH.as_secs() - 1), NOW));
        assert!(!carried_over(Some(NOW - 86_400), NOW));
    }

    #[test]
    fn a_marker_from_the_future_is_ignored() {
        // The clock was set back between the restart and this start.
        assert!(!carried_over(Some(NOW + 60), NOW));
    }

    #[test]
    fn only_a_whole_number_of_seconds_is_a_marker() {
        assert_eq!(parse_marker("1800000000"), Some(NOW));
        assert_eq!(parse_marker("1800000000\n"), Some(NOW));
        assert_eq!(parse_marker(""), None);
        assert_eq!(parse_marker("18000"), Some(18_000));
        assert_eq!(parse_marker("soon"), None);
        assert_eq!(parse_marker("-5"), None);
    }
}

// Reads and writes display.json, one writer at a time.

use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use super::DisplayPrefs;

fn prefs_path(app: &AppHandle) -> Option<PathBuf> {
    let dir = app.path().app_config_dir().ok()?;
    Some(dir.join("display.json"))
}

/// Load the saved preference, or the default (windowed, primary) if absent/invalid.
pub fn load(app: &AppHandle) -> DisplayPrefs {
    prefs_path(app)
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

/// Persist the preference. Best-effort: failures are ignored (the app still runs,
/// it just won't remember the choice next launch).
///
/// Written temp-then-rename, like every durable store on the server side. A bare
/// `write` truncates first, so a crash or a power cut mid-write leaves a partial
/// file — and `load()` turns any unreadable file into `Default`, which here means
/// the user's screen choice is forgotten AND autostart comes back on for someone
/// who asked for their phone. The rename is atomic on both NTFS and POSIX, so a
/// reader sees either the previous file or the new one and never neither; that
/// is also why `load()` needs no lock of its own.
fn save(app: &AppHandle, prefs: &DisplayPrefs) {
    let Some(path) = prefs_path(app) else { return };
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let Ok(json) = serde_json::to_string_pretty(prefs) else { return };
    let tmp = path.with_extension("json.tmp");
    // fsync BEFORE the rename. The rename is atomic for the directory ENTRY, not
    // for data still sitting in the page cache, so a power cut between the two
    // can leave the entry pointing at a zero-length file — the very
    // "unreadable → Default" outcome this whole dance exists to avoid.
    {
        let Ok(mut f) = std::fs::File::create(&tmp) else { return };
        if f.write_all(json.as_bytes()).is_err() || f.sync_all().is_err() {
            drop(f);
            let _ = std::fs::remove_file(&tmp);
            return;
        }
    }
    // No unlink of the destination first. `std::fs::rename` REPLACES an existing
    // file on Windows as well (MoveFileExW with MOVEFILE_REPLACE_EXISTING) —
    // the belief that it refuses to clobber was simply wrong, and acting on it
    // opened a window in which display.json did not exist at all. A crash (or an
    // app.restart()) inside that window made the next `load()` return `Default`:
    // placement `Auto` and autostart re-enabled for someone who chose "on my
    // phone", i.e. exactly the outcome the doc comment above promises to prevent.
    if std::fs::rename(&tmp, &path).is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
}

/// Serializes the whole load→mutate→save cycle so two writers can't both read the
/// same baseline and clobber each other's field on save (a lost update). Several
/// independent triggers write this one file — the dashboard's swipe-home and RDP
/// toggles each on a spawned thread, plus the tray cursor/focus/full-screen/monitor
/// toggles on the main thread — so a bare `load()`→mutate→`save()` from two of them
/// at once could drop one change.
static WRITE_LOCK: Mutex<()> = Mutex::new(());

/// Atomically load, mutate, and persist the prefs under a process-wide lock. Every
/// read-modify-write of the prefs file MUST go through here rather than calling
/// `load()`/`save()` by hand, or the lock can't protect against a concurrent writer.
pub fn update<F: FnOnce(&mut DisplayPrefs)>(app: &AppHandle, mutate: F) {
    // A poisoned lock only means a previous writer panicked mid-update; the prefs
    // are still readable, so recover the guard and carry on rather than panicking.
    let _guard = WRITE_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut prefs = load(app);
    mutate(&mut prefs);
    save(app, &prefs);
}

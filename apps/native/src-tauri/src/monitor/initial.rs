// Where the window opens at launch, before any watchdog runs.

#[cfg(target_os = "macos")]
use tauri::Manager;
use tauri::{AppHandle, Monitor, WebviewWindow};
use crate::prefs;
use crate::prefs::Placement;
use super::edge::{EDGE_HEIGHT, EDGE_WIDTH, find_edge_in, is_edge_panel};
use super::ids::find_by_id;
use super::pick::pick_in;
use super::place::{monitor_rect, point, windowed_size_for};
#[cfg(target_os = "macos")]
use super::place::wait_until_on;
use super::screens::{app_monitors, app_primary, monitors_of, primary_of};
use super::target::{auto_choice, AutoChoice};

/// How the window should be BUILT — its size, and whether it starts full-screen —
/// decided before it exists and before `place_now` can measure anything.
/// Returns `(width, height, fullscreen)`, the size in logical pixels.
///
/// The builder used to hardcode 2560×720 and `fullscreen(true)`: the Edge panel's
/// exact resolution, and the Edge's own final state, on every machine. On macOS,
/// where the window cannot be built full-screen at all (see the note in `lib.rs`),
/// that first frame was an Edge-shaped window on a machine with no Edge; elsewhere
/// it was a full-screen window that `place_now` shrank a moment later — a launch
/// that covers the whole desktop for a frame and then does not.
///
/// This mirrors `resolve`, deliberately and in the same order, because the only
/// useful question here is "what will `place_now` do a moment from now". An
/// approximation of that question is not cheaper, it is just wrong in both
/// directions: judging the Edge by SIZE ALONE misses one recognised by name only
/// (the hub case `is_edge` exists for) and, worse, matches Xenon's own virtual
/// second-screen display, which advertises 2560×720 — so a user who had chosen a
/// real monitor got the full-screen flash this is meant to remove.
pub fn initial_window(app: &AppHandle, prefs: &prefs::DisplayPrefs) -> (f64, f64, bool) {
    let (target, fullscreen) = initial_target(app, prefs);
    match target {
        Some(m) => {
            if fullscreen {
                let scale = m.scale_factor();
                let size = m.size();
                (
                    size.width as f64 / scale,
                    size.height as f64 / scale,
                    true,
                )
            } else {
                let size = windowed_size_for(&m);
                (size.width, size.height, false)
            }
        }
        // No monitor answered — the Edge's own size is as good a guess as any,
        // and `place_now` corrects it as soon as a screen can be read.
        None => (EDGE_WIDTH as f64, EDGE_HEIGHT as f64, false),
    }
}

/// The OS name of the screen the window is about to open on, for `gpu::arm`:
/// the render GPU has to be the one driving THAT screen, and it is chosen before
/// any window exists.
pub fn initial_screen_name(app: &AppHandle, prefs: &prefs::DisplayPrefs) -> Option<String> {
    initial_target(app, prefs).0.and_then(|m| m.name().cloned())
}

/// Whether `Auto` will wait for the Edge at this launch (see `target::auto_choice`):
/// one has been seen and none is attached yet, the usual state of a login start.
/// A login start then builds the window hidden rather than flashing it on the
/// main screen, and a launch by hand shows a window anyway, as it always did.
/// The wait has only just begun here; the watchdog shows the window when it ends.
pub fn opens_waiting_for_edge(app: &AppHandle, prefs: &prefs::DisplayPrefs) -> bool {
    prefs.placement == Placement::Auto
        && auto_choice(find_edge_in(app_monitors(app)).is_some(), prefs.edge_seen, false, false) == AutoChoice::Wait
}

/// `(target screen, kiosk-or-fullscreen)` before the window exists, mirroring
/// `resolve` (see `initial_window` for why it must).
fn initial_target(app: &AppHandle, prefs: &prefs::DisplayPrefs) -> (Option<Monitor>, bool) {
    let monitors = app_monitors(app);
    let primary = app_primary(app);
    // (target screen, kiosk-or-fullscreen), mirroring `resolve`.
    let (target, fullscreen) = match prefs.placement {
        // Nothing on this PC. A deliberate launch still shows an ORDINARY window
        // (see `apply_target`), so size it like one and never full-screen.
        Placement::Phone => (primary, false),
        Placement::Screen => {
            // The same rule as `chosen_monitor`, so the first frame and the
            // first placement agree on the screen.
            let chosen = pick_in(
                &monitors,
                prefs.monitor.as_deref(),
                prefs.monitor_fingerprint.as_deref(),
            )
            .index()
            .map(|i| monitors[i].clone());
            match chosen {
                // The Edge chosen by name is the kiosk; any other screen honours
                // the saved full-screen preference.
                Some(m) => {
                    let fs = is_edge_panel(&m) || prefs.fullscreen;
                    (Some(m), fs)
                }
                // Chosen screen unplugged: the window will be hidden. Size it as a
                // plain window so that revealing it from the tray is not a surprise.
                None => (primary, false),
            }
        }
        Placement::Auto => match find_edge_in(monitors.clone()) {
            Some(edge) => (Some(edge), true),
            None => {
                let preferred = prefs
                    .monitor
                    .as_deref()
                    .and_then(|id| find_by_id(&monitors, id))
                    .map(|i| monitors[i].clone())
                    .or(primary);
                let fs = prefs.fullscreen;
                (preferred, fs)
            }
        },
    };
    (target.or_else(|| monitors.into_iter().next()), fullscreen)
}

/// Ordinary, controllable desktop window on the given monitor: a title bar, a
/// taskbar entry (unless the user took it off), sized to fit that screen and centred on it. Used off the Edge —
/// the kiosk chrome would trap the user in a borderless fullscreen with no way out.
pub(super) fn place_windowed_on(window: &WebviewWindow, monitor: &Monitor, focus: bool) {
    let _ = window.set_fullscreen(false);
    let _ = window.set_decorations(true);
    crate::title_bar::set(window, true);
    super::taskbar::chosen_button(window);
    let _ = window.set_size(windowed_size_for(monitor));
    centre_on(window, monitor);
    crate::show_desktop::set_excluded_from_peek(window, false);
    if focus {
        let _ = window.set_focus();
    }
}

/// Sit on the target monitor, then centre within it.
#[cfg(not(target_os = "linux"))]
fn centre_on(window: &WebviewWindow, monitor: &Monitor) {
    let rect = monitor_rect(monitor);
    let _ = window.set_position(point(rect.x, rect.y));
    let _ = window.center();
}

/// Not `center()` here: it reads the size the window last reported, and on X11 that is not
/// yet the one just asked for, so on XFCE the window jumped half off the screen.
#[cfg(target_os = "linux")]
fn centre_on(window: &WebviewWindow, monitor: &Monitor) {
    let area = monitor.work_area();
    let size = windowed_size_for(monitor).to_physical::<u32>(monitor.scale_factor());
    let (x, y) = centred((area.position.x, area.position.y), (area.size.width, area.size.height), (size.width, size.height));
    let _ = window.set_position(point(x, y));
}

/// The top-left that puts a window in the middle of a screen's free area.
#[cfg(any(target_os = "linux", test))]
fn centred(origin: (i32, i32), area: (u32, u32), window: (u32, u32)) -> (f64, f64) {
    let middle = |at: i32, room: u32, size: u32| f64::from(at) + (f64::from(room) - f64::from(size)) / 2.0;
    (middle(origin.0, area.0, window.0), middle(origin.1, area.1, window.1))
}

/// Full-screen on the given monitor, but still reachable on an ordinary PC: it
/// stays in the taskbar (unless the user took it off) and a title bar returns if the user leaves
/// full-screen from the tray. (This is the non-Edge "fullscreen" choice — distinct
/// from the borderless, taskbar-hidden Edge kiosk in `place_on_edge`.)
pub(super) fn place_fullscreen_on(window: &WebviewWindow, monitor: &Monitor, focus: bool) {
    let _ = window.set_fullscreen(false);
    let _ = window.set_decorations(true);
    crate::title_bar::set(window, false);
    super::taskbar::chosen_button(window);
    let rect = monitor_rect(monitor);
    let _ = window.set_position(point(rect.x, rect.y));
    // macOS takes a window full screen on the display it is on NOW, so the same
    // wait as `place_on_edge`: the move first, then full screen.
    #[cfg(target_os = "macos")]
    if !wait_until_on(window, monitor) {
        crate::crash_log::note("display", "the window had not reached its screen after 600 ms; going full screen anyway");
    }
    #[cfg(target_os = "macos")]
    allow_full_screen(window);
    let _ = window.set_fullscreen(true);
    crate::show_desktop::set_excluded_from_peek(window, true);
    if focus {
        let _ = window.set_focus();
    }
}

/// macOS refuses full screen to the windows of an app that lives in the menu bar
/// (`ActivationPolicy::Accessory`) unless the window says it can.
#[cfg(target_os = "macos")]
fn allow_full_screen(window: &WebviewWindow) {
    use objc2_app_kit::{NSWindow, NSWindowCollectionBehavior};
    let w = window.clone();
    super::screens::on_main(window.app_handle(), move || {
        let Ok(ns) = w.ns_window() else { return };
        // SAFETY: Tauri's live NSWindow, on the main thread.
        let Some(ns) = (unsafe { ns.cast::<NSWindow>().as_ref() }) else { return };
        ns.setCollectionBehavior(ns.collectionBehavior() | NSWindowCollectionBehavior::FullScreenPrimary);
    });
}

/// The primary monitor, or the first available one if the primary is unknown.
pub(super) fn primary_or_first(window: &WebviewWindow) -> Option<Monitor> {
    primary_of(window).or_else(|| monitors_of(window).and_then(|m| m.into_iter().next()))
}

#[cfg(test)]
mod tests {
    use super::centred;

    #[test]
    fn a_window_sits_in_the_middle_of_the_free_area() {
        // 1280x800 with a 27px panel on top, and the window Xenon asks for there.
        assert_eq!(centred((0, 27), (1280, 773), (1126, 680)), (77.0, 73.5));
        // A second screen to the right keeps its own origin.
        assert_eq!(centred((1920, 0), (1920, 1080), (1920, 1080)), (1920.0, 0.0));
    }
}

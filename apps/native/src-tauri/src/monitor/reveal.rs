// Shows the window for the first time and loads the dashboard into it.

use std::sync::atomic::Ordering;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};
use crate::prefs::Placement;
use super::{DRIVER, EDGE_FOUND, EDGE_STARTUP_GRACE, game_mode, HOME_MODE, NO_SCREEN, place_windowed_on, primary_or_first, raise_quietly, raise_to_activate, SHOW_OVERRIDE, show_window, VISIT, window_is_on};
use super::ids::fingerprint;
use super::placement::push_display_state;
use super::screens::{current_of, monitors_of, on_main, placement_cache, PlacementCache};
use super::target::{apply_target, NoScreen, resolve, Target};

/// One crash-log line per launch: how it started, what was asked, which screens
/// were there and where the window went. A report of "it opened on the wrong
/// screen after a restart" then carries the answer instead of a guess.
pub fn note_startup(window: &WebviewWindow, autostarted: bool) {
    let cache = placement_cache();
    let asked = match cache.mode {
        Placement::Auto => "automatic".to_string(),
        Placement::Phone => "phone".to_string(),
        Placement::Screen => format!(
            "screen {} ({})",
            cache.monitor.as_deref().unwrap_or("-"),
            cache.fingerprint.as_deref().unwrap_or("-")
        ),
    };
    let placed = match resolve(window, &cache) {
        Target::Kiosk(m) => format!("kiosk on {}", fingerprint(&m)),
        Target::Windowed(m, fs) => format!(
            "{} on {}",
            if fs { "full screen" } else { "window" },
            fingerprint(&m)
        ),
        Target::Nothing(NoScreen::Phone) => "nothing (phone)".to_string(),
        Target::Nothing(NoScreen::ChosenMissing) => "hidden until its screen is connected".to_string(),
        // A restart of a run that had found the Edge waits for it without a limit.
        Target::Nothing(NoScreen::EdgeMissing) if EDGE_FOUND.load(Ordering::SeqCst) => {
            "hidden until the Edge is connected".to_string()
        }
        Target::Nothing(NoScreen::EdgeMissing) => {
            format!("hidden, waiting up to {} s for the Edge", EDGE_STARTUP_GRACE.as_secs())
        }
    };
    crate::crash_log::note(
        "display",
        &format!(
            "started {}; show on: {asked}; screens: {}; placed: {placed}",
            if autostarted { "at login" } else { "by hand" },
            screens_text(window)
        ),
    );
}

/// The connected screens as the crash log lists them: name, size, scale, origin.
pub(super) fn screens_text(window: &WebviewWindow) -> String {
    let screens = monitors_of(window)
        .unwrap_or_default()
        .iter()
        .map(|m| {
            let p = m.position();
            format!("{} {} at {},{}", m.name().map(String::as_str).unwrap_or("?"), fingerprint(m), p.x, p.y)
        })
        .collect::<Vec<_>>();
    if screens.is_empty() { "none readable".to_string() } else { screens.join(", ") }
}

/// Xenon opened again while it is already running.
///
/// It used to only un-hide the window, wherever it was, which could leave the
/// dashboard as a small window on the main screen. When the window is already
/// visible where it belongs this only brings it forward (re-placing the kiosk
/// would make it flash); otherwise it does what the tray's "Show Xenon" does.
pub fn reveal(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else { return };
    // The round home button is a place the user chose; just bring it forward.
    let settled = HOME_MODE.load(Ordering::SeqCst)
        || (window.is_visible().unwrap_or(false)
            && match resolve(&window, &placement_cache()) {
                Target::Kiosk(m) | Target::Windowed(m, _) => window_is_on(&window, &m),
                Target::Nothing(_) => false,
            });
    if settled {
        show_window(&window);
        let _ = window.unminimize();
        let _ = window.set_focus();
    } else {
        show_now(app);
    }
}

/// The round button over an app that covers the dashboard was tapped
/// (layers/return_button.rs). With a game running the dashboard comes to the front
/// without the keyboard, which stays with the game.
pub fn come_back(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else { return };
    if cfg!(windows) && game_mode() {
        raise_quietly(&window);
    } else {
        raise_to_activate(&window);
        reveal(app);
    }
}

/// The watchdog's way back for a window `Auto` hid (`NO_SCREEN`): no screen could
/// be read (early at login), or the Edge it waits for is missing (`auto_choice`).
/// Places it the way a launch would as soon as it has a screen, or where it goes
/// without an Edge once a start has waited long enough (`EDGE_STARTUP_GRACE`);
/// until then a no-op. Never takes the focus: it follows a wake or a login.
/// True when the window is shown again.
pub(super) fn reveal_when_placeable(window: &WebviewWindow, cache: &PlacementCache) -> bool {
    let target = resolve(window, cache);
    let windowed = matches!(target, Target::Windowed(..));
    apply_target(window, target, false);
    if NO_SCREEN.load(Ordering::SeqCst) {
        return false;
    }
    crate::crash_log::note("display", if windowed {
        "automatic: no Edge is connected; showing the dashboard on the screen it would use without one"
    } else {
        "the window has its screen again: showing it"
    });
    push_display_state(window.app_handle());
    true
}

/// Tray "Show Xenon": reveal the window now even when a rule wants it hidden
/// (phone mode, or the chosen screen unplugged). Writes nothing — the user asked
/// to see it, not to move house — so the next topology change re-evaluates.
pub fn show_now(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else { return };
    crate::layers::keep_focus_here(app);
    // "Widgets only": the window holds the driver, an empty page, and this person
    // chose not to have the dashboard, so Xenon opens as its menu. A shell that
    // cannot draw the menu has only the dashboard to show: `full=1` skips the
    // server's redirect, and its page load starts the visit and places the window.
    if DRIVER.load(Ordering::SeqCst) {
        if crate::layers::draws_menu() {
            let _ = window.eval(crate::tray::OPEN_MENU_JS);
        } else {
            load_dashboard(&window, "");
        }
        return;
    }
    // Already open: leave it where the user put it.
    if VISIT.load(Ordering::SeqCst) {
        show_window(&window);
        let _ = window.unminimize();
        let _ = window.set_focus();
        return;
    }
    SHOW_OVERRIDE.store(true, Ordering::SeqCst);
    let cache = placement_cache();
    match resolve(&window, &cache) {
        // An open window only comes forward, as it does for a second launch: placing it
        // again would undo the size and the place the user gave it.
        Target::Windowed(_, false) if open_on_a_screen(&window) => {}
        Target::Nothing(_) => {
            // Nowhere legitimate to put it: land on the primary, this session only.
            show_window(&window);
            if let Some(m) = primary_or_first(&window) {
                place_windowed_on(&window, &m, true);
            }
        }
        target => apply_target(&window, target, true),
    }
    let _ = window.unminimize();
    let _ = window.set_focus();
}

/// The tray's "Uninstall Xenon": the dashboard comes forward and asks what to keep
/// (js/uninstall/uninstall.js). The "widgets only" driver becomes the dashboard first,
/// told on its address since its page is not there yet to be asked.
#[cfg(not(windows))]
pub fn ask_uninstall(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else { return };
    if DRIVER.load(Ordering::SeqCst) {
        crate::layers::keep_focus_here(app);
        load_dashboard(&window, "&uninstall=1");
        return;
    }
    show_now(app);
    let _ = window.eval("window.XenonUninstall&&window.XenonUninstall.open()");
}

/// The window is out, minimized or behind others, and its middle is on a screen: a
/// window left where no screen is any more has to be placed again.
fn open_on_a_screen(window: &WebviewWindow) -> bool {
    if HOME_MODE.load(Ordering::SeqCst) || !window.is_visible().unwrap_or(false) {
        return false;
    }
    let _ = window.unminimize();
    let Some(screen) = current_of(window) else { return false };
    let w = window.clone();
    on_main(window.app_handle(), move || Some((w.outer_position().ok()?, w.outer_size().ok()?)))
        .flatten()
        .is_some_and(|(at, size)| middle_is_on(at, size, *screen.position(), *screen.size()))
}

fn middle_is_on(at: PhysicalPosition<i32>, size: PhysicalSize<u32>, origin: PhysicalPosition<i32>, screen: PhysicalSize<u32>) -> bool {
    let within = |start: i32, len: u32, from: i32, span: u32| {
        let middle = i64::from(start) + i64::from(len) / 2;
        middle >= i64::from(from) && middle < i64::from(from) + i64::from(span)
    };
    within(at.x, size.width, origin.x, screen.width) && within(at.y, size.height, origin.y, screen.height)
}

/// Show the dashboard on one of its screens (layers::spec::dashboard_page:
/// only allowlisted words reach here). In "widgets only" the driver page
/// becomes the dashboard with `open=<page>`, which it reads once at boot;
/// otherwise the dashboard is already loaded and is asked directly.
pub fn open_dashboard(app: &AppHandle, page: &'static str, cat: Option<&'static str>) {
    let Some(window) = app.get_webview_window("main") else { return };
    let cat_query = cat.map(|c| format!("&cat={c}")).unwrap_or_default();
    if DRIVER.load(Ordering::SeqCst) {
        crate::layers::keep_focus_here(app);
        load_dashboard(&window, &format!("&open={page}{cat_query}"));
        return;
    }
    show_now(app);
    let cat_arg = cat.map(|c| format!(", cat: '{c}'")).unwrap_or_default();
    let _ = window.eval(format!("window.DashboardOpen && window.DashboardOpen.run({{ open: '{page}'{cat_arg} }})"));
}

/// The driver page leaves for the dashboard; its page load ends the driver.
fn load_dashboard(window: &WebviewWindow, extra: &str) {
    load_local(window, &format!("/?shell=main&full=1{extra}"));
}

pub fn backend_port() -> u16 {
    std::env::var("XENON_PORT").ok().and_then(|p| p.parse::<u16>().ok()).unwrap_or(3030)
}

pub(super) fn load_local(window: &WebviewWindow, path: &str) {
    let port = backend_port();
    if let Ok(url) = tauri::Url::parse(&format!("http://127.0.0.1:{port}{path}")) {
        let _ = window.navigate(url);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_open_window_is_left_alone_only_where_a_screen_still_shows_it() {
        let size = PhysicalSize::new(800, 600);
        let (origin, screen) = (PhysicalPosition::new(1920, 0), PhysicalSize::new(1920, 1080));
        let on = |x, y| middle_is_on(PhysicalPosition::new(x, y), size, origin, screen);
        assert!(on(2000, 100), "inside its screen");
        assert!(on(1600, 100), "hanging over the edge, more than half in");
        assert!(!on(1000, 100), "on the screen next to it");
        assert!(!on(2000, 1000), "under the bottom edge");
        assert!(!on(-32000, -32000), "where Windows parks a minimized window");
    }
}

// Home mode: the window shrinks to a round button and grows back.

use std::sync::atomic::Ordering;
use tauri::{LogicalSize, Manager, Monitor, WebviewWindow};
use crate::layers::return_button;
use crate::prefs::Placement;
use super::{DRIVER, extent, find_edge, HOME_BTN_DIAMETER, HOME_BTN_TOP_MARGIN, HOME_MODE, home_motion, monitor_rect, place_windowed_on, point, primary_or_first, top_bar, VISIT};
use super::pick::chosen_monitor;
use super::screens::{current_of, placement_cache, PlacementCache};
use super::target::{in_home_mode, place_now};

/// Windows 11 rounds the corners of a small window and draws a faint light border
/// around it: under the round button that would peek out as a pale ghost.
#[cfg(windows)]
fn square_corners(window: &WebviewWindow, on: bool) {
    #[link(name = "dwmapi")]
    extern "system" {
        fn DwmSetWindowAttribute(hwnd: isize, attr: u32, value: *const core::ffi::c_void, size: u32) -> i32;
    }
    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const DWMWCP_DEFAULT: u32 = 0;
    const DWMWCP_DONOTROUND: u32 = 1;

    let Ok(hwnd) = window.hwnd() else { return };
    let corner: u32 = if on { DWMWCP_DONOTROUND } else { DWMWCP_DEFAULT };
    unsafe {
        DwmSetWindowAttribute(
            hwnd.0 as isize,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &corner as *const u32 as *const core::ffi::c_void,
            core::mem::size_of::<u32>() as u32,
        );
    }
}

/// The screen the button goes on. The chosen screen comes first: with a monitor
/// picked AND an Edge attached, asking find_edge first would drop the button on the
/// Edge, a different screen from the one the dashboard was just filling.
fn home_screen(window: &WebviewWindow, cache: &PlacementCache) -> Option<Monitor> {
    chosen_monitor(window, cache)
        .or_else(|| find_edge(window))
        .or_else(|| current_of(window))
        .or_else(|| primary_or_first(window))
}

/// Where the smooth round button goes on a screen, and its scale: it is drawn over the
/// shrunken window, because a window can only be cut along whole pixels and that left the
/// circle jagged. The window stays under it, small enough to be hidden whole, so the
/// dashboard goes on running as it did. None where no such button can be drawn: there the
/// window itself is the button.
///
/// Under a bar at the top of the screen, not over it: the Mac's menu bar, which macOS keeps
/// windows out of (the one under the disc would stick out of it), or a taskbar moved there.
fn disc_on(screen: &Monitor) -> Option<([f64; 4], f64)> {
    let rect = monitor_rect(screen);
    // The Mac counts in points, which are already at the screen's scale.
    let scale = if cfg!(target_os = "macos") { 1.0 } else { screen.scale_factor() };
    let top = rect.y + top_bar(screen);
    return_button::home_frame([rect.x, top, rect.x + rect.w, rect.y + rect.h], scale).map(|frame| (frame, scale))
}

/// Swipe-up-to-desktop: collapse the kiosk to a small, round, always-on-top
/// "return" button centred near the top edge of the Edge (or, off the Edge, the
/// monitor it currently sits on), revealing the Windows desktop behind it. It
/// sits at the *top* on purpose: near the bottom it would sit over the Windows
/// taskbar and block it, and the whole point of dropping to the desktop is to
/// reach the taskbar. The round button itself is drawn over the window (`disc_on`);
/// where it cannot be, the dashboard draws one inside it (`native-bridge.js`). The
/// watchdog is paused via `HOME_MODE` so it will not yank the window back to
/// full-screen while the user is on the desktop.
pub fn enter_home(window: &WebviewWindow) {
    let cache = placement_cache();
    // Nothing to collapse when this PC shows nothing or the window was hidden while the page was on
    // its way (Remote Desktop, the tray), and a visit has a title bar.
    let shown = window.is_visible().unwrap_or(true);
    if !shown || cache.mode == Placement::Phone || DRIVER.load(Ordering::SeqCst) || VISIT.load(Ordering::SeqCst) {
        return;
    }
    HOME_MODE.store(true, Ordering::SeqCst);
    // The round button is not a screen of its own: it fades with the rest.
    crate::show_desktop::set_excluded_from_peek(window, false);
    let target = home_screen(window, &cache);
    let _ = window.set_always_on_top(true);
    // The page has already gathered the window into the button (home-motion.js): the disc goes up
    // first, and the window stays out of sight while it takes the button's shape under it.
    if let Some((frame, scale)) = target.as_ref().and_then(disc_on) {
        return_button::at_home(window.app_handle(), frame, scale);
        home_motion::hide(window);
    }
    // The kiosk carries a 640×240 minimum; drop it so the button can be this small.
    let _ = window.set_min_size(None::<LogicalSize<f64>>);
    let _ = window.set_fullscreen(false);
    let _ = window.set_decorations(false);
    crate::title_bar::set(window, false);
    super::taskbar::no_button(window);
    // The shadow is drawn around the window's rectangle, and would peek out behind the
    // round button. Only an undecorated window can turn its shadow off on Windows.
    let _ = window.set_shadow(false);
    #[cfg(windows)]
    square_corners(window, true);
    let _ = window.set_focus();
    if let Some(monitor) = target {
        shrink(window, &monitor);
    }
    home_motion::stop(window);
}

/// Size the window to the button and put it at the top of its screen.
fn shrink(window: &WebviewWindow, monitor: &Monitor) {
    let disc = disc_on(monitor);
    let (x, y, side) = match disc {
        Some(([l, t, r, _], _)) => {
            // The square that fits inside the disc, clear of its smooth edge.
            let side = ((r - l) * std::f64::consts::FRAC_1_SQRT_2 - 4.0).floor();
            let inset = ((r - l - side) / 2.0).round();
            (l + inset, t + inset, side)
        }
        None => {
            // Same units the placement helpers use, for the same reason: on macOS an
            // origin taken from one screen's scale factor and applied under another's
            // lands the button on the wrong display entirely.
            let rect = monitor_rect(monitor);
            let side = (HOME_BTN_DIAMETER as f64).min(rect.w.max(1.0)).min(rect.h.max(1.0));
            // Centred, a small gap below the top, so the taskbar at the bottom stays
            // uncovered and the round button reads as floating.
            (rect.x + (rect.w - side) / 2.0, rect.y + HOME_BTN_TOP_MARGIN as f64, side)
        }
    };
    let _ = window.set_size(extent(side, side));
    let _ = window.set_position(point(x, y));
    if let Some((frame, scale)) = disc {
        return_button::at_home(window.app_handle(), frame, scale);
    }
}

/// While the button is out: a screen that changed size or went away takes the button
/// with it, and the disc stays over the window.
pub(super) fn keep_home(window: &WebviewWindow) {
    if !window.is_visible().unwrap_or(false) {
        return;
    }
    let Some(monitor) = home_screen(window, &placement_cache()) else { return };
    match disc_on(&monitor) {
        Some((frame, scale)) if return_button::is_home_at(frame) => {
            return_button::at_home(window.app_handle(), frame, scale);
        }
        Some(_) => shrink(window, &monitor),
        None => {}
    }
}

/// Return from the desktop: restore the kiosk to its normal placement (Edge kiosk
/// if the Edge is connected, otherwise the saved windowed/full-screen preference),
/// take the round button away, re-arm the minimum size, drop always-on-top, and let
/// the watchdog run again.
pub fn exit_home(window: &WebviewWindow) {
    // The undo runs for EVERY placement. It used to return early on `Phone`,
    // leaving the window as the small always-on-top button with HOME_MODE still
    // set — and that is reachable from shipping UI, not a corner: swipe home,
    // then tray → "On my phone/tablet", which records the mode and deliberately
    // keeps the window this session already has. From there the round button did
    // nothing, "Show Xenon" could not rescue it, the watchdog skips `Phone`, and the only way out was killing
    // the app.
    let disc = in_home_mode()
        .then(|| home_screen(window, &placement_cache()).and_then(|monitor| disc_on(&monitor)))
        .flatten();
    leave_home(window);
    if disc.is_some() {
        home_motion::hide(window);
    }
    // Only the RE-PLACEMENT depends on the mode. Under `Phone`, place_now means
    // "this PC shows nothing", which would take away the window set_placement
    // just promised the current session it could keep — so give it back as an
    // ordinary desktop window on the screen it is already on.
    if placement_cache().mode == Placement::Phone {
        if let Some(monitor) = current_of(window) {
            place_windowed_on(window, &monitor, true);
        }
    } else {
        place_now(window);
    }
    let _ = window.set_focus();
    if let Some((frame, _)) = disc {
        home_motion::closed(window, frame);
    }
}

/// The window is a window again: no disc, no always-on-top, its shadow and its
/// minimum size back. Whoever calls it gives it its place. Also before any other
/// placement (`apply_target`): the tray or a change of screen while the button was
/// out used to leave a full-size dashboard cut to a circle.
pub(super) fn leave_home(window: &WebviewWindow) {
    HOME_MODE.store(false, Ordering::SeqCst);
    home_motion::stop(window);
    return_button::left_home(window.app_handle());
    let _ = window.eval("window.XenonNative && window.XenonNative.leftHome && window.XenonNative.leftHome()");
    #[cfg(windows)]
    square_corners(window, false);
    let _ = window.set_always_on_top(false);
    // Restore the default window shadow the round button turned off (harmless when
    // fullscreen on the Edge; keeps a normal shadow if we fall back to windowed).
    let _ = window.set_shadow(true);
    let _ = window.set_min_size(Some(LogicalSize::new(640.0, 240.0)));
}

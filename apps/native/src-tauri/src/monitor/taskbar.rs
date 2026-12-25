// The dashboard window's button on the taskbar: there for an ordinary window, unless the
// user chose to have the dashboard open without one; never for the Edge kiosk.

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Manager, WebviewWindow};
use crate::prefs;
use super::{HOME_MODE, VISIT};
use super::placement::push_display_state;
use super::screens::{placement_cache, set_placement_cache};
use super::target::{resolve, Target};

/// The window has no button now. It is built without one (startup/main_window.rs).
static WITHOUT: AtomicBool = AtomicBool::new(true);

fn set(window: &WebviewWindow, without: bool) {
    WITHOUT.store(without, Ordering::SeqCst);
    let _ = window.set_skip_taskbar(without);
}

/// The Edge kiosk and the round home button: never on the taskbar.
pub(super) fn no_button(window: &WebviewWindow) {
    set(window, true);
}

/// An ordinary or full-screen dashboard on the PC's own screen: what the user chose.
pub(super) fn chosen_button(window: &WebviewWindow) {
    set(window, placement_cache().taskbar_hidden);
}

/// Called right before a hidden window is shown (`show_window`): an X11 window manager
/// gives no keyboard to a window that arrives without a button, so it arrives with one.
pub(super) fn before_show(window: &WebviewWindow) {
    #[cfg(target_os = "linux")]
    if WITHOUT.load(Ordering::SeqCst) && !window.is_visible().unwrap_or(true) {
        let _ = window.set_skip_taskbar(false);
    }
    #[cfg(not(target_os = "linux"))]
    let _ = window;
}

/// Called right after: the button goes away again. Windows too makes a new one for a
/// window that comes back from hidden (`DeleteTab` acts on a shown one).
pub(super) fn after_show(window: &WebviewWindow) {
    if WITHOUT.load(Ordering::SeqCst) {
        let _ = window.set_skip_taskbar(true);
    }
}

/// Whether this desktop lets a window go without its button. macOS has none to take
/// away (Xenon is a menu bar app, never in the Dock), and Wayland has no such request.
#[cfg(windows)]
pub(super) fn can_hide(_window: &WebviewWindow) -> bool {
    true
}

#[cfg(target_os = "macos")]
pub(super) fn can_hide(_window: &WebviewWindow) -> bool {
    false
}

#[cfg(target_os = "linux")]
pub(super) fn can_hide(window: &WebviewWindow) -> bool {
    super::screens::on_main(window.app_handle(), super::edge::on_x11).unwrap_or(false)
}

/// Settings action: take the dashboard's button off the taskbar, or put it back, and
/// remember it. The window itself stays exactly where it is.
pub fn set_taskbar_hidden(app: &AppHandle, hidden: bool) {
    let mut snapshot = prefs::DisplayPrefs::default();
    prefs::update(app, |p| {
        p.taskbar_hidden = hidden;
        snapshot = p.clone();
    });
    set_placement_cache(&snapshot);
    if let Some(window) = app.get_webview_window("main") {
        // A hidden window gets its button when it is placed again.
        if window.is_visible().unwrap_or(false) && has_own_button(&window) {
            chosen_button(&window);
        }
    }
    push_display_state(app);
}

/// The window is one the choice is about: not the Edge kiosk, not the home button.
fn has_own_button(window: &WebviewWindow) -> bool {
    !HOME_MODE.load(Ordering::SeqCst)
        && (VISIT.load(Ordering::SeqCst) || !matches!(resolve(window, &placement_cache()), Target::Kiosk(_)))
}

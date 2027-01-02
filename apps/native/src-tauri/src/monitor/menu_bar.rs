// macOS: every screen has a menu bar (with "Displays have separate Spaces"), and it keeps the
// window that fills a screen underneath. The Edge kiosk goes over it while nothing else is on
// its screen, and back under it, among the ordinary windows, as soon as something is.

#[cfg(target_os = "macos")]
use {
    super::{in_home_mode, screens::{current_of, placement_cache}, target::{resolve, Target}},
    crate::layers::windows_up_to,
    objc2::{msg_send, rc::Retained, runtime::AnyObject},
    objc2_app_kit::{NSNormalWindowLevel, NSStatusWindowLevel, NSWindow, NSWindowCollectionBehavior},
    objc2_foundation::NSRect,
    std::time::Duration,
    tauri::{AppHandle, Manager, Monitor, WebviewWindow},
};

/// How often it looks: short enough that a window dragged onto the screen shows as it lands.
#[cfg(target_os = "macos")]
const EVERY: Duration = Duration::from_millis(250);
/// The window server's layers a person's windows live on: ordinary (0), floating
/// (3, Xenon's own menu) and modal panels (8). Above are menus and system surfaces.
#[cfg(target_os = "macos")]
const TOP_WINDOW_LAYER: f64 = 8.0;

/// Whether any window but `own` is on `screen`: its middle is, which is the screen
/// macOS shows a window on. All frames are `[left, top, right, bottom]` in points.
fn occupied(screen: [f64; 4], own: u64, windows: impl IntoIterator<Item = (u64, [f64; 4])>) -> bool {
    let [left, top, right, bottom] = screen;
    windows.into_iter().any(|(id, [x0, y0, x1, y1])| {
        let (x, y) = ((x0 + x1) / 2.0, (y0 + y1) / 2.0);
        id != own && x >= left && x < right && y >= top && y < bottom
    })
}

#[cfg(target_os = "macos")]
pub(super) fn watch(app: AppHandle) {
    crate::crash_log::spawn_supervised("xenon-menu-bar", move || loop {
        std::thread::sleep(EVERY);
        let handle = app.clone();
        // Window levels are the main thread's.
        if app.run_on_main_thread(move || look(&handle)).is_err() {
            break;
        }
    });
}

/// The screen the kiosk covers, when the window is on it and it is not the main one:
/// there the menu bar is the person's way to everything, Xenon's icon included.
#[cfg(target_os = "macos")]
fn kiosk_screen(window: &WebviewWindow) -> Option<Monitor> {
    if !window.is_visible().unwrap_or(false) || window.is_minimized().unwrap_or(false) {
        return None;
    }
    let Target::Kiosk(screen) = resolve(window, &placement_cache()) else { return None };
    let main = window.primary_monitor().ok().flatten()?;
    let on_it = current_of(window)?.position() == screen.position();
    (on_it && screen.position() != main.position()).then_some(screen)
}

#[cfg(target_os = "macos")]
fn look(app: &AppHandle) {
    // The round home button sets its own level.
    if in_home_mode() {
        return;
    }
    let Some(window) = app.get_webview_window("main") else { return };
    let Ok(ns) = window.ns_window() else { return };
    // SAFETY: Tauri's live NSWindow, on the main thread.
    let Some(ns) = (unsafe { ns.cast::<NSWindow>().as_ref() }) else { return };
    let screen = kiosk_screen(&window);
    let taken = screen.as_ref().is_some_and(|m| {
        let r = super::monitor_rect(m);
        occupied([r.x, r.y, r.x + r.w, r.y + r.h], ns.windowNumber() as u64, windows_up_to(TOP_WINDOW_LAYER))
    });
    if screen.is_some() && !taken {
        if ns.level() != NSStatusWindowLevel {
            raise(app, ns);
        }
        // Also after a re-pin, which puts the window back under the bar.
        fill(ns, true);
    } else if ns.level() == NSStatusWindowLevel {
        ns.setLevel(NSNormalWindowLevel);
        // Still the kiosk, with company: under the bar again, and behind what arrived
        // (a level change puts the window in front).
        if taken {
            fill(ns, false);
            ns.orderBack(None);
        }
    }
}

/// The window over its whole screen, or over what the menu bar leaves of it. AppKit
/// itself: Tauri's moves keep a window under the bar.
#[cfg(target_os = "macos")]
fn fill(ns: &NSWindow, over_menu_bar: bool) {
    // SAFETY: plain getters of a live window and its screen, on the main thread.
    let screen: Option<Retained<AnyObject>> = unsafe { msg_send![ns, screen] };
    let Some(screen) = screen else { return };
    let mut frame: NSRect = unsafe { msg_send![&*screen, frame] };
    if !over_menu_bar {
        // AppKit counts y up: the bar is what the visible frame leaves out at the top.
        let visible: NSRect = unsafe { msg_send![&*screen, visibleFrame] };
        frame.size.height = visible.origin.y + visible.size.height - frame.origin.y;
    }
    if ns.frame() != frame {
        ns.setFrame_display(frame, true);
    }
}

#[cfg(target_os = "macos")]
fn raise(app: &AppHandle, ns: &NSWindow) {
    // Without this a raised window floats: it follows every Space and Mission Control hides it.
    ns.setCollectionBehavior(ns.collectionBehavior() | NSWindowCollectionBehavior::Managed);
    ns.setLevel(NSStatusWindowLevel);
    // Xenon's own widgets at this level were there first: they stay on top of the dashboard.
    for (label, layer) in app.webview_windows() {
        if !label.starts_with("layer-") || !layer.is_visible().unwrap_or(false) {
            continue;
        }
        let Ok(ptr) = layer.ns_window() else { continue };
        // SAFETY: as above.
        let Some(other) = (unsafe { ptr.cast::<NSWindow>().as_ref() }) else { continue };
        if other.level() >= NSStatusWindowLevel {
            other.orderFrontRegardless();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::occupied;

    // An Edge to the right of a 1512×982 main screen.
    const EDGE: [f64; 4] = [1512.0, 0.0, 4072.0, 720.0];
    const OWN: u64 = 7;

    #[test]
    fn the_dashboard_alone_leaves_the_screen_free() {
        assert!(!occupied(EDGE, OWN, [(OWN, EDGE)]));
        assert!(!occupied(EDGE, OWN, []));
    }

    #[test]
    fn another_window_on_the_screen_takes_it() {
        assert!(occupied(EDGE, OWN, [(OWN, EDGE), (8, [1600.0, 100.0, 2200.0, 600.0])]));
    }

    #[test]
    fn a_window_counts_on_the_screen_that_holds_its_middle() {
        // Mostly on the main screen, its right side over the Edge's left.
        assert!(!occupied(EDGE, OWN, [(8, [1000.0, 100.0, 1700.0, 600.0])]));
        // Dragged past half way.
        assert!(occupied(EDGE, OWN, [(8, [1300.0, 100.0, 2000.0, 600.0])]));
        // On another screen altogether.
        assert!(!occupied(EDGE, OWN, [(8, [0.0, 30.0, 1512.0, 982.0])]));
    }
}

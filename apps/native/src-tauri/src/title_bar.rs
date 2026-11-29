//! The Mac window with no title bar strip: the page runs to the top edge and the
//! three window buttons sit over it, as in most Mac apps. For the ordinary main
//! window (`monitor::place_windowed_on`) and the Xenon menu's window, folded from
//! the start (`fold_menu`); the kiosk and a full-screen window have no title bar
//! at all, and Windows and Linux keep their own (dark) one.
//!
//! WKWebView takes every click, so the bar's own drag goes with the bar. The
//! page gives it back (PAGE_JS): a press on an empty spot in the top band sends
//! `xenon-titlebar:drag`, a double-click `xenon-titlebar:zoom`. Nothing native
//! covers the page, so a button that sits up there still takes its click.

use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Mutex;

use tauri::WebviewWindow;

/// Whether the main window has its title bar folded into the page.
static ON: AtomicBool = AtomicBool::new(false);
/// The height of the band the window buttons sit in, in points; 0 when there is none.
static HEIGHT: AtomicU32 = AtomicU32::new(0);
/// The Xenon menu's window and its band, in points: one at a time, each with a new label.
static MENU: Mutex<Option<(String, u32)>> = Mutex::new(None);

/// The main window's half of the drag, added to its start script on macOS. It
/// acts only while `--mac-titlebar` is set (tell_page), and never on a control.
#[cfg(target_os = "macos")]
pub(crate) const PAGE_JS: &str = r#"(function(){
if (window.top !== window) return;
var CONTROLS = 'a,button,input,select,textarea,label,summary,iframe,video,[role],[contenteditable],[draggable="true"],[tabindex]:not([tabindex="-1"])';
function band(){ var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--mac-titlebar')); return v > 0 ? v : 0; }
function send(v){ try { if (window.__xenonSignal) window.location.href = window.__xenonSignal('xenon-titlebar:' + v); } catch (e) {} }
window.addEventListener('mousedown', function(e){
  if (e.button !== 0 || e.clientY >= band()) return;
  var t = e.target;
  if (t && t.closest && t.closest(CONTROLS)) return;
  if (e.detail === 2) send('zoom'); else if (e.detail === 1) send('drag');
}, true);
})();"#;

/// Fold the title bar into the page (`on`) or leave the window as the caller
/// set it. Call it after the decorations change; any thread.
pub(crate) fn set(window: &WebviewWindow, on: bool) {
    ON.store(on, Ordering::Relaxed);
    #[cfg(target_os = "macos")]
    mac::apply_later(window.clone(), on, 0);
    #[cfg(not(target_os = "macos"))]
    let _ = window;
}

/// The Xenon menu's window, just built: its page runs under the window buttons
/// too (layers/window.rs), told again at each page load (startup/page.rs).
pub(crate) fn fold_menu(window: &WebviewWindow) {
    #[cfg(target_os = "macos")]
    {
        let w = window.clone();
        let _ = window.run_on_main_thread(move || {
            let Some(ns) = mac::ns_window(&w) else { return };
            let band = mac::fold(ns);
            if let Ok(mut m) = MENU.lock() {
                *m = Some((w.label().to_string(), band));
            }
            tell_page(&w);
        });
    }
    #[cfg(not(target_os = "macos"))]
    let _ = window;
}

/// The band the window buttons take over this window's page, in points; 0: none.
fn band_of(window: &WebviewWindow) -> u32 {
    if window.label() == "main" {
        return if ON.load(Ordering::Relaxed) { HEIGHT.load(Ordering::Relaxed) } else { 0 };
    }
    let menu = MENU.lock().ok().and_then(|m| m.clone());
    menu.filter(|(label, _)| label == window.label()).map_or(0, |(_, h)| h)
}

/// Whether this window's page is told a band: the main one, and the menu's once folded.
pub(crate) fn folded(label: &str) -> bool {
    label == "main" || MENU.lock().ok().is_some_and(|m| m.as_ref().is_some_and(|(l, _)| l == label))
}

/// Tell the page how tall the band of the window buttons is (0: none).
pub(crate) fn tell_page(window: &WebviewWindow) {
    let h = band_of(window);
    let js = if h > 0 {
        format!("try{{document.documentElement.style.setProperty('--mac-titlebar','{h}px')}}catch(e){{}}")
    } else {
        "try{document.documentElement.style.removeProperty('--mac-titlebar')}catch(e){}".to_string()
    };
    let _ = window.eval(js);
}

/// `xenon-titlebar:drag` and `xenon-titlebar:zoom` from PAGE_JS.
#[cfg(target_os = "macos")]
pub(crate) fn signal(window: &WebviewWindow, verb: &str) {
    if band_of(window) == 0 {
        return;
    }
    let verb = verb.to_string();
    let w = window.clone();
    // Not inside the navigation hook: a drag holds the main thread until the release.
    let _ = window.run_on_main_thread(move || mac::act(&w, &verb));
}

#[cfg(target_os = "macos")]
mod mac {
    use std::sync::atomic::Ordering;
    use std::time::Duration;

    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSApplication, NSEvent, NSEventType, NSEventModifierFlags, NSWindow, NSWindowStyleMask, NSWindowTitleVisibility};
    use objc2_foundation::{ns_string, NSUserDefaults};
    use tauri::{Manager, WebviewWindow};

    use super::{HEIGHT, ON};

    pub(super) fn ns_window(window: &WebviewWindow) -> Option<&NSWindow> {
        let ptr = window.ns_window().ok()?;
        // SAFETY: tauri hands out the live NSWindow of this window; callers are on the main thread.
        Some(unsafe { &*ptr.cast::<NSWindow>() })
    }

    pub(super) fn act(window: &WebviewWindow, verb: &str) {
        let Some(ns) = ns_window(window) else { return };
        match verb {
            "drag" => drag(ns),
            "zoom" => double_click(ns),
            _ => {}
        }
    }

    /// The press reached the page, not AppKit, so hand AppKit a press of its own
    /// where the pointer is; it then follows the real one until the release.
    fn drag(ns: &NSWindow) {
        if NSEvent::pressedMouseButtons() & 1 == 0 {
            return; // already released: a click, not a drag
        }
        let Some(mtm) = MainThreadMarker::new() else { return };
        let time = NSApplication::sharedApplication(mtm).currentEvent().map(|e| e.timestamp()).unwrap_or(0.0);
        let at = ns.convertPointFromScreen(NSEvent::mouseLocation());
        let press = NSEvent::mouseEventWithType_location_modifierFlags_timestamp_windowNumber_context_eventNumber_clickCount_pressure(
            NSEventType::LeftMouseDown,
            at,
            NSEventModifierFlags::empty(),
            time,
            ns.windowNumber(),
            None,
            0,
            1,
            1.0,
        );
        if let Some(press) = press {
            ns.performWindowDragWithEvent(&press);
        }
    }

    /// What a double-click on a title bar does, as set in System Settings > Desktop & Dock.
    fn double_click(window: &NSWindow) {
        let action = NSUserDefaults::standardUserDefaults().stringForKey(ns_string!("AppleActionOnDoubleClick"));
        match action.map(|a| a.to_string()).as_deref() {
            Some("Minimize") => window.miniaturize(None),
            Some("None") => {}
            _ => window.performZoom(None),
        }
    }

    /// On the main thread, once the title bar is back: `set_decorations(true)`
    /// lands there a moment later (tao queues it) and would undo a style set before it.
    pub(super) fn apply_later(window: WebviewWindow, on: bool, tries: u8) {
        let app = window.app_handle().clone();
        let _ = app.run_on_main_thread(move || {
            if ON.load(Ordering::Relaxed) != on {
                return; // a newer call decides
            }
            let Some(ns) = ns_window(&window) else { return };
            if on && !ns.styleMask().contains(NSWindowStyleMask::Titled) {
                if tries < 40 {
                    std::thread::spawn(move || {
                        std::thread::sleep(Duration::from_millis(25));
                        apply_later(window, on, tries + 1);
                    });
                }
                return;
            }
            HEIGHT.store(if on { fold(ns) } else { 0 }, Ordering::Relaxed);
            super::tell_page(&window);
        });
    }

    /// The page under the window buttons; returns the band they take, in points.
    pub(super) fn fold(ns: &NSWindow) -> u32 {
        // A style change drops the keyboard focus from the page; give it back.
        let responder = ns.firstResponder();
        ns.setStyleMask(ns.styleMask() | NSWindowStyleMask::FullSizeContentView);
        if let Some(r) = responder {
            ns.makeFirstResponder(Some(&r));
        }
        ns.setTitlebarAppearsTransparent(true);
        ns.setTitleVisibility(NSWindowTitleVisibility::Hidden);
        (ns.frame().size.height - ns.contentLayoutRect().size.height).max(0.0).round() as u32
    }
}

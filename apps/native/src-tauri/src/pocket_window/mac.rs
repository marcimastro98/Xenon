//! The pocket on a Mac (pocket_window.rs), on the main thread: the keyboard handed back to the app it was
//! taken from (and Bit back in the notch), and grown out of the notch, its frame and level set on AppKit itself.

use std::sync::atomic::{AtomicI32, Ordering};
use std::sync::mpsc;
use std::time::Duration;

use objc2::msg_send;
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject};
use objc2_app_kit::{NSEvent, NSStatusWindowLevel, NSWindow};
use objc2_foundation::{NSPoint, NSRect, NSSize};
use tauri::{AppHandle, Manager, WebviewWindow};

/// The app that was in front when the pocket opened (its pid; 0 none): it gets the keyboard back when the
/// pocket goes, as from Spotlight. Left active, Xenon put its next window (the menu, Settings) in front.
static BEFORE: AtomicI32 = AtomicI32::new(0);

/// Before the pocket takes the focus: which app had it. Queued on the main thread ahead of the focus.
pub(super) fn remember_front(app: &AppHandle) {
    let _ = app.run_on_main_thread(|| {
        BEFORE.store(crate::layers::front_app().map_or(0, |(_, pid)| pid), Ordering::SeqCst);
    });
}

/// The pocket went: that app in front again, unless the person went to another one meanwhile.
pub(super) fn give_back(app: &AppHandle) {
    let _ = app.run_on_main_thread(|| {
        crate::layers::bit_desk::island::veil::set(false);
        let pid = BEFORE.swap(0, Ordering::SeqCst);
        if pid == 0 || crate::layers::front_app().is_some() {
            return;
        }
        let Some(class) = AnyClass::get(c"NSRunningApplication") else { return };
        let before: Option<Retained<AnyObject>> = unsafe { msg_send![class, runningApplicationWithProcessIdentifier: pid] };
        if let Some(before) = before {
            let _: bool = unsafe { msg_send![&*before, activateWithOptions: 0usize] };
        }
    });
}

/// At `r` (physical x, y, w, h, y down from the top) at the island's level, over the menu bar; the Bit in the
/// notch steps aside meanwhile (layers/bit_desk/island/veil.rs), as the pocket draws Bit in its first row.
/// `setFrame` is not held under the menu bar as Tauri's moves are.
pub(super) fn place(win: &WebviewWindow, r: [i32; 4], scale: f64) {
    let win = win.clone();
    let s = scale.max(0.5);
    let frame = NSRect::new(
        NSPoint::new(f64::from(r[0]) / s, crate::layers::glow_macos::main_height() - f64::from(r[1] + r[3]) / s),
        NSSize::new(f64::from(r[2]) / s, f64::from(r[3]) / s),
    );
    let handle = win.clone();
    let _ = handle.run_on_main_thread(move || {
        let Ok(ptr) = win.ns_window() else { return };
        // SAFETY: tauri hands out the live NSWindow of this window, read here on the main thread.
        let ns = unsafe { &*ptr.cast::<NSWindow>() };
        ns.setLevel(NSStatusWindowLevel);
        crate::layers::bit_desk::island::veil::set(true); // Bit stands in the pocket meanwhile
        ns.setFrame_display(frame, true);
        ns.orderFrontRegardless();
        // A see-through window's shadow follows what it drew: drawn again for the new size.
        ns.invalidateShadow();
    });
}

/// How often a press off the pocket is looked for while it shows.
const PRESS_EVERY: Duration = Duration::from_millis(33);

/// A press anywhere off the pocket sends it back (pocket_window.rs `leave`): the focus alone missed some, on
/// the desktop or in its first moments. The buttons are read while it shows, as layers/macos/region.rs does;
/// only a press that starts off it counts, never one held from inside.
pub(super) fn watch_presses(app: &AppHandle, turn: u64) {
    let app = app.clone();
    std::thread::spawn(move || {
        let mut held = true; // the tap that opened it may still be down
        loop {
            std::thread::sleep(PRESS_EVERY);
            let Some(win) = app.get_webview_window(super::LABEL) else { return };
            if super::TURN.load(Ordering::SeqCst) != turn {
                return;
            }
            let (tx, rx) = mpsc::channel();
            if app.run_on_main_thread(move || { let _ = tx.send(press(&win)); }).is_err() {
                return;
            }
            let Ok((down, off)) = rx.recv_timeout(Duration::from_secs(1)) else { continue };
            if down && off && !held && super::TURN.load(Ordering::SeqCst) == turn {
                return super::leave(&app);
            }
            held = down;
        }
    });
}

/// Whether a mouse button is down, and the pointer off the pocket's frame.
fn press(win: &WebviewWindow) -> (bool, bool) {
    let down = NSEvent::pressedMouseButtons() != 0;
    let Ok(ptr) = win.ns_window() else { return (down, false) };
    // SAFETY: tauri hands out the live NSWindow of this window, read here on the main thread.
    let f = unsafe { &*ptr.cast::<NSWindow>() }.frame();
    let p = NSEvent::mouseLocation();
    let inside = p.x >= f.origin.x && p.x < f.origin.x + f.size.width && p.y >= f.origin.y && p.y < f.origin.y + f.size.height;
    (down, !inside)
}

//! Bit steps aside from the notch while its pocket, grown out of the island, holds it (pocket_window/mac.rs)
//! and stands in the pocket's own first row: its panel goes see-through and lets taps through to the pocket,
//! and is back when the pocket goes. It also steps out of the menu bar's way with the island (tuck.rs), and out
//! of sight while a Space slides past (space.rs). On the main thread.

use std::sync::atomic::{AtomicBool, Ordering};

use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::{msg_send, MainThreadMarker};
use objc2_app_kit::{NSApplication, NSStatusWindowLevel, NSWindow};
use objc2_foundation::NSRect;

static ASIDE: AtomicBool = AtomicBool::new(false);
static TUCKED: AtomicBool = AtomicBool::new(false);
static SLIDING: AtomicBool = AtomicBool::new(false);

/// Bit's panel stands one level over the island (macos.rs `create`); nothing else of Xenon does.
const BIT_LEVEL: isize = NSStatusWindowLevel + 1;

pub fn set(aside: bool) {
    ASIDE.store(aside, Ordering::SeqCst);
    each(|w| apply(w, false));
}

/// Out of the menu bar's way with the island, and back: faded, as the island shrinks.
pub fn tuck(on: bool) {
    TUCKED.store(on, Ordering::SeqCst);
    each(|w| apply(w, true));
}

/// Out of sight while a Space slides past (space.rs): gone at once, faded back in.
pub fn slide(on: bool) {
    SLIDING.store(on, Ordering::SeqCst);
    each(|w| apply(w, !on));
}

/// Where Bit's panel is, in AppKit's points.
pub fn bit_frame() -> Option<NSRect> {
    let mut at = None;
    each(|w| at = Some(w.frame()));
    at
}

fn each(mut f: impl FnMut(&NSWindow)) {
    let Some(mtm) = MainThreadMarker::new() else { return };
    for w in NSApplication::sharedApplication(mtm).windows().iter() {
        if w.level() == BIT_LEVEL {
            f(&w);
        }
    }
}

/// A new panel brought in front: aside already when the pocket is open.
pub(in crate::layers::bit_desk) fn bring(w: &NSWindow) {
    apply(w, false);
    w.orderFrontRegardless();
}

fn apply(w: &NSWindow, fade: bool) {
    let away = ASIDE.load(Ordering::SeqCst) || TUCKED.load(Ordering::SeqCst) || SLIDING.load(Ordering::SeqCst);
    let alpha: f64 = if away { 0.0 } else { 1.0 };
    if fade {
        let animator: Retained<AnyObject> = unsafe { msg_send![w, animator] };
        let _: () = unsafe { msg_send![&*animator, setAlphaValue: alpha] };
    } else {
        w.setAlphaValue(alpha);
    }
    w.setIgnoresMouseEvents(away);
}

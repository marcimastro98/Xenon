//! Bit steps aside from the notch while its pocket, grown out of the island, holds it (pocket_window/mac.rs)
//! and stands in the pocket's own first row: its panel goes see-through and lets taps through to the pocket,
//! and is back when the pocket goes. On the main thread.

use std::sync::atomic::{AtomicBool, Ordering};

use objc2::MainThreadMarker;
use objc2_app_kit::{NSApplication, NSStatusWindowLevel, NSWindow};

static ASIDE: AtomicBool = AtomicBool::new(false);

/// Bit's panel stands one level over the island (macos.rs `create`); nothing else of Xenon does.
const BIT_LEVEL: isize = NSStatusWindowLevel + 1;

pub fn set(aside: bool) {
    ASIDE.store(aside, Ordering::SeqCst);
    let Some(mtm) = MainThreadMarker::new() else { return };
    for w in NSApplication::sharedApplication(mtm).windows().iter() {
        if w.level() == BIT_LEVEL {
            apply(&w);
        }
    }
}

/// A new panel brought in front: aside already when the pocket is open.
pub(in crate::layers::bit_desk) fn bring(w: &NSWindow) {
    apply(w);
    w.orderFrontRegardless();
}

fn apply(w: &NSWindow) {
    let aside = ASIDE.load(Ordering::SeqCst);
    w.setAlphaValue(if aside { 0.0 } else { 1.0 });
    w.setIgnoresMouseEvents(aside);
}

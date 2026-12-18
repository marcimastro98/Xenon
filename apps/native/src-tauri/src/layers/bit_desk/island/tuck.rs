//! The island steps out of the menu bar's way: its wings cover whatever an app or the status bar shows next to
//! the notch, so while the pointer is up in the menu bar near them, and not on Bit, the black shrinks back behind
//! the camera and Bit with it (veil.rs). When the pointer goes, both come back. A repeating NSTimer reads the
//! pointer while an island is up (island_macos.rs), a few cheap reads on the main thread, and hides the island
//! while a Space slides past (space.rs). Main thread only.

use std::cell::RefCell;

use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, NSObject};
use objc2::{define_class, msg_send, sel, MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{NSEvent, NSWindow};
use objc2_foundation::{NSPoint, NSRect};

use super::{space, veil};

/// How often the pointer is read while an island is up, in seconds.
const EVERY: f64 = 0.05;
/// How far beyond the wings, in points, the pointer already counts as reaching for what they cover.
const REACH: f64 = 60.0;

struct Tuck {
    window: Retained<NSWindow>,
    full: NSRect,
    small: NSRect,
    tucked: bool,
    sliding: bool,
    timer: Option<Retained<AnyObject>>,
    target: Option<Retained<Watch>>,
}

thread_local! {
    static NOW: RefCell<Option<Tuck>> = const { RefCell::new(None) };
}

define_class!(
    // The NSTimer's target: one look at the pointer.
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "XenonBitIslandTuck"]
    struct Watch;

    impl Watch {
        #[unsafe(method(look:))]
        fn look(&self, _timer: &AnyObject) {
            look();
        }
    }
);

/// Whether the island is tucked away now: show() keeps it behind the camera until the pointer goes.
pub fn tucked() -> bool {
    NOW.with(|n| n.borrow().as_ref().is_some_and(|t| t.tucked))
}

/// The island's window, its full frame and the notch's own: watched from now on.
pub fn follow(window: &Retained<NSWindow>, full: NSRect, small: NSRect) {
    let Some(mtm) = MainThreadMarker::new() else { return };
    NOW.with(|n| {
        let mut n = n.borrow_mut();
        if let Some(t) = n.as_mut() {
            t.window = window.clone();
            t.full = full;
            t.small = small;
            return;
        }
        let target: Retained<Watch> = unsafe { msg_send![Watch::alloc(mtm), init] };
        let timer = AnyClass::get(c"NSTimer").map(|c| -> Retained<AnyObject> {
            let none: Option<&AnyObject> = None;
            unsafe {
                msg_send![c, scheduledTimerWithTimeInterval: EVERY, target: &*target, selector: sel!(look:), userInfo: none, repeats: true]
            }
        });
        *n = Some(Tuck { window: window.clone(), full, small, tucked: false, sliding: false, timer, target: Some(target) });
    });
}

/// The island went: the timer stops and Bit is back.
pub fn stop() {
    let gone = NOW.with(|n| n.borrow_mut().take());
    if let Some(t) = gone {
        if let Some(timer) = t.timer {
            let _: () = unsafe { msg_send![&*timer, invalidate] };
        }
        drop(t.target);
        space::forget();
        if t.tucked {
            veil::tuck(false);
        }
        if t.sliding {
            veil::slide(false);
        }
    }
}

fn inside(r: NSRect, p: NSPoint) -> bool {
    p.x >= r.origin.x && p.x < r.origin.x + r.size.width && p.y >= r.origin.y && p.y < r.origin.y + r.size.height
}

/// The pointer up in the menu bar next to the wings, and not on Bit.
fn reaching(full: NSRect, p: NSPoint) -> bool {
    let band = p.y >= full.origin.y && p.x >= full.origin.x - REACH && p.x <= full.origin.x + full.size.width + REACH;
    band && !veil::bit_frame().is_some_and(|b| inside(b, p))
}

fn look() {
    let p = NSEvent::mouseLocation();
    let slide = space::sliding();
    NOW.with(|n| {
        let mut n = n.borrow_mut();
        let Some(t) = n.as_mut() else { return };
        if slide != t.sliding {
            // Gone at once as the Space starts to slide, faded back in once it has stopped.
            t.sliding = slide;
            veil::slide(slide);
            if slide {
                t.window.setAlphaValue(0.0);
            } else {
                let animator: Retained<AnyObject> = unsafe { msg_send![&*t.window, animator] };
                let _: () = unsafe { msg_send![&*animator, setAlphaValue: 1.0f64] };
            }
        }
        let want = reaching(t.full, p);
        if want == t.tucked {
            return;
        }
        t.tucked = want;
        veil::tuck(want);
        let to = if want { t.small } else { t.full };
        let animator: Retained<AnyObject> = unsafe { msg_send![&*t.window, animator] };
        let _: () = unsafe { msg_send![&*animator, setFrame: to, display: true] };
    });
}

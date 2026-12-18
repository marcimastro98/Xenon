//! A Space sliding past: macOS slides every window, ours at any level, with the Space it leaves and the one it
//! enters, so the island and Bit would cross the screen as a black box while the camera stays where it is. No
//! public signal says a slide started; it shows as windows that already existed coming on screen together, the
//! other Space's (a new window has a higher number than any seen). The island hides until the Space it left
//! takes its windows off the screen (tuck.rs reads this at its pace). Main thread only.

use std::cell::RefCell;
use std::collections::HashSet;
use std::ffi::c_void;
use std::time::{Duration, Instant};

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGWindowListCreate(option: u32, relative_to: u32) -> *const c_void;
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    fn CFArrayGetCount(array: *const c_void) -> isize;
    fn CFArrayGetValueAtIndex(array: *const c_void, index: isize) -> *const c_void;
    fn CFRelease(object: *mut objc2::runtime::AnyObject);
}

/// kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements.
const ON_SCREEN: u32 = 1 | (1 << 4);
/// After the other Space's windows leave the screen, this long before the island comes back.
const STILL: Duration = Duration::from_millis(120);
/// Back in any case after this: a slide takes about a second.
const LONGEST: Duration = Duration::from_millis(1300);

#[derive(Default)]
struct Watch {
    shown: HashSet<u32>,
    top: u32,
    since: Option<Instant>,
    left: Option<Instant>,
}

thread_local! {
    static WATCH: RefCell<Watch> = RefCell::new(Watch::default());
}

/// The window numbers on screen now.
fn on_screen() -> HashSet<u32> {
    // SAFETY: a CF array of CGWindowID values (not CF objects) that this function owns and releases.
    unsafe {
        let list = CGWindowListCreate(ON_SCREEN, 0);
        if list.is_null() {
            return HashSet::new();
        }
        let out = (0..CFArrayGetCount(list)).map(|i| CFArrayGetValueAtIndex(list, i) as usize as u32).collect();
        CFRelease(list.cast_mut().cast());
        out
    }
}

/// Whether a Space is sliding past, as far as can be told now.
pub fn sliding() -> bool {
    let now = Instant::now();
    let shown = on_screen();
    WATCH.with(|w| {
        let mut w = w.borrow_mut();
        let first = w.shown.is_empty();
        let back = shown.iter().filter(|id| **id <= w.top && !w.shown.contains(id)).count();
        let gone = w.shown.iter().any(|id| !shown.contains(id));
        if !first && back >= 1 && w.since.is_none() {
            w.since = Some(now);
            w.left = None;
        }
        // The slide ends as the Space it left takes its windows off the screen.
        if w.since.is_some() && gone {
            w.left = Some(now);
        }
        w.top = w.top.max(shown.iter().copied().max().unwrap_or(0));
        w.shown = shown;
        if let Some(since) = w.since {
            let still = w.left.is_some_and(|l| now.duration_since(l) >= STILL);
            if still || now.duration_since(since) >= LONGEST {
                w.since = None;
            }
        }
        w.since.is_some()
    })
}

/// The island went: start again from nothing.
pub fn forget() {
    WATCH.with(|w| *w.borrow_mut() = Watch::default());
}

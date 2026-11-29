//! Which screens have a notch, the camera cut into a MacBook's top edge: Bit
//! can live in it (layers/bit_desk/island.rs), and the page offers that only
//! where one is (display_info.rs `notch`).
//!
//! AppKit answers on the main thread only. There every read refreshes what is
//! known; elsewhere the last answer serves, which is right for long: only the
//! built-in screen has one, and its place changes only with the arrangement.

/// A screen's notch, physical pixels: the camera from `l` to `r`, `h` down from its top.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Notch {
    pub l: i32,
    pub r: i32,
    pub h: i32,
}

/// The notch of the screen at (`x`, `y`), `w` x `h` physical pixels, if it has one.
#[cfg(target_os = "macos")]
pub fn notch_at(x: i32, y: i32, w: u32, h: u32) -> Option<Notch> {
    mac::notch_at((x, y, w, h))
}

#[cfg(not(target_os = "macos"))]
pub fn notch_at(_x: i32, _y: i32, _w: u32, _h: u32) -> Option<Notch> {
    None
}

#[cfg(target_os = "macos")]
mod mac {
    use std::sync::Mutex;

    use objc2::rc::Retained;
    use objc2::runtime::{AnyClass, AnyObject};
    use objc2::{msg_send, sel, MainThreadMarker};
    use objc2_foundation::{NSEdgeInsets, NSRect};

    use super::Notch;

    type Key = (i32, i32, u32, u32);

    /// The screens AppKit last described: their place and size, and their notch.
    static KNOWN: Mutex<Vec<(Key, Option<Notch>)>> = Mutex::new(Vec::new());
    /// Screens match when their corners and sizes are this close, physical pixels.
    const SAME_PX: i32 = 2;

    fn same(a: Key, b: Key) -> bool {
        (a.0 - b.0).abs() <= SAME_PX && (a.1 - b.1).abs() <= SAME_PX
            && a.2.abs_diff(b.2) as i32 <= SAME_PX && a.3.abs_diff(b.3) as i32 <= SAME_PX
    }

    pub(super) fn notch_at(key: Key) -> Option<Notch> {
        let mut known = KNOWN.lock().unwrap_or_else(|e| e.into_inner());
        if MainThreadMarker::new().is_some() {
            *known = read();
        }
        known.iter().find(|(k, _)| same(*k, key)).and_then(|(_, n)| *n)
    }

    fn read() -> Vec<(Key, Option<Notch>)> {
        let Some(class) = AnyClass::get(c"NSScreen") else { return Vec::new() };
        let screens: Retained<AnyObject> = unsafe { msg_send![class, screens] };
        let count: usize = unsafe { msg_send![&*screens, count] };
        // The first screen holds the menu bar; AppKit counts y up from its bottom edge.
        let main = if count > 0 {
            let first: Retained<AnyObject> = unsafe { msg_send![&*screens, objectAtIndex: 0usize] };
            let f: NSRect = unsafe { msg_send![&*first, frame] };
            f.size.height
        } else {
            0.0
        };
        (0..count)
            .map(|i| {
                let screen: Retained<AnyObject> = unsafe { msg_send![&*screens, objectAtIndex: i] };
                let (f, s): (NSRect, f64) = unsafe { (msg_send![&*screen, frame], msg_send![&*screen, backingScaleFactor]) };
                let px = |v: f64| (v * s).round();
                let key = (px(f.origin.x) as i32, px(main - f.origin.y - f.size.height) as i32, px(f.size.width) as u32, px(f.size.height) as u32);
                (key, notch_of(&screen, s))
            })
            .collect()
    }

    fn notch_of(screen: &AnyObject, s: f64) -> Option<Notch> {
        // macOS 12 and later; a Mac with a notch has it.
        let knows: bool = unsafe { msg_send![screen, respondsToSelector: sel!(auxiliaryTopLeftArea)] };
        if !knows {
            return None;
        }
        let inset: NSEdgeInsets = unsafe { msg_send![screen, safeAreaInsets] };
        let (left, right): (NSRect, NSRect) =
            unsafe { (msg_send![screen, auxiliaryTopLeftArea], msg_send![screen, auxiliaryTopRightArea]) };
        let (l, r) = (left.origin.x + left.size.width, right.origin.x);
        if inset.top <= 0.0 || left.size.width <= 0.0 || right.size.width <= 0.0 || r <= l {
            return None;
        }
        // The areas are in the desktop's points, so the camera is where Bit's lane counts.
        Some(Notch { l: (l * s).round() as i32, r: (r * s).round() as i32, h: (inset.top * s).round() as i32 })
    }
}

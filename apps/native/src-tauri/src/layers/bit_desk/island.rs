//! Bit in a Mac's notch: the black of the camera grows a wing on each side,
//! one Bit wide, and Bit lives in it, the way the Dynamic Island does. It
//! stands in a wing and now and then runs behind the camera to the other one.
//! Plain numbers in physical pixels, the same on every OS so they are tested
//! everywhere (unit_tests.rs); only macos.rs and island_macos.rs draw them.

use std::sync::Mutex;

use super::{fraction, place, Area, Lane};

#[cfg(target_os = "macos")]
pub mod space;
#[cfg(target_os = "macos")]
pub mod tuck;
#[cfg(target_os = "macos")]
pub mod veil;

/// The island Bit stands in now, physical (l, t, r, b): its pocket grows out of it (pocket_window.rs).
static NOW: Mutex<Option<[i32; 4]>> = Mutex::new(None);

/// The island Bit stands in now; None off a notch.
pub fn now() -> Option<[i32; 4]> {
    NOW.lock().ok().and_then(|s| *s)
}

/// Kept by state.rs as Bit is drawn (`Some` in a notch) and when it closes.
#[cfg(any(target_os = "macos", test))]
pub(super) fn keep(a: Option<Area>) {
    if let Ok(mut s) = NOW.lock() {
        *s = a.map(|a| [a.l, a.t, a.r, a.b]);
    }
}

/// Kept between Bit and the island's edges, logical pixels.
pub const PAD: f64 = 3.0;
/// Behind the camera Bit cannot be seen, so it hurries across.
pub const BEHIND_SPEEDUP: f64 = 4.0;
/// The island's bottom corners, logical pixels: about the notch's own.
/// Drawn by island_macos.rs only.
#[cfg(target_os = "macos")]
pub const RADIUS: f64 = 9.0;

/// A screen's notch: the camera's span along the top edge and how far down it reaches.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Default)]
pub struct Notch {
    pub l: i32,
    pub r: i32,
    pub t: i32,
    pub b: i32,
}

/// How far down the black reaches: the notch's own height for a small Bit, and
/// a quarter or a half more below it for a medium or large one (the page's
/// cell, 2 to 4 logical px, desk-spot.js), as the Dynamic Island grows.
pub fn depth(notch: Notch, size: u32) -> i32 {
    let h = notch.b - notch.t;
    h + (size.clamp(2, 4) as i32 - 2) * h / 4
}

/// The cell size that fits Bit's `body` rows in the black, `depth` tall. The
/// rows over its head (what it holds up) go off the top of the screen.
pub fn cell(depth: i32, body: usize, pad: i32) -> i32 {
    ((depth - 2 * pad) / (body.max(1) as i32)).max(1)
}

/// The black around the notch, `depth` tall: a wing on each side, Bit's width `w` and its pads.
pub fn rect(notch: Notch, w: i32, pad: i32, depth: i32) -> Area {
    let wing = w + 2 * pad;
    Area { l: notch.l - wing, t: notch.t, r: notch.r + wing, b: notch.t + depth }
}

/// Where Bit walks: across the whole island, behind the camera too. At 0 it
/// fills the left wing, at 1 the right one.
pub fn lane(island: Area, pad: i32) -> Lane {
    Lane { l: island.l + pad, r: (island.r - pad).max(island.l + pad), floor: island.b - pad }
}

/// Whether a Bit `w` wide at `x` along the lane is even partly behind the camera.
pub fn behind(lane: &Lane, notch: Notch, w: i32, x: f64) -> bool {
    let (left, _) = place(lane, x, w, 0);
    left + w > notch.l && left < notch.r
}

/// A place where Bit can be seen: one behind the camera goes to the nearer wing.
pub fn seen(lane: &Lane, notch: Notch, w: i32, x: f64) -> f64 {
    if !behind(lane, notch, w, x) {
        return fraction(x);
    }
    let (left, _) = place(lane, x, w, 0);
    if left + w - notch.l <= notch.r - left { 0.0 } else { 1.0 }
}

#[cfg(any(target_os = "macos", test))]
/// The island's picture, `w` x `h`: black, its top edge flat against the
/// screen's and its bottom corners rounded by `r`, the edge antialiased.
/// Premultiplied BGRA rows, top-down, like `paint`.
pub fn pill(w: usize, h: usize, r: f64) -> Vec<u8> {
    let mut px = vec![0u8; w * h * 4];
    let r = r.min(w as f64 / 2.0).min(h as f64).max(0.0);
    for y in 0..h {
        for x in 0..w {
            let a = coverage(x as f64 + 0.5, y as f64 + 0.5, w as f64, h as f64, r);
            let i = (y * w + x) * 4;
            px[i + 3] = (a * 255.0).round() as u8;
        }
    }
    px
}

#[cfg(any(target_os = "macos", test))]
/// How much of the pixel centred at (x, y) the shape covers, 0 to 1.
fn coverage(x: f64, y: f64, w: f64, h: f64, r: f64) -> f64 {
    let cy = h - r;
    if r <= 0.0 || y <= cy {
        return 1.0;
    }
    let cx = if x < r { r } else if x > w - r { w - r } else { return 1.0 };
    let d = (x - cx).hypot(y - cy);
    (r - d + 0.5).clamp(0.0, 1.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_black_grows_below_the_notch_with_bits_size() {
        let n = Notch { l: 0, r: 10, t: 0, b: 64 };
        assert_eq!((depth(n, 2), depth(n, 3), depth(n, 4), depth(n, 6)), (64, 80, 96, 96));
        assert_eq!(cell(80, 14, 6), 4, "a 14-row body in the medium black");
    }
}

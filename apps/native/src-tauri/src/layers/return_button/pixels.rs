//! The round button's picture, the same on every system: a dark disc with a thin
//! ring and the Xenon mark, as the page draws the button Xenon shrinks to
//! (server/js/native-bridge/home-button.js).

use tauri::image::Image;

static MARK: Image<'static> = tauri::include_image!("./icons/128x128@2x.png");
/// The mark's side, of the whole button.
const MARK_SHARE: f64 = 0.58;
/// The mark is drawn in cells this wide, the first ones starting here across and down.
const CELL: f64 = 20.0;
const FIRST: (f64, f64) = (8.0, 18.0);
const TOP: [f64; 3] = [27.0, 36.0, 49.0];
const BOTTOM: [f64; 3] = [10.0, 14.0, 19.0];
const RING: [f64; 3] = [80.0, 200.0, 180.0];
const RING_ALPHA: f64 = 0.55;

fn mix(a: [f64; 3], b: [f64; 3], k: f64) -> [f64; 3] {
    std::array::from_fn(|i| a[i] + (b[i] - a[i]) * k)
}

/// The mark averaged over the square of side `span` (in its own pixels) at `x`,
/// `y`: its colour, already times its alpha, and that alpha, 0 to 1.
fn mark_at(x: f64, y: f64, span: f64) -> ([f64; 3], f64) {
    let (w, h) = (MARK.width() as usize, MARK.height() as usize);
    let range = |from: f64, max: usize| {
        let start = from.round();
        let end = (from + span).round().max(start + 1.0);
        (start.max(0.0) as usize).min(max)..(end.max(0.0) as usize).min(max)
    };
    let (mut rgb, mut alpha, mut n) = ([0.0; 3], 0.0, 0.0);
    for my in range(y, h) {
        for mx in range(x, w) {
            let p = &MARK.rgba()[(my * w + mx) * 4..][..4];
            let a = f64::from(p[3]) / 255.0;
            for (sum, v) in rgb.iter_mut().zip(p) {
                *sum += f64::from(*v) * a;
            }
            alpha += a;
            n += 1.0;
        }
    }
    if n == 0.0 { ([0.0; 3], 0.0) } else { (rgb.map(|v| v / n), alpha / n) }
}

/// Premultiplied BGRA rows, top-down, `side` pixels a side; clear outside the disc.
pub(super) fn paint(side: usize) -> Vec<u8> {
    let d = side as f64;
    let (r, ring) = (d / 2.0, (d / 56.0).max(1.0));
    // Whole pixels to a cell, and the cells on the pixels, or they come out uneven and soft.
    let k = CELL / (d * MARK_SHARE * CELL / f64::from(MARK.width())).round().max(1.0);
    let from = |first: f64| ((d - f64::from(MARK.width()) / k) / 2.0 + first / k).round() - first / k;
    let (left, top) = (from(FIRST.0), from(FIRST.1));
    let mut out = Vec::with_capacity(side * side * 4);
    for y in 0..side {
        for x in 0..side {
            let (px, py) = (x as f64 + 0.5, y as f64 + 0.5);
            let inside = r - (px - r).hypot(py - r); // from the edge inwards
            let disc = (inside + 0.5).clamp(0.0, 1.0);
            let on_ring = (ring - inside + 0.5).clamp(0.0, 1.0) * RING_ALPHA;
            let mut rgb = mix(mix(TOP, BOTTOM, py / d), RING, on_ring);
            let (logo, alpha) = mark_at((x as f64 - left) * k, (y as f64 - top) * k, k);
            for (c, l) in rgb.iter_mut().zip(logo) {
                *c = *c * (1.0 - alpha) + l;
            }
            let byte = |v: f64| (v * disc).round().clamp(0.0, 255.0) as u8;
            out.extend([byte(rgb[2]), byte(rgb[1]), byte(rgb[0]), (disc * 255.0).round() as u8]);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_disc_with_the_mark_in_it_and_nothing_around() {
        let side = 84;
        let px = paint(side);
        assert_eq!(px.len(), side * side * 4);
        let at = |x: usize, y: usize| &px[(y * side + x) * 4..][..4];
        for corner in [(0, 0), (side - 1, 0), (0, side - 1), (side - 1, side - 1)] {
            assert_eq!(at(corner.0, corner.1), [0, 0, 0, 0], "a tap beside the disc reaches the app");
        }
        assert_eq!(at(side / 2, 8)[3], 255, "solid inside");
        assert!(px.as_chunks::<4>().0.iter().all(|p| p[..3].iter().all(|c| *c <= p[3])), "premultiplied");
        let bright = px.as_chunks::<4>().0.iter().filter(|p| p[..3].iter().any(|c| *c > 150)).count();
        assert!(bright > side, "the mark stands out: {bright}");
    }
}

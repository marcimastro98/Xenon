//! Bit on the desktop, its pixels: a frame's cells as the picture its window
//! shows, the same on every OS.

use super::{Frame, Spec};

/// The frame on show as premultiplied BGRA rows, top-down, `cell` pixels to one of
/// Bit's cells, mirrored when Bit faces left. Every cell is opaque: the gaps stay at
/// alpha 0. Half cells of an odd size take turns, so Bit's own cells are all the same.
pub fn paint(frame: &Frame, spec: &Spec, cell: usize, mirror: bool) -> Vec<u8> {
    let per = spec.per.max(1);
    let (w, h, pal) = (spec.w * per, spec.h * per, &spec.pal);
    let (pw, ph) = (spec.w * cell, spec.h * cell);
    let edge = |i: usize| (i * cell).div_ceil(per);
    let mut px = vec![0u8; pw * ph * 4];
    for cy in 0..h {
        for cx in 0..w {
            let k = frame.cells.get(cy * w + cx).copied().unwrap_or(0);
            let Some([r, g, b]) = k.checked_sub(1).and_then(|i| pal.get(usize::from(i))).copied() else { continue };
            let col = if mirror { w - 1 - cx } else { cx };
            for y in edge(cy)..edge(cy + 1) {
                for x in edge(col)..edge(col + 1) {
                    let i = (y * pw + x) * 4;
                    px[i..i + 4].copy_from_slice(&[b, g, r, 255]);
                }
            }
        }
    }
    px
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paint_fills_cells_and_mirrors() {
        let f = Frame { ms: 100, cells: vec![1, 0] };
        let s = Spec { pal: vec![[10, 20, 30]], w: 2, h: 1, per: 1, ..Spec::default() };
        let px = paint(&f, &s, 2, false);
        assert_eq!(px.len(), 4 * 2 * 4);
        assert_eq!(&px[0..4], &[30, 20, 10, 255], "BGRA, opaque");
        assert_eq!(&px[8..12], &[0, 0, 0, 0], "an empty cell lets clicks through");
        let m = paint(&f, &s, 2, true);
        assert_eq!(&m[0..4], &[0, 0, 0, 0]);
        assert_eq!(&m[8..12], &[30, 20, 10, 255], "facing left");
    }

    #[test]
    fn half_cells_keep_bits_size_and_its_own_cells_even() {
        let s = super::super::parse(r#"{"on":true,"per":2,"body":1,"pal":["ff0000","00ff00"],"loop":[{"ms":200,"rows":["AABA","AAAB"]}]}"#).expect("valid");
        assert_eq!((s.w, s.h, s.per, s.body), (2, 1, 2, 1), "the window is as big as with whole cells");
        // At 3 px a cell a half is 2 px and then 1: Bit's first cell is 3 red px, the second 2 green and 1 red.
        let px = paint(&s.looped[0], &s, 3, false);
        assert_eq!(px.len(), 6 * 3 * 4);
        let row = |y: usize| (0..6).map(|x| px[(y * 6 + x) * 4 + 1]).collect::<Vec<_>>();
        assert_eq!(row(0), vec![0, 0, 0, 255, 255, 0]);
        assert_eq!(row(1), row(0), "the first half row is 2 px tall");
        assert_eq!(row(2), vec![0, 0, 0, 0, 0, 255]);
    }
}

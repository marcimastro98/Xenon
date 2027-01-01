// The Fourier transform behind the spectrum: radix-2, in place, no library for forty lines.

use std::f32::consts::PI;

/// The power at each step of frequency of `samples`, through a Hann window.
/// A full-scale tone adds up to 1 over the steps it spreads on. `size` is a
/// power of two; fewer samples than that count as silence before them.
pub fn power(samples: &[f32], size: usize) -> Vec<f32> {
    let pad = size - samples.len().min(size);
    let mut re = vec![0.0f32; size];
    let mut im = vec![0.0f32; size];
    for (i, s) in samples.iter().take(size).enumerate() {
        let at = (pad + i) as f32 / size as f32;
        re[pad + i] = s * (0.5 - 0.5 * (2.0 * PI * at).cos());
    }
    transform(&mut re, &mut im);
    // A tone puts a quarter of its power on this half of the spectrum, and the
    // window lets 3/8 of it through.
    let scale = 4.0 * (8.0 / 3.0) / (size as f32 * size as f32);
    (0..size / 2)
        .map(|k| (re[k] * re[k] + im[k] * im[k]) * scale)
        .collect()
}

fn transform(re: &mut [f32], im: &mut [f32]) {
    let n = re.len();
    let bits = n.trailing_zeros();
    for i in 0..n {
        let j = i.reverse_bits() >> (usize::BITS - bits);
        if j > i {
            re.swap(i, j);
            im.swap(i, j);
        }
    }
    let mut half = 1;
    while half < n {
        for k in 0..half {
            let (s, c) = (-PI * k as f32 / half as f32).sin_cos();
            for a in (k..n).step_by(half * 2) {
                let b = a + half;
                let (r, i) = (re[b] * c - im[b] * s, re[b] * s + im[b] * c);
                re[b] = re[a] - r;
                im[b] = im[a] - i;
                re[a] += r;
                im[a] += i;
            }
        }
        half *= 2;
    }
}

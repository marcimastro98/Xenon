use super::*;

fn tone(hz: f32, loud: f32, n: usize) -> Vec<f32> {
    (0..n)
        .map(|i| loud * (2.0 * std::f32::consts::PI * hz * i as f32 / RATE as f32).sin())
        .collect()
}

fn loudest(r: &Reading) -> usize {
    (0..BANDS).max_by(|&a, &b| r.bands[a].total_cmp(&r.bands[b])).unwrap()
}

#[test]
fn a_tone_lights_its_own_slice() {
    for hz in [60.0, 110.0, 440.0, 1000.0, 5000.0, 12_000.0] {
        let r = Analyser::new().read(&[tone(hz, 1.0, WINDOW)]);
        let i = loudest(&r);
        // The lowest slices are narrower than the transform's step: one off is right.
        assert!(edge(i.saturating_sub(1)) <= hz && hz <= edge((i + 2).min(BANDS)), "{hz} Hz lit slice {i}");
    }
}

#[test]
fn full_scale_is_one_and_every_ten_db_is_the_same_step() {
    let level = |loud: f32| Analyser::new().read(&[tone(1000.0, loud, WINDOW)]).level;
    assert!((level(1.0) - 1.0).abs() < 0.01);
    assert!((level(0.1) - 2.0 / 3.0).abs() < 0.01);
    assert!((level(0.01) - 1.0 / 3.0).abs() < 0.01);
    assert_eq!(level(0.0001), 0.0);
}

#[test]
fn bass_mid_and_treble_are_told_apart() {
    let of = |hz| Analyser::new().read(&[tone(hz, 1.0, WINDOW)]);
    let (low, mid, high) = (of(80.0), of(1000.0), of(8000.0));
    assert!(low.bass > low.mid && low.bass > low.treble);
    assert!(mid.mid > mid.bass && mid.mid > mid.treble);
    assert!(high.treble > high.bass && high.treble > high.mid);
}

#[test]
fn silence_empties_the_bars_bit_by_bit() {
    let mut a = Analyser::new();
    let first = a.read(&[tone(440.0, 1.0, WINDOW)]).level;
    let next = a.read(&[vec![0.0; WINDOW]]).level;
    assert!(next < first && next > first - FALL - 0.001);
    let last = (0..20).map(|_| a.read(&[vec![0.0; WINDOW]])).last().unwrap();
    assert!(last.silent());
    assert!(Analyser::new().read(&[]).silent());
    assert!(Analyser::new().read(&[vec![0.1; 10]]).bands.iter().all(|b| b.is_finite()));
}

#[test]
fn two_sources_add_up() {
    let one = tone(440.0, 0.3, WINDOW);
    let alone = Analyser::new().read(std::slice::from_ref(&one)).level;
    let both = Analyser::new().read(&[one.clone(), one]).level;
    assert!((both - alone - 3.01 / 60.0).abs() < 0.01);
}

/// A kick drum `bpm` times a minute over a steady chord, read as the engine reads it.
fn beats_heard(bpm: f32, seconds: f32, kick: f32) -> u32 {
    let n = (RATE as f32 * seconds) as usize;
    let gap = RATE as f32 * 60.0 / bpm;
    let song: Vec<f32> = (0..n)
        .map(|i| {
            let since = (i as f32 % gap) / RATE as f32;
            let t = i as f32 / RATE as f32;
            let drum = kick * (-since * 18.0).exp() * (2.0 * std::f32::consts::PI * 60.0 * since).sin();
            drum + 0.05 * (2.0 * std::f32::consts::PI * 330.0 * t).sin() + 0.02 * (2.0 * std::f32::consts::PI * 90.0 * t).sin()
        })
        .collect();
    let mut a = Analyser::new();
    let hop = (RATE as u64 * TICK_MS / 1000) as usize;
    let mut beats = 0;
    for end in (WINDOW..n).step_by(hop) {
        beats = a.read(&[song[end - WINDOW..end].to_vec()]).beats;
    }
    beats
}

#[test]
fn a_kick_drum_is_counted() {
    for bpm in [90.0, 120.0, 150.0] {
        let heard = beats_heard(bpm, 10.0, 0.8) as f32;
        let played = bpm / 6.0;
        assert!((heard - played).abs() <= 1.0, "{bpm} a minute: heard {heard} of {played}");
    }
}

#[test]
fn a_steady_sound_has_no_beat() {
    assert!(beats_heard(120.0, 10.0, 0.0) <= 1);
}

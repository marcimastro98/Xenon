//! What a listener hears, as numbers: how strong each slice of the sound is,
//! from low to high, and when a beat falls. Pure, so it is tested on every OS.
//! Only these numbers ever leave the engine, never the sound itself.

use crate::audio::RATE;

mod fft;
#[cfg(test)]
mod unit_tests;

/// How many slices the sound is cut into, each the same musical width.
pub const BANDS: usize = 32;
/// How often the numbers are made, in milliseconds (about 30 a second).
pub const TICK_MS: u64 = 33;
/// The samples (one channel) a reading looks at: about 85 ms.
pub const WINDOW: usize = 4096;
/// A beat is a jump in the lows, so it is looked for in a much shorter piece.
const BEAT_WINDOW: usize = 1024;

const LOWEST_HZ: f32 = 40.0;
const HIGHEST_HZ: f32 = 16_000.0;
const BASS_TOP_HZ: f32 = 250.0;
const MID_TOP_HZ: f32 = 4_000.0;
const BEAT_TOP_HZ: f32 = 150.0;
/// This far under full scale is an empty bar.
const FLOOR_DB: f32 = -60.0;
/// A bar rises at once and falls by at most this much a tick.
const FALL: f32 = 0.06;
/// Ticks of bass the beat is measured against: about 1.4 s.
const HISTORY: usize = 42;
/// No two beats closer than this: 250 a minute.
const BEAT_GAP: u32 = 7;
/// A beat is at least this much louder than just before, in dB.
const BEAT_RISE_DB: f32 = 4.0;
/// Lows quieter than this are never a beat.
const BEAT_FLOOR_DB: f32 = -50.0;

/// One reading. Every number but `beats` is 0..1.
#[derive(Debug, Clone, PartialEq)]
pub struct Reading {
    pub bands: [f32; BANDS],
    pub bass: f32,
    pub mid: f32,
    pub treble: f32,
    pub level: f32,
    /// Beats heard so far: it goes up by one on each.
    pub beats: u32,
}

impl Reading {
    pub fn silent(&self) -> bool {
        self.level <= 0.0 && self.bands.iter().all(|&b| b <= 0.0)
    }
}

pub struct Analyser {
    shown: [f32; BANDS],
    level: f32,
    lows: Vec<f32>,
    since_beat: u32,
    beats: u32,
}

/// Power as a height: 0 at the floor, 1 for a full-scale tone.
fn height(power: f32) -> f32 {
    ((db(power) - FLOOR_DB) / -FLOOR_DB).clamp(0.0, 1.0)
}

fn db(power: f32) -> f32 {
    10.0 * power.max(1e-12).log10()
}

/// The power between two frequencies. A slice narrower than the step between
/// two readings of the transform takes its share of the one it falls in.
fn between(power: &[f32], window: usize, low: f32, high: f32) -> f32 {
    let step = RATE as f32 / window as f32;
    let (from, to) = (low / step + 0.5, high / step + 0.5);
    let mut sum = 0.0;
    let mut at = from;
    while at < to {
        let bin = at.floor();
        let end = (bin + 1.0).min(to);
        sum += power.get(bin as usize).copied().unwrap_or(0.0) * (end - at);
        at = end;
    }
    sum
}

/// The edges of slice `i`, in Hz.
fn edge(i: usize) -> f32 {
    LOWEST_HZ * (HIGHEST_HZ / LOWEST_HZ).powf(i as f32 / BANDS as f32)
}

/// Adds up what several sources play at the same moment.
fn powers(sources: &[Vec<f32>], window: usize) -> Vec<f32> {
    let mut total = vec![0.0; window / 2];
    for s in sources {
        let tail = &s[s.len().saturating_sub(window)..];
        for (t, p) in total.iter_mut().zip(fft::power(tail, window)) {
            *t += p;
        }
    }
    total
}

impl Analyser {
    pub fn new() -> Analyser {
        Analyser {
            shown: [0.0; BANDS],
            level: 0.0,
            lows: Vec::with_capacity(HISTORY + 1),
            since_beat: BEAT_GAP,
            beats: 0,
        }
    }

    /// Beats heard so far.
    pub fn beats(&self) -> u32 {
        self.beats
    }

    /// The next reading, from the latest samples of each source (-1..1, one channel).
    pub fn read(&mut self, sources: &[Vec<f32>]) -> Reading {
        let power = powers(sources, WINDOW);
        for (i, shown) in self.shown.iter_mut().enumerate() {
            let now = height(between(&power, WINDOW, edge(i), edge(i + 1)));
            *shown = now.max(*shown - FALL).max(0.0);
        }
        let all = height(between(&power, WINDOW, LOWEST_HZ, HIGHEST_HZ));
        self.level = all.max(self.level - FALL).max(0.0);
        self.hear_beat(db(between(&powers(sources, BEAT_WINDOW), BEAT_WINDOW, LOWEST_HZ, BEAT_TOP_HZ)));
        let mean = |low: f32, high: f32| {
            let (sum, n) = (0..BANDS)
                .filter(|&i| edge(i) >= low - 1.0 && edge(i) < high)
                .fold((0.0, 0), |(s, n), i| (s + self.shown[i], n + 1));
            sum / n.max(1) as f32
        };
        Reading {
            bands: self.shown,
            bass: mean(LOWEST_HZ, BASS_TOP_HZ),
            mid: mean(BASS_TOP_HZ, MID_TOP_HZ),
            treble: mean(MID_TOP_HZ, HIGHEST_HZ),
            level: self.level,
            beats: self.beats,
        }
    }

    /// A beat: the lows jump over how they just were and stand out from the last moments.
    fn hear_beat(&mut self, lows: f32) {
        self.since_beat = self.since_beat.saturating_add(1);
        let before = self.lows.iter().rev().take(3).copied().fold(f32::INFINITY, f32::min);
        let usual = self.lows.iter().sum::<f32>() / self.lows.len().max(1) as f32;
        let jumped = before.is_finite() && lows - before >= BEAT_RISE_DB && lows > usual + BEAT_RISE_DB / 2.0;
        if jumped && lows > BEAT_FLOOR_DB && self.since_beat >= BEAT_GAP {
            self.beats = self.beats.wrapping_add(1);
            self.since_beat = 0;
        }
        self.lows.push(lows.max(FLOOR_DB));
        if self.lows.len() > HISTORY {
            self.lows.remove(0);
        }
    }
}

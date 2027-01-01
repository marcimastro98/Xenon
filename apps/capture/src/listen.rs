//! `xenon-capture listen`: the spectrum of what the PC plays, or of one app,
//! for the widgets that ask (server/audio/spectrum.js). A process of its own,
//! so it can never hold up a recording. It hears what comes out of the
//! speakers, never the microphone, and writes only the numbers of spectrum.rs.
//!
//!   in : {"sources":["","spotify"]}   what to listen to; "" is the whole PC
//!   out: {"source":"spotify","bands":[0..1000 x32],"bass":..,"mid":..,"treble":..,"level":..,"beats":n}
//!        {"source":"spotify","state":"playing"|"no_app"|"no_permission"|"unsupported"|"failed","beats":n}
//!
//! Numbers are thousandths. A silent source sends one empty reading and then
//! nothing. The process ends when stdin closes: the server went away.

use std::collections::BTreeMap;
use std::io::{BufRead, Write};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use crate::audio::CHANNELS;
use crate::spectrum::{Analyser, Reading, TICK_MS, WINDOW};

#[cfg(target_os = "linux")]
use crate::linux::listen as os;
#[cfg(target_os = "macos")]
use crate::mac::listen as os;
#[cfg(windows)]
use crate::win::listen as os;

/// How often the apps and the default output are looked at again: an app
/// opened later, headphones plugged in.
const LOOK_EVERY: Duration = Duration::from_secs(2);
/// After a refusal or a failure, which the next seconds will not change.
const LOOK_AGAIN: Duration = Duration::from_secs(20);
const MAX_SOURCES: usize = 4;
/// Several copies of one app can play at once; of more than this, the system's
/// listener names first the ones that play.
pub const MAX_TAPS: usize = 4;
const MAX_NAME: usize = 64;

/// The latest sound of one tap, one channel, newest last.
#[derive(Clone, Default)]
pub struct Ring(Arc<Mutex<(Vec<f32>, Option<Instant>)>>);

impl Ring {
    /// Interleaved stereo as the device gave it.
    pub fn push(&self, stereo: &[i16]) {
        let Ok(mut r) = self.0.lock() else { return };
        r.0.extend(stereo.chunks_exact(CHANNELS).map(|f| {
            f.iter().map(|&s| s as f32).sum::<f32>() / (CHANNELS as f32 * 32_768.0)
        }));
        let extra = r.0.len().saturating_sub(WINDOW);
        r.0.drain(..extra);
        r.1 = Some(Instant::now());
    }

    /// The last window of sound; none when nothing came for a while, as a
    /// device that plays nothing hands in nothing.
    fn latest(&self) -> Option<Vec<f32>> {
        let r = self.0.lock().ok()?;
        let fresh = r.1.is_some_and(|t| t.elapsed() < Duration::from_millis(TICK_MS * 4));
        fresh.then(|| r.0.clone())
    }
}

/// Why there is nothing to hear.
#[derive(Debug, Clone, Copy, PartialEq)]
#[allow(dead_code)]
pub enum Deaf {
    NoApp,
    NoPermission,
    Unsupported,
    Failed,
}

impl Deaf {
    fn name(self) -> &'static str {
        match self {
            Deaf::NoApp => "no_app",
            Deaf::NoPermission => "no_permission",
            Deaf::Unsupported => "unsupported",
            Deaf::Failed => "failed",
        }
    }
}

/// An open tap; dropping it closes it.
pub trait Tap: Send {
    /// False once the device or the app behind it is gone.
    fn alive(&self) -> bool;
}

/// What one source plays through now: the taps by the system's name for each.
struct Source {
    taps: BTreeMap<String, (Ring, Box<dyn Tap>)>,
    analyser: Analyser,
    state: &'static str,
    quiet: bool,
    /// Not looked at before this moment.
    wait: Option<Instant>,
}

/// The names in a request: known shape, no repeats, a handful at most.
fn wanted(line: &str) -> Option<Vec<String>> {
    let v: Value = serde_json::from_str(line.trim()).ok()?;
    let mut out: Vec<String> = Vec::new();
    for s in v.get("sources")?.as_array()? {
        let name = s.as_str()?.trim().to_lowercase();
        if name.chars().count() <= MAX_NAME && !name.chars().any(char::is_control) && !out.contains(&name) {
            out.push(name);
        }
    }
    out.truncate(MAX_SOURCES);
    Some(out)
}

/// Whether the program `exe` (a file name or an app's name) is the app asked for.
pub fn same_app(exe: &str, app: &str) -> bool {
    let bare = |s: &str| {
        let s = s.trim().to_lowercase();
        s.strip_suffix(".exe").map(str::to_owned).unwrap_or(s)
    };
    !app.is_empty() && bare(exe) == bare(app)
}

impl Source {
    fn new() -> Source {
        Source { taps: BTreeMap::new(), analyser: Analyser::new(), state: "", quiet: true, wait: None }
    }

    /// Opens what is new, drops what is gone; the state when it changed.
    fn look(&mut self, ears: &mut os::Ears, app: &str) -> Option<&'static str> {
        if self.wait.is_some_and(|until| Instant::now() < until) {
            return None;
        }
        self.taps.retain(|_, (_, tap)| tap.alive());
        let found = ears.find(app).and_then(|keys| {
            if keys.is_empty() { Err(Deaf::NoApp) } else { Ok(keys) }
        });
        let state = match found {
            Err(why) => {
                self.taps.clear();
                why.name()
            }
            Ok(mut keys) => {
                keys.truncate(MAX_TAPS);
                self.taps.retain(|k, _| keys.contains(k));
                let mut failed = None;
                for key in keys {
                    if self.taps.contains_key(&key) {
                        continue;
                    }
                    let ring = Ring::default();
                    match ears.open(app, &key, ring.clone()) {
                        Ok(tap) => {
                            self.taps.insert(key, (ring, tap));
                        }
                        Err(why) => failed = Some(why),
                    }
                }
                match failed {
                    Some(why) if self.taps.is_empty() => why.name(),
                    _ => "playing",
                }
            }
        };
        let stuck = self.taps.is_empty() && state != Deaf::NoApp.name();
        self.wait = stuck.then(|| Instant::now() + LOOK_AGAIN);
        let changed = state != self.state;
        self.state = state;
        changed.then_some(state)
    }

    /// The next reading to send; none while it stays silent.
    fn read(&mut self) -> Option<Reading> {
        // The state already said there is nothing to hear: the bars fall unsent,
        // or the next reading would say "playing" again.
        if self.taps.is_empty() {
            self.quiet = self.quiet || self.analyser.read(&[]).silent();
            return None;
        }
        let heard: Vec<Vec<f32>> = self.taps.values().filter_map(|(ring, _)| ring.latest()).collect();
        if heard.is_empty() && self.quiet {
            return None;
        }
        let reading = self.analyser.read(&heard);
        let was_quiet = std::mem::replace(&mut self.quiet, reading.silent());
        (!(was_quiet && self.quiet)).then_some(reading)
    }
}

fn line_of(source: &str, r: &Reading) -> Value {
    let k = |v: f32| (v * 1000.0).round() as u32;
    json!({
        "source": source, "bands": r.bands.iter().map(|&b| k(b)).collect::<Vec<_>>(),
        "bass": k(r.bass), "mid": k(r.mid), "treble": k(r.treble), "level": k(r.level), "beats": r.beats,
    })
}

fn say(v: &Value) -> bool {
    let mut out = std::io::stdout().lock();
    writeln!(out, "{v}").and_then(|_| out.flush()).is_ok()
}

fn requests() -> Receiver<Vec<String>> {
    let (tx, rx): (Sender<Vec<String>>, _) = mpsc::channel();
    std::thread::spawn(move || {
        for line in std::io::stdin().lock().lines() {
            let Ok(l) = line else { break };
            if let Some(w) = wanted(&l) {
                if tx.send(w).is_err() {
                    break;
                }
            }
        }
    });
    rx
}

pub(crate) fn listen() {
    let asked = requests();
    let mut ears = os::Ears::new();
    let mut sources: BTreeMap<String, Source> = BTreeMap::new();
    let mut looked: Option<Instant> = None;
    let tick = Duration::from_millis(TICK_MS);
    let mut next = Instant::now() + tick;
    loop {
        // Nothing to listen to: wait for a request instead of counting time.
        let wait = if sources.is_empty() { LOOK_EVERY } else { next.saturating_duration_since(Instant::now()) };
        match asked.recv_timeout(wait) {
            Ok(names) => {
                sources.retain(|k, _| names.contains(k));
                for n in names {
                    sources.entry(n).or_insert_with(Source::new);
                }
                looked = None;
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
        if looked.is_none_or(|t| t.elapsed() >= LOOK_EVERY) {
            looked = Some(Instant::now());
            for (name, source) in &mut sources {
                if let Some(state) = source.look(&mut ears, name) {
                    if !say(&json!({ "source": name, "state": state, "beats": source.analyser.beats() })) {
                        return;
                    }
                }
            }
        }
        if Instant::now() < next {
            continue;
        }
        // From now, not from `next`: after a slow look there is nothing to catch up on.
        next = Instant::now() + tick;
        for (name, source) in &mut sources {
            if let Some(r) = source.read() {
                if !say(&line_of(name, &r)) {
                    return;
                }
            }
        }
    }
}

#[cfg(test)]
mod unit_tests;

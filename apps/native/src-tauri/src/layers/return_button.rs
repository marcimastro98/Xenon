//! The round Xenon button over an app that covers the dashboard (Settings,
//! General; off by default). On a touchscreen with no keyboard an app opened
//! over Xenon leaves no way back: the button comes up on top of it, and a tap
//! brings the dashboard forward. It looks like the one Xenon shrinks to when it
//! shows the desktop (monitor/home.rs), but the dashboard stays whole under the
//! app, so closing the app is a way back too. That other one is drawn here as well
//! (`at_home`): the same window over the shrunken dashboard, whatever the switch says.
//!
//! Only for a dashboard that fills its screen (`monitor::owns_its_screen`), and
//! only for windows on that screen; a windowed Xenon is on the taskbar like any
//! app. Drawn by a plain native window like Bit on the desktop: no webview, and
//! a tap never takes the keyboard from the app in front.
//!
//! Polled twice a second while it is on: Windows, macOS and X11 each list the
//! windows front to back, and no system tells one app that another covers it.
//! Wayland gives no app the other windows' places, so there it is not offered
//! (`supports::draws_anchor`). The rules are here and in `pixels`; each system
//! only says what it sees (`look`), shows the picture and hides it.

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use tauri::{AppHandle, Manager};

mod pixels;
#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod win32;

#[cfg(target_os = "linux")]
use linux as backend;
#[cfg(target_os = "macos")]
use macos as backend;
#[cfg(windows)]
use win32 as backend;

const EVERY: Duration = Duration::from_millis(500);
/// Looks in a row that must find the dashboard covered: a window dragged across
/// the screen, or one opening and closing, brings nothing up.
const LOOKS: u32 = 2;
/// How much of the dashboard the other windows must cover. Under it enough of the
/// dashboard is in sight to be tapped, which already brings it forward.
const MOSTLY: f64 = 0.6;
/// The dashboard is asked about on a grid of this many points a side.
const GRID: usize = 24;
/// The same button as the one Xenon shrinks to, at this screen's scale.
const DIAMETER: f64 = 84.0;
const TOP_GAP: f64 = 8.0;

/// Left, top, right, bottom, in the units the system counts its windows in.
type Frame = [f64; 4];

/// Another app's window over the dashboard.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Over {
    frame: Frame,
    /// Full screen, with no title bar: a game or a film.
    full_screen: bool,
}

/// What the system sees: the dashboard and the windows in front of it.
#[derive(Debug, PartialEq)]
struct Seen {
    dashboard: Frame,
    scale: f64,
    over: Vec<Over>,
}

/// The picture and where it goes, in the same units as `Seen`.
struct Button {
    frame: Frame,
    /// The picture's side in pixels.
    side: usize,
    pixels: Vec<u8>,
}

fn holds(f: &Frame, x: f64, y: f64) -> bool {
    x >= f[0] && x < f[2] && y >= f[1] && y < f[3]
}

fn meets(a: &Frame, b: &Frame) -> bool {
    a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
}

/// The part of `dashboard` under the other windows together, 0 to 1.
fn covered(dashboard: &Frame, over: &[Over]) -> f64 {
    let step = |from: f64, to: f64, i: usize| from + (to - from) * (i as f64 + 0.5) / GRID as f64;
    let under = (0..GRID * GRID)
        .filter(|i| {
            let (x, y) = (step(dashboard[0], dashboard[2], i % GRID), step(dashboard[1], dashboard[3], i / GRID));
            over.iter().any(|o| holds(&o.frame, x, y))
        })
        .count();
    under as f64 / (GRID * GRID) as f64
}

/// The dashboard is out of reach under other windows, and nothing over it is a
/// game or a film in full screen, which a button would only spoil.
fn wanted(seen: &Seen) -> bool {
    let over: Vec<Over> = seen.over.iter().filter(|o| meets(&o.frame, &seen.dashboard)).copied().collect();
    !over.iter().any(|o| o.full_screen) && covered(&seen.dashboard, &over) >= MOSTLY
}

/// Top centre of the dashboard or of its screen, never more than a third of its height.
fn frame_on([l, t, r, b]: Frame, scale: f64) -> Frame {
    let side = (DIAMETER * scale).min((b - t) / 3.0).round();
    let left = (l + (r - l - side) / 2.0).round();
    let top = (t + TOP_GAP * scale).round();
    [left, top, left + side, top + side]
}

fn button(frame: Frame, scale: f64) -> Button {
    let side = backend::pixels_of(frame[2] - frame[0], scale);
    Button { frame, side, pixels: pixels::paint(side) }
}

/// Linux without transparency (no compositor) would draw the disc in a black square.
fn drawn_here() -> bool {
    #[cfg(target_os = "linux")]
    if !super::linux::usable() {
        return false;
    }
    super::draws_anchor()
}

/// Where the button of the shrunken dashboard is, while it is on show.
static HOME: Mutex<Option<Frame>> = Mutex::new(None);

fn home() -> std::sync::MutexGuard<'static, Option<Frame>> {
    HOME.lock().unwrap_or_else(|e| e.into_inner())
}

/// The button's place on a screen Xenon shows the desktop on; None where it cannot be drawn.
pub fn home_frame(screen: Frame, scale: f64) -> Option<Frame> {
    drawn_here().then(|| frame_on(screen, scale))
}

pub fn is_home_at(frame: Frame) -> bool {
    *home() == Some(frame)
}

/// The dashboard shrank to a button: draw it there, on top.
pub fn at_home(app: &AppHandle, frame: Frame, scale: f64) {
    let _ = super::APP.set(app.clone());
    let picture = (home().replace(frame) != Some(frame)).then(|| button(frame, scale));
    let _ = app.run_on_main_thread(move || {
        // Back already while this was on its way.
        if is_home_at(frame) {
            backend::show(picture);
        }
    });
}

/// The dashboard is whole again, or hidden.
pub fn left_home(app: &AppHandle) {
    if home().take().is_some() {
        let _ = app.run_on_main_thread(|| {
            if home().is_none() {
                backend::hide();
            }
        });
    }
}

/// Not while the button is the shrunken dashboard's: that one is not the switch's to take away.
fn hide(app: &AppHandle) {
    let _ = app.run_on_main_thread(|| {
        if home().is_none() {
            backend::hide();
        }
    });
}

static ON: AtomicBool = AtomicBool::new(false);
/// Bumped at each switch, so the loop of an earlier "on" ends by itself.
static TURN: AtomicU64 = AtomicU64::new(0);

/// `xenon-home:cover-on` and `cover-off`, from the switch in Settings.
pub fn set_on(app: &AppHandle, on: bool) {
    if !super::draws_anchor() || ON.swap(on, Ordering::SeqCst) == on {
        return;
    }
    let _ = super::APP.set(app.clone());
    let turn = TURN.fetch_add(1, Ordering::SeqCst) + 1;
    if on {
        let app = app.clone();
        crate::crash_log::spawn_supervised("xenon-return-button", move || watch(&app, turn));
    } else {
        hide(app);
    }
}

fn watch(app: &AppHandle, turn: u64) {
    let mut looks = 0;
    let mut shown: Option<Frame> = None;
    while TURN.load(Ordering::SeqCst) == turn {
        std::thread::sleep(EVERY);
        let Some(window) = app.get_webview_window("main") else { return };
        // Whose screen it is comes last: it reads the screens, and matters only once something covers it.
        let seen = backend::look(&window).filter(|s| wanted(s) && crate::monitor::owns_its_screen(&window));
        let Some(seen) = seen else {
            looks = 0;
            if shown.take().is_some() {
                hide(app);
            }
            continue;
        };
        looks += 1;
        let frame = frame_on(seen.dashboard, seen.scale);
        if looks < LOOKS {
            continue;
        }
        // Again at every look: a tap hides it, and another app may have put itself on top.
        let picture = (shown != Some(frame)).then(|| button(frame, seen.scale));
        shown = Some(frame);
        let _ = app.run_on_main_thread(move || {
            // Switched off, or gone to the desktop, while this was on its way.
            if TURN.load(Ordering::SeqCst) == turn && home().is_none() {
                backend::show(picture);
            }
        });
    }
}

/// The tap: the dashboard in front, the button gone.
fn tapped() {
    backend::hide();
    let Some(app) = super::APP.get() else { return };
    match app.get_webview_window("main") {
        Some(window) if crate::monitor::in_home_mode() => crate::monitor::exit_home(&window),
        _ => crate::monitor::come_back(app),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const EDGE: Frame = [0.0, 1440.0, 2560.0, 2160.0];

    fn seen(over: &[(Frame, bool)]) -> Seen {
        let over = over.iter().map(|&(frame, full_screen)| Over { frame, full_screen }).collect();
        Seen { dashboard: EDGE, scale: 1.0, over }
    }

    #[test]
    fn an_app_over_most_of_the_dashboard_brings_the_button_up() {
        assert!(wanted(&seen(&[(EDGE, false)])), "maximized");
        assert!(wanted(&seen(&[([200.0, 1440.0, 2360.0, 2160.0], false)])));
        assert!(!wanted(&seen(&[])), "nothing over it");
        assert!(!wanted(&seen(&[([0.0, 1440.0, 1000.0, 2160.0], false)])), "enough dashboard in sight to tap");
    }

    #[test]
    fn two_windows_side_by_side_cover_it_together() {
        let half = |l: f64| ([l, 1440.0, l + 1280.0, 2160.0], false);
        assert!(!wanted(&seen(&[half(0.0)])));
        assert!(!wanted(&seen(&[half(0.0), half(0.0)])), "one on the other is still half");
        assert!(wanted(&seen(&[half(0.0), half(1280.0)])));
    }

    #[test]
    fn windows_on_another_screen_do_not_count() {
        let main = [0.0, 0.0, 2560.0, 1440.0];
        assert!(!wanted(&seen(&[(main, false)])));
        assert!(!wanted(&seen(&[(main, true)])));
        assert!(wanted(&seen(&[(main, true), (EDGE, false)])), "a game on the main screen, an app on this one");
    }

    #[test]
    fn a_game_or_a_film_in_full_screen_is_left_alone() {
        assert!(!wanted(&seen(&[(EDGE, true)])));
    }

    #[test]
    fn it_sits_at_the_top_centre_and_fits_a_low_screen() {
        assert_eq!(frame_on(EDGE, 1.0), [1238.0, 1448.0, 1322.0, 1532.0]);
        assert_eq!(frame_on(EDGE, 1.5), [1217.0, 1452.0, 1343.0, 1578.0]);
        assert_eq!(frame_on([0.0, 0.0, 800.0, 150.0], 1.0), [375.0, 8.0, 425.0, 58.0]);
    }
}

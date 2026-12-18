//! Bit's pocket in a little window of its own, just over the desktop Bit the
//! person tapped (layers/bit_desk.rs): frameless, on top, out of the taskbar,
//! the size of the card. With Bit in a Mac's notch it is the black island grown
//! down: see-through, flat against the screen's top over the menu bar, centred
//! on the notch, under Bit's own window, which stays in its top band. Before it the pocket opened alone in the Xenon menu's
//! big window: a small card in the middle of a grey screen.
//!
//! Like Spotlight (spotlight_window.rs) it is opaque off macOS (a transparent
//! WebView2 renders blank across GPUs), built hidden and shown at once, and goes when
//! the focus leaves it. Its page is the pocket alone
//! (`/?panel=sheet&open=pocket&alone=pocket`, js/ai/sheet-page.js), which
//! sends `xenon-app:bit-pocket-fit?h=` with the card's height and
//! `xenon-app:bit-pocket-close` when the pocket closed. Hidden for a while the
//! window is closed: an occasional tap must not keep a webview alive.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

const LABEL: &str = "bit-pocket";
/// The card's width, logical (components/BitPocket/BitPocket.css).
const W: f64 = 360.0;
/// Its height until the page tells the real one.
const H_FIRST: f64 = 250.0;
const H_MIN: f64 = 80.0;
const H_MAX: f64 = 560.0;
/// Between the tap and the window, logical: Bit's head and its sign stay in sight.
const GAP: f64 = 52.0;
/// Between Bit's own window and the pocket, logical: that window already holds the room over its head.
const BIT_GAP: f64 = 8.0;
/// Kept free at the work area's edges, logical.
const MARGIN: f64 = 8.0;
/// After a show, a focus loss is the webview starting up, not the person leaving.
const SETTLE: Duration = Duration::from_millis(1500);
/// Hidden this long, the window is closed.
const CLOSE_AFTER: Duration = Duration::from_secs(90);
/// Going back into the island (components/BitPocket `bitp-shrink`, 200 ms), and a frame to spare.
const LEAVE: Duration = Duration::from_millis(240);

/// Where it opens, in physical pixels: over `y` or under `bottom`, centred on
/// `x`, `gap` (logical) away; and the work area of that screen with its scale.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Anchor {
    x: i32,
    y: i32,
    bottom: i32,
    gap: f64,
    work: [i32; 4],
    scale: f64,
    /// The island around a Mac's notch Bit stands in (l, t, r, b): the pocket grows out of it.
    island: Option<[i32; 4]>,
}

impl Anchor {
    /// A point the person pressed: the pocket keeps clear of Bit's head over it.
    fn tap(x: i32, y: i32, work: [i32; 4], scale: f64) -> Self {
        Anchor { x, y, bottom: y, gap: GAP, work, scale, island: None }
    }
}

struct Shown {
    anchor: Anchor,
    h: f64,
    at: Instant,
}

static NOW: Mutex<Option<Shown>> = Mutex::new(None);
/// Bumped on every show and hide, so a late close from an older hide does nothing.
static TURN: AtomicU64 = AtomicU64::new(0);

/// The window's rectangle, physical: centred on the tap and above it, or below
/// it with no room above, always whole inside the work area.
fn rect(a: Anchor, h: f64) -> [i32; 4] {
    let px = |v: f64| (v * a.scale).round() as i32;
    let [wx, wy, ww, wh] = a.work;
    let margin = px(MARGIN);
    let w = px(W).min(ww - 2 * margin).max(1);
    let h = px(h.clamp(H_MIN, H_MAX)).min(wh - 2 * margin).max(1);
    let x = (a.x - w / 2).min(wx + ww - margin - w).max(wx + margin);
    if let Some([l, t, r, _]) = a.island {
        // Out of the notch, from the screen's top edge over the menu bar, flush with the island's edge on Bit's
        // side: Bit stands in the pocket's top corner, in line with its content.
        let x = (if a.x >= (l + r) / 2 { r - w } else { l }).min(wx + ww - w).max(wx);
        return [x, t, w, h];
    }
    let above = a.y - px(a.gap) - h;
    let y = if above >= wy + margin { above } else { a.bottom + px(a.gap / 2.0) };
    [x, y.min(wy + wh - margin - h).max(wy + margin), w, h]
}

fn work_of(m: &tauri::Monitor) -> [i32; 4] {
    let area = m.work_area();
    [area.position.x, area.position.y, area.size.width as i32, area.size.height as i32]
}

/// Bit where the shell drew it (bit_desk/state.rs `shown`): over it on a bar,
/// under it in a Mac's notch, where there is no room above.
fn anchor_of_bit(app: &AppHandle) -> Option<Anchor> {
    let [x, y, w, h] = crate::layers::bit_desk::state::shown()?;
    let (cx, feet) = (x + w / 2, y + h - 1);
    let m = crate::monitor::app_monitors(app).into_iter().find(|m| {
        let (p, s) = (m.position(), m.size());
        cx >= p.x && cx < p.x + s.width as i32 && feet >= p.y && feet < p.y + s.height as i32
    })?;
    let island = crate::layers::bit_desk::island::now();
    Some(Anchor { x: cx, y, bottom: y + h, gap: BIT_GAP, work: work_of(&m), scale: m.scale_factor(), island })
}

/// The tap: Bit's own place, else the pointer, which is on Bit. Neither (some
/// Linux sessions): the bottom middle of the main screen, where it lives.
fn anchor_now(app: &AppHandle) -> Option<Anchor> {
    if let Some(a) = anchor_of_bit(app) {
        return Some(a);
    }
    let main = app.get_webview_window("main");
    if let Some((at, m)) = main.as_ref().and_then(crate::monitor::pointer) {
        return Some(Anchor::tap(at.x as i32, at.y as i32, work_of(&m), m.scale_factor()));
    }
    let m = crate::monitor::app_primary(app)?;
    let work = work_of(&m);
    Some(Anchor::tap(work[0] + work[2] / 2, work[1] + work[3], work, m.scale_factor()))
}

/// Puts the window where the shown pocket wants it, at height `h` (logical).
fn put(win: &tauri::WebviewWindow, anchor: Anchor, h: f64) {
    let [x, y, w, h] = rect(anchor, h);
    // Out of a notch AppKit is told directly: Tauri's moves keep a window under the menu bar, and its
    // always-on-top would lower it under the island.
    #[cfg(target_os = "macos")]
    if anchor.island.is_some() {
        mac::place(win, [x, y, w, h], anchor.scale);
        return;
    }
    // Position first: moved to a screen with another scale the system resizes
    // it, and the size set after that is the one that stays.
    let _ = win.set_position(PhysicalPosition::new(x, y));
    let _ = win.set_size(PhysicalSize::new(w as u32, h as u32));
    let _ = win.set_position(PhysicalPosition::new(x, y));
}

/// A tap on the desktop Bit: the pocket opens over it, or closes if it is open.
/// Plain thread: the pointer and the screens are read on the main one.
pub fn open(app: &AppHandle) {
    if let Some(win) = app.get_webview_window(LABEL) {
        if win.is_visible().unwrap_or(false) {
            leave(app);
            return;
        }
    }
    let Some(anchor) = anchor_now(app) else { return };
    let h = NOW.lock().ok().and_then(|n| n.as_ref().map(|s| s.h)).unwrap_or(H_FIRST);
    if let Ok(mut now) = NOW.lock() {
        *now = Some(Shown { anchor, h, at: Instant::now() });
    }
    TURN.fetch_add(1, Ordering::SeqCst);
    let win = match app.get_webview_window(LABEL) {
        Some(win) => {
            // Still loaded from the last time: a fresh pocket, or the page again.
            let again = page::page(&anchor).map(|u| format!(
                "{}if (window.XenonSheet && window.XenonSheet.again) window.XenonSheet.again(); else location.replace('{u}');",
                page::notch_js(&anchor)
            ));
            if let Some(js) = again {
                let _ = win.eval(js);
            }
            win
        }
        None => match build(app, &anchor) {
            Some(win) => win,
            None => return,
        },
    };
    let _ = win.show();
    if anchor.island.is_none() {
        let _ = win.set_always_on_top(true);
    }
    put(&win, anchor, h);
    #[cfg(target_os = "macos")]
    mac::remember_front(app);
    #[cfg(target_os = "macos")]
    mac::watch_presses(app, TURN.load(Ordering::SeqCst));
    let _ = win.set_focus();
    // The tap reached a window that never takes the focus: Windows may refuse it.
    crate::layers::force_focus(app, &win);
}

fn build(app: &AppHandle, anchor: &Anchor) -> Option<tauri::WebviewWindow> {
    let url = page::page(anchor)?;
    let handle = app.clone();
    let nonce = crate::nav_policy::new_nonce();
    let nonce_js = crate::nav_policy::nonce_script(&nonce, crate::monitor::backend_port());
    let builder = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url))
        .title("Bit")
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .inner_size(W, H_FIRST)
        .visible(false)
        .focused(false)
        // Its own signal nonce (nav_policy.rs), and no page but Xenon's.
        .initialization_script(&nonce_js)
        .on_navigation(move |raw| page::navigate(&handle, &nonce, raw));
    // See-through on a Mac, where the card draws its own shape (the island's rounded bottom); elsewhere the
    // card's own surface until the page paints, never the webview's white.
    #[cfg(target_os = "macos")]
    let builder = builder.transparent(true);
    #[cfg(not(target_os = "macos"))]
    let builder = builder.background_color(tauri::window::Color(24, 26, 29, 255));
    // The main webview's own arguments: they share its profile (spotlight_window.rs).
    #[cfg(windows)]
    let builder = builder.additional_browser_args(&crate::browser_args(crate::gpu::applied()));
    match builder.build() {
        Ok(win) => {
            let (handle, own) = (app.clone(), win.clone());
            win.on_window_event(move |event| {
                if let tauri::WindowEvent::Focused(false) = event {
                    if !own.is_visible().unwrap_or(false) {
                        return;
                    }
                    let fresh = NOW.lock().ok().and_then(|n| n.as_ref().map(|s| s.at.elapsed() < SETTLE)).unwrap_or(false);
                    if fresh {
                        crate::layers::force_focus(&handle, &own);
                    } else {
                        leave(&handle);
                    }
                }
            });
            Some(win)
        }
        Err(e) => {
            crate::crash_log::note("bit-pocket", &format!("failed to open: {e}"));
            None
        }
    }
}

/// The card's height from the page: the window takes it, over the same tap.
fn fit(app: &AppHandle, h: f64) {
    let Some(win) = app.get_webview_window(LABEL) else { return };
    let anchor = match NOW.lock() {
        Ok(mut now) => match now.as_mut() {
            Some(s) => {
                s.h = h.clamp(H_MIN, H_MAX);
                s.anchor
            }
            None => return,
        },
        Err(_) => return,
    };
    put(&win, anchor, h);
}

/// Closed from outside its page (a press elsewhere, the focus gone, Bit tapped): out of a notch it goes back
/// into the island first (js/bit-companion/pocket-notch.js), then the window hides.
fn leave(app: &AppHandle) {
    let notch = NOW.lock().ok().and_then(|n| n.as_ref().map(|s| s.anchor.island.is_some())).unwrap_or(false);
    let Some(win) = app.get_webview_window(LABEL).filter(|w| notch && w.is_visible().unwrap_or(false)) else { return hide(app) };
    let _ = win.eval("window.BitPocket && window.BitPocket.isOpen() && window.BitPocket.leave();");
    let (app, turn) = (app.clone(), TURN.load(Ordering::SeqCst));
    std::thread::spawn(move || {
        std::thread::sleep(LEAVE);
        if TURN.load(Ordering::SeqCst) == turn {
            hide(&app);
        }
    });
}

fn hide(app: &AppHandle) {
    let Some(win) = app.get_webview_window(LABEL) else { return };
    let _ = win.hide();
    #[cfg(target_os = "macos")]
    mac::give_back(app);
    // A pocket left open by a click elsewhere closes, so the next tap starts clean.
    let _ = win.eval("window.BitPocket && window.BitPocket.isOpen() && window.BitPocket.close();");
    let turn = TURN.fetch_add(1, Ordering::SeqCst) + 1;
    std::thread::spawn(move || {
        std::thread::sleep(CLOSE_AFTER);
        if TURN.load(Ordering::SeqCst) == turn && !win.is_visible().unwrap_or(true) {
            let _ = win.close();
        }
    });
}

#[cfg(target_os = "macos")]
mod mac;
mod page;

#[cfg(test)]
mod unit_tests;

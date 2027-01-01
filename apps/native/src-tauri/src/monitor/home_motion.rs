// The way to the desktop and back, on Windows: the dashboard page shrinks into a card that follows the
// finger (server/js/native-bridge/home-motion.js) and says at every frame where the card is; the window
// is cut to it, so the desktop shows around it. Elsewhere the page moves inside a window that stays whole.

use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{Manager, WebviewWindow};

/// Bumped by every change to the cut, so a stale safety net leaves it alone.
static CHANGES: AtomicU64 = AtomicU64::new(0);

/// What the page asks for.
#[derive(Debug, PartialEq)]
enum Asked {
    Whole,
    /// Left, top, right, bottom in parts of the window's width and height, then the corners' radius
    /// in parts of its height.
    Card([f64; 5]),
}

/// The page's message, `{"xenonCut":[l,t,r,b,corner]}` or `{"xenonCut":null}`; None for any other.
#[cfg_attr(not(windows), allow(dead_code))]
fn asked(json: &str) -> Option<Asked> {
    let message: serde_json::Value = serde_json::from_str(json).ok()?;
    let cut = message.get("xenonCut")?;
    if cut.is_null() {
        return Some(Asked::Whole);
    }
    let parts: [f64; 5] = serde_json::from_value(cut.clone()).ok()?;
    let [l, t, r, b, _] = parts;
    (parts.iter().all(|v| (0.0..=1.0).contains(v)) && l < r && t < b).then_some(Asked::Card(parts))
}

/// The card in the pixels of a window `width` by `height`, and the width of its round corners.
#[cfg_attr(not(windows), allow(dead_code))]
fn in_pixels([l, t, r, b, corner]: [f64; 5], [width, height]: [i32; 2]) -> ([i32; 4], i32) {
    let at = |part: f64, of: i32| (part * f64::from(of)).round() as i32;
    let cut = [at(l, width), at(t, height), at(r, width), at(b, height)];
    let round = (2 * at(corner, height)).min(cut[2] - cut[0]).min(cut[3] - cut[1]);
    (cut, round)
}

/// Start hearing the dashboard page. Once, when its window is made.
#[cfg(windows)]
pub fn listen(window: &WebviewWindow) {
    let heard = window.clone();
    let _ = window.with_webview(move |webview| win32::listen(heard, &webview));
}

/// The window is whole again. Main thread, like every change to the cut.
pub(super) fn stop(window: &WebviewWindow) {
    CHANGES.fetch_add(1, Ordering::SeqCst);
    #[cfg(windows)]
    win32::whole(window);
    #[cfg(not(windows))]
    let _ = window;
}

/// `stop` for the dashboard's window, from outside the monitor.
pub fn whole_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        stop(&window);
    }
}

/// Nothing of the window shows, while it changes place under the button.
pub(super) fn hide(window: &WebviewWindow) {
    CHANGES.fetch_add(1, Ordering::SeqCst);
    #[cfg(windows)]
    win32::nothing(window);
    #[cfg(not(windows))]
    let _ = window;
}

/// The window, back in its place, shows only the circle of `button` (its place on the screen) until
/// the page opens it from there. A page that never does gets the window whole all the same.
pub(super) fn closed(window: &WebviewWindow, button: [f64; 4]) {
    #[cfg(windows)]
    {
        win32::circle(window, button);
        let turn = CHANGES.fetch_add(1, Ordering::SeqCst) + 1;
        let window = window.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(1));
            let target = window.clone();
            let _ = window.run_on_main_thread(move || {
                if CHANGES.load(Ordering::SeqCst) == turn {
                    stop(&target);
                }
            });
        });
    }
    #[cfg(not(windows))]
    let _ = (window, button);
}

#[cfg(windows)]
mod win32 {
    use std::sync::atomic::Ordering;
    use tauri::WebviewWindow;
    use webview2_com::{take_pwstr, WebMessageReceivedEventHandler};
    use windows_core::PWSTR;

    use super::{asked, in_pixels, Asked, CHANGES};

    #[repr(C)]
    #[derive(Default)]
    struct Rect {
        l: i32,
        t: i32,
        r: i32,
        b: i32,
    }

    #[link(name = "user32")]
    extern "system" {
        fn GetWindowRect(hwnd: isize, rect: *mut Rect) -> i32;
        fn GetClientRect(hwnd: isize, rect: *mut Rect) -> i32;
        fn ClientToScreen(hwnd: isize, point: *mut [i32; 2]) -> i32;
        fn SetWindowRgn(hwnd: isize, region: isize, redraw: i32) -> i32;
    }
    #[link(name = "gdi32")]
    extern "system" {
        fn CreateRectRgn(l: i32, t: i32, r: i32, b: i32) -> isize;
        fn CreateRoundRectRgn(l: i32, t: i32, r: i32, b: i32, w: i32, h: i32) -> isize;
        fn DeleteObject(object: isize) -> i32;
    }

    pub(super) fn listen(window: WebviewWindow, webview: &tauri::webview::PlatformWebview) {
        let handler = WebMessageReceivedEventHandler::create(Box::new(move |_, args| {
            let Some(args) = args else { return Ok(()) };
            let (mut source, mut json) = (PWSTR::null(), PWSTR::null());
            // SAFETY: each call hands over a string that `take_pwstr` frees.
            let (source, json) = unsafe {
                args.Source(&mut source)?;
                args.WebMessageAsJson(&mut json)?;
                (take_pwstr(source), take_pwstr(json))
            };
            // The dashboard's own page only; widget frames cannot post here at all.
            let ours = tauri::Url::parse(&source)
                .is_ok_and(|url| crate::nav_policy::is_backend_page(&url, super::super::backend_port()));
            match ours.then(|| asked(&json)).flatten() {
                Some(Asked::Card(parts)) => card(&window, parts),
                Some(Asked::Whole) => super::stop(&window),
                None => {}
            }
            Ok(())
        }));
        let mut token = 0;
        // SAFETY: plain COM calls on the controller wry owns, on the thread `with_webview` runs us on.
        unsafe {
            if let Ok(core) = webview.controller().CoreWebView2() {
                let _ = core.add_WebMessageReceived(&handler, &mut token);
            }
        }
    }

    fn handle(window: &WebviewWindow) -> Option<isize> {
        window.hwnd().ok().map(|h| h.0 as isize)
    }

    /// The window owns a region once set; one it refuses is ours to free.
    fn set(hwnd: isize, region: isize) {
        // SAFETY: a region just made here, or 0 for none.
        unsafe {
            if SetWindowRgn(hwnd, region, 1) == 0 && region != 0 {
                DeleteObject(region);
            }
        }
    }

    pub(super) fn whole(window: &WebviewWindow) {
        if let Some(hwnd) = handle(window) {
            set(hwnd, 0);
        }
    }

    pub(super) fn nothing(window: &WebviewWindow) {
        if let Some(hwnd) = handle(window) {
            // SAFETY: an empty rectangle.
            set(hwnd, unsafe { CreateRectRgn(0, 0, 0, 0) });
        }
    }

    /// Where the page's picture sits in the window: its size, and its offset from the window's corner
    /// (a title bar is left out of the cut, or Windows draws the old-style one), and on the screen.
    fn client(hwnd: isize) -> Option<([i32; 2], [i32; 2], [i32; 2])> {
        let (mut outer, mut inner, mut origin) = (Rect::default(), Rect::default(), [0, 0]);
        // SAFETY: a live window of this process and three structures of the sizes asked for.
        let measured = unsafe {
            GetWindowRect(hwnd, &mut outer) != 0 && GetClientRect(hwnd, &mut inner) != 0 && ClientToScreen(hwnd, &mut origin) != 0
        };
        measured.then(|| ([inner.r, inner.b], [origin[0] - outer.l, origin[1] - outer.t], origin))
    }

    fn round(hwnd: isize, [x, y]: [i32; 2], [l, t, r, b]: [i32; 4], corner: i32) {
        // SAFETY: plain numbers; the right and bottom bounds are exclusive.
        set(hwnd, unsafe { CreateRoundRectRgn(x + l, y + t, x + r + 1, y + b + 1, corner, corner) });
    }

    fn card(window: &WebviewWindow, parts: [f64; 5]) {
        let Some(hwnd) = handle(window) else { return };
        let Some((size, offset, _)) = client(hwnd) else { return };
        let (cut, corner) = in_pixels(parts, size);
        CHANGES.fetch_add(1, Ordering::SeqCst);
        round(hwnd, offset, cut, corner);
    }

    /// The button's circle, held inside what the window shows: a window elsewhere on the screen opens
    /// from the point of itself nearest to the button.
    pub(super) fn circle(window: &WebviewWindow, button: [f64; 4]) {
        let Some(hwnd) = handle(window) else { return };
        let Some(([w, h], offset, origin)) = client(hwnd) else { return };
        let [l, t, r, _] = button.map(|v| v.round() as i32);
        let side = (r - l).min(w).min(h).max(0);
        let (x, y) = ((l - origin[0]).clamp(0, w - side), (t - origin[1]).clamp(0, h - side));
        round(hwnd, offset, [x, y, x + side, y + side], side);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_page_asks_for_a_card_or_for_the_whole_window() {
        assert_eq!(asked(r#"{"xenonCut":[0.1,0.2,0.5,0.6,0.02]}"#), Some(Asked::Card([0.1, 0.2, 0.5, 0.6, 0.02])));
        assert_eq!(asked(r#"{"xenonCut":null}"#), Some(Asked::Whole));
    }

    #[test]
    fn anything_else_is_not_listened_to() {
        for message in [
            r#""xenon-home:go""#,
            r#"{"cmd":"plugin:window|close"}"#,
            r#"{"xenonCut":[0.1,0.2,0.5,0.6]}"#,
            r#"{"xenonCut":[0.5,0.2,0.1,0.6,0]}"#,
            r#"{"xenonCut":[0,0,2,1,0]}"#,
            r#"{"xenonCut":"all"}"#,
            "not json",
        ] {
            assert_eq!(asked(message), None, "{message}");
        }
    }

    #[test]
    fn a_card_in_the_window_s_pixels_with_corners_no_wider_than_itself() {
        assert_eq!(in_pixels([0.0, 0.0, 1.0, 1.0, 0.0], [2560, 720]), ([0, 0, 2560, 720], 0));
        let button = [1238.0 / 2560.0, 8.0 / 720.0, 1322.0 / 2560.0, 92.0 / 720.0, 42.0 / 720.0];
        assert_eq!(in_pixels(button, [2560, 720]), ([1238, 8, 1322, 92], 84));
        assert_eq!(in_pixels([0.0, 0.0, 0.1, 0.1, 1.0], [100, 100]).1, 10);
    }
}

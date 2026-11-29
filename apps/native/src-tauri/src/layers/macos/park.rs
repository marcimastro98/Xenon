// macOS: the alerts window gives its picture back while it shows no card.
//
// WebKit keeps one picture as large as a web view for as long as the view is in a window on screen,
// drawn on or not: 23 MB on a retina laptop, for a window that is empty nearly all day
// (tools/perf/mac-webview-cost.swift). Hiding the view or the window does not free it. Taking the
// view out of its window does, and the page keeps running, as a hidden one. So a few seconds after
// the page reports no card its web view leaves the window, and it is back the moment the page
// reports one or asks to be seen (server/js/alerts/screen-alerts.js says both at once while hidden).
//
// A window whose web view is out must never become the key one: the web view library then asks the
// view for its window and stops the app when there is none (wry `focus`). So the window refuses the
// keyboard while parked, and one that has it is not parked.
//
// Main thread only, like the rest of this backend.

use std::cell::RefCell;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::Duration;

use objc2::msg_send;
use objc2::rc::Retained;
use objc2::runtime::AnyClass;
use objc2_app_kit::{NSView, NSWindow};
use tauri::{AppHandle, Manager, WebviewWindow};

use super::{find, windows};

/// How long the window stays whole with no card: a card that leaves fades inside it first.
const REST: Duration = Duration::from_secs(5);

struct Parked {
    label: String,
    view: Retained<NSView>,
}

thread_local! {
    static PARKED: RefCell<Option<Parked>> = const { RefCell::new(None) };
}
/// Every word from the page takes a turn; a park waits for one that is still the last.
static TURN: AtomicU64 = AtomicU64::new(0);
/// The page's last word: a card is on screen.
static SHOWING: AtomicBool = AtomicBool::new(false);

/// What the alerts page just said, from its navigation hook: a card on screen, or none.
pub fn cards(app: &AppHandle, label: &str, showing: bool) {
    SHOWING.store(showing, Ordering::Relaxed);
    if showing {
        TURN.fetch_add(1, Ordering::Relaxed);
        attach(app);
    } else {
        rest(app, label);
    }
}

/// The page holds something to show and cannot tell whether anyone would see it: seen again, for
/// as long as a card would get.
pub fn wake(app: &AppHandle, label: &str) {
    attach(app);
    if !SHOWING.load(Ordering::Relaxed) {
        rest(app, label);
    }
}

/// Parks the window after `REST`, unless the page speaks again first.
fn rest(app: &AppHandle, label: &str) {
    let turn = TURN.fetch_add(1, Ordering::Relaxed) + 1;
    let (app, label) = (app.clone(), label.to_string());
    std::thread::spawn(move || {
        std::thread::sleep(REST);
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            if TURN.load(Ordering::Relaxed) == turn {
                park(&handle, &label);
            }
        });
    });
}

/// The window is about to close: whole again first, so it closes as it was built.
pub fn closing(app: &AppHandle, label: &str) {
    let (handle, label) = (app.clone(), label.to_string());
    let _ = app.run_on_main_thread(move || {
        if PARKED.with(|p| p.borrow().as_ref().is_some_and(|parked| parked.label == label)) {
            attach(&handle);
        }
    });
}

fn window_of(win: &WebviewWindow) -> Option<Retained<NSWindow>> {
    let handle = win.ns_window().ok()? as isize;
    let all = windows()?;
    find(&all, handle)
}

/// The page's web view: the one child of the window's content view (wry puts it there).
fn web_view(content: &NSView) -> Option<Retained<NSView>> {
    let class = AnyClass::get(c"WKWebView")?;
    content.subviews().iter().find(|view| {
        let is: bool = unsafe { msg_send![&**view, isKindOfClass: class] };
        is
    })
}

fn park(app: &AppHandle, label: &str) {
    if PARKED.with(|p| p.borrow().is_some()) {
        return;
    }
    let Some(win) = app.get_webview_window(label) else { return };
    let Some(w) = window_of(&win) else { return };
    if w.isKeyWindow() {
        rest(app, label);
        return;
    }
    let Some(view) = w.contentView().and_then(|content| web_view(&content)) else { return };
    if win.set_focusable(false).is_err() {
        return;
    }
    view.removeFromSuperview();
    PARKED.with(|p| *p.borrow_mut() = Some(Parked { label: label.to_string(), view }));
}

fn attach(app: &AppHandle) {
    let Some(Parked { label, view }) = PARKED.with(|p| p.borrow_mut().take()) else { return };
    // A window that is gone takes its view with it.
    let Some(win) = app.get_webview_window(&label) else { return };
    let Some(content) = window_of(&win).and_then(|w| w.contentView()) else { return };
    view.setFrame(content.bounds());
    content.addSubview(&view);
    let _ = win.set_focusable(true);
}

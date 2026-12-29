//! The return button on Windows: which windows stand over the dashboard, and a
//! layered window for the picture that is never activated.

use std::cell::Cell;

use tauri::WebviewWindow;

use super::super::ffi::*;
use super::{tapped, Button, Frame, Over, Seen};

const WS_CAPTION: isize = 0x00C0_0000;

fn numbers(r: Rect) -> Frame {
    [r.l, r.t, r.r, r.b].map(f64::from)
}

struct Search {
    dashboard: isize,
    found: bool,
    over: Vec<Over>,
}

/// Windows lists its windows front to back: the ones before the dashboard are over it.
extern "system" fn next(h: isize, l: isize) -> i32 {
    // SAFETY: `look`'s own Search, alive for the whole EnumWindows call.
    let s = unsafe { &mut *(l as *mut Search) };
    if h == s.dashboard {
        s.found = true;
        return 0;
    }
    if let Some(over) = app_window(h) {
        s.over.push(over);
    }
    1
}

/// A window a person opened. The taskbar, Start and the other parts of the shell,
/// tool windows, and overlays that let the clicks through (a game bar, a graphics
/// card's counter) are not in the way of the dashboard, however large they are.
fn app_window(h: isize) -> Option<Over> {
    if unsafe { IsWindowVisible(h) == 0 || IsIconic(h) != 0 } || pid_of(h) == unsafe { GetCurrentProcessId() } {
        return None;
    }
    let skipped = (WS_EX_TOOLWINDOW | WS_EX_TRANSPARENT) as isize | WS_EX_NOACTIVATE;
    if unsafe { GetWindowLongPtrW(h, GWL_EXSTYLE) } & skipped != 0 || cloaked(h) {
        return None;
    }
    let class = class_of(h);
    if class.starts_with("Shell_") || matches!(class.as_str(), "Progman" | "WorkerW" | "Windows.UI.Core.CoreWindow") {
        return None;
    }
    let (r, screen) = (frame_of(h), monitor_rect_of(h)?);
    let bare = unsafe { GetWindowLongPtrW(h, GWL_STYLE) } & WS_CAPTION != WS_CAPTION && unsafe { IsZoomed(h) } == 0;
    let fills = r.l <= screen.l && r.t <= screen.t && r.r >= screen.r && r.b >= screen.b;
    Some(Over { frame: numbers(r), full_screen: bare && fills })
}

/// None while the dashboard is not on show: hidden, minimized or on another desktop.
pub(super) fn look(window: &WebviewWindow) -> Option<Seen> {
    let dashboard = window.hwnd().ok()?.0 as isize;
    if unsafe { IsWindowVisible(dashboard) == 0 || IsIconic(dashboard) != 0 } || cloaked(dashboard) {
        return None;
    }
    let mut s = Search { dashboard, found: false, over: Vec::new() };
    unsafe { EnumWindows(next, &mut s as *mut Search as isize) };
    s.found.then(|| Seen { dashboard: numbers(frame_of(dashboard)), scale: monitor_scale_of(dashboard), over: s.over })
}

/// Windows counts in pixels already.
pub(super) fn pixels_of(side: f64, _scale: f64) -> usize {
    side as usize
}

thread_local! {
    /// The button's window, made at the first show and kept hidden after.
    static HWND: Cell<isize> = const { Cell::new(0) };
}

extern "system" fn wnd_proc(h: isize, m: u32, w: usize, l: isize) -> isize {
    match m {
        WM_MOUSEACTIVATE => MA_NOACTIVATE,
        WM_SETCURSOR => unsafe {
            SetCursor(LoadCursorW(0, IDC_HAND as *const u16));
            1
        },
        WM_LBUTTONUP => {
            tapped();
            0
        }
        _ => unsafe { DefWindowProcW(h, m, w, l) },
    }
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

fn create() -> isize {
    let class = wide("XenonReturnButton");
    let instance = unsafe { GetModuleHandleW(std::ptr::null()) };
    let wc = WndClassEx {
        size: std::mem::size_of::<WndClassEx>() as u32,
        style: 0,
        proc_: wnd_proc,
        cls_extra: 0,
        wnd_extra: 0,
        instance,
        icon: 0,
        cursor: 0,
        background: 0,
        menu: std::ptr::null(),
        class: class.as_ptr(),
        icon_sm: 0,
    };
    let ex = WS_EX_LAYERED | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE as u32;
    unsafe {
        RegisterClassExW(&wc); // once: `create` runs again only if the window could not be made
        CreateWindowExW(ex, class.as_ptr(), wide("Xenon").as_ptr(), WS_POPUP, 0, 0, 1, 1, 0, 0, instance, std::ptr::null_mut())
    }
}

/// Main thread. `button`: a new picture or place; None keeps the one it has. On
/// top of the other topmost windows each time.
pub(super) fn show(button: Option<Button>) {
    HWND.with(|cell| {
        if cell.get() == 0 {
            cell.set(create());
        }
        let h = cell.get();
        if h == 0 {
            return;
        }
        if let Some(b) = button {
            let [l, t, ..] = b.frame.map(|v| v as i32);
            let side = b.side as i32;
            blit(h, Rect { l, t, r: l + side, b: t + side }, &b.pixels, 255);
        }
        unsafe {
            ShowWindow(h, SW_SHOWNOACTIVATE);
            SetWindowPos(h, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        }
    });
}

pub(super) fn hide() {
    HWND.with(|cell| {
        if cell.get() != 0 {
            unsafe { ShowWindow(cell.get(), SW_HIDE) };
        }
    });
}

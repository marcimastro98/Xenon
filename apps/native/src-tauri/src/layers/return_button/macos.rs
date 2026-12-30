//! The return button on macOS: which windows stand over the dashboard, and a
//! borderless panel for the picture that never activates the app. A full-screen
//! app is in a Space of its own, and no button follows it there. A dashboard in
//! full screen has a Space of its own too: any app on its screen hides it whole.

use std::cell::RefCell;
use std::sync::OnceLock;

use objc2::rc::{Allocated, Retained};
use objc2::runtime::{AnyClass, AnyObject, NSObject};
use objc2::{define_class, msg_send, MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{
    NSBackingStoreType, NSEvent, NSResponder, NSStatusWindowLevel, NSView, NSWindow, NSWindowCollectionBehavior,
    NSWindowStyleMask,
};
use objc2_foundation::{NSPoint, NSRect, NSSize};
use tauri::{Manager, WebviewWindow};

use super::super::anchor_macos::{frame_in, on_screen};
use super::super::glow_macos::{image::image, main_height};
use super::super::macos::number_at;
use super::{meets, tapped, Button, Frame, Over, Seen};

/// Where the menu bar stands among the window levels (`NSMainMenuWindowLevel`).
const MENU_BAR_LAYER: f64 = 24.0;

#[derive(PartialEq)]
enum Kind {
    Dashboard,
    App,
    MenuBar,
}

/// The dashboard's number for the window server; the window is made once.
static DASHBOARD: OnceLock<f64> = OnceLock::new();

fn dashboard_number(window: &WebviewWindow) -> Option<f64> {
    if let Some(n) = DASHBOARD.get() {
        return Some(*n);
    }
    let w = window.clone();
    let n = crate::monitor::on_main(window.app_handle(), move || {
        let ns = w.ns_window().ok()?.cast::<NSWindow>();
        // SAFETY: Tauri's live NSWindow, on the main thread.
        let n = unsafe { ns.as_ref()? }.windowNumber();
        (n > 0).then_some(n as f64)
    })??;
    Some(*DASHBOARD.get_or_init(|| n))
}

/// The screen of a dashboard in full screen, whose Space may not be the one on show.
fn full_screen_place(window: &WebviewWindow) -> Option<Frame> {
    let w = window.clone();
    crate::monitor::on_main(window.app_handle(), move || {
        let ns = w.ns_window().ok()?.cast::<NSWindow>();
        // SAFETY: Tauri's live NSWindow, on the main thread.
        let ns = unsafe { ns.as_ref()? };
        if !ns.styleMask().contains(NSWindowStyleMask::FullScreen) || ns.isOnActiveSpace() {
            return None;
        }
        let f = ns.frame();
        let top = main_height() - f.origin.y - f.size.height;
        Some([f.origin.x, top, f.origin.x + f.size.width, top + f.size.height])
    })?
}

/// None while the dashboard is not on show: hidden, minimized or on another Space
/// it does not fill. The list needs no permission: no window's name or picture is read.
pub(super) fn look(window: &WebviewWindow) -> Option<Seen> {
    let ours = dashboard_number(window)?;
    let me = f64::from(std::process::id());
    let list = on_screen(|d| {
        let layer = number_at(d, c"kCGWindowLayer");
        let kind = if number_at(d, c"kCGWindowNumber") == Some(ours) {
            Kind::Dashboard
        } else if layer == Some(MENU_BAR_LAYER) {
            Kind::MenuBar
        } else if layer == Some(0.0)
            && number_at(d, c"kCGWindowAlpha").is_none_or(|a| a > 0.0)
            && number_at(d, c"kCGWindowOwnerPID") != Some(me)
        {
            Kind::App
        } else {
            return None;
        };
        Some((kind, frame_in(d)?))
    });
    let at = list.iter().position(|(kind, _)| *kind == Kind::Dashboard);
    let dashboard = match at {
        Some(at) => list[at].1,
        None => full_screen_place(window)?,
    };
    // A Space without the menu bar is a full-screen app's own.
    let menu_bar = list.iter().any(|(kind, f)| *kind == Kind::MenuBar && meets(f, &dashboard));
    let over = list[..at.unwrap_or(list.len())]
        .iter()
        .filter(|(kind, f)| *kind == Kind::App && meets(f, &dashboard))
        .map(|(_, frame)| match at {
            Some(_) => Over { frame: *frame, full_screen: false },
            None => Over { frame: dashboard, full_screen: !menu_bar },
        })
        .collect();
    Some(Seen { dashboard, scale: 1.0, over })
}

/// Drawn for a Retina screen: a plain one only averages it down.
pub(super) fn pixels_of(side: f64, _scale: f64) -> usize {
    (side * 2.0) as usize
}

struct Mac {
    window: Retained<NSWindow>,
    layer: Retained<AnyObject>,
}

thread_local! {
    /// The button's panel, made at the first show and kept hidden after.
    static MAC: RefCell<Option<Mac>> = const { RefCell::new(None) };
}

define_class!(
    #[unsafe(super(NSView, NSResponder, NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "XenonReturnButtonView"]
    struct ButtonView;

    impl ButtonView {
        #[unsafe(method(acceptsFirstMouse:))]
        fn accepts_first_mouse(&self, _event: Option<&NSEvent>) -> bool {
            true
        }

        // The press is taken here, so its release comes here too.
        #[unsafe(method(mouseDown:))]
        fn mouse_down(&self, _event: &NSEvent) {}

        // Only on the disc: macOS gives the window the clicks on its clear corners too.
        #[unsafe(method(mouseUp:))]
        fn mouse_up(&self, event: &NSEvent) {
            let (at, r) = (event.locationInWindow(), self.frame().size.width / 2.0);
            if (at.x - r).hypot(at.y - r) <= r {
                tapped();
            }
        }
    }
);

fn create(mtm: MainThreadMarker) -> Option<Mac> {
    let layer: Retained<AnyObject> = unsafe { msg_send![AnyClass::get(c"CALayer")?, layer] };
    let rect = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(1.0, 1.0));
    let alloc: Allocated<AnyObject> = unsafe { msg_send![AnyClass::get(c"NSPanel")?, alloc] };
    let style = NSWindowStyleMask::Borderless | NSWindowStyleMask::NonactivatingPanel;
    let panel: Option<Retained<AnyObject>> = unsafe {
        msg_send![alloc, initWithContentRect: rect, styleMask: style, backing: NSBackingStoreType::Buffered, defer: false]
    };
    // SAFETY: NSPanel is a subclass of NSWindow.
    let window: Retained<NSWindow> = unsafe { Retained::cast_unchecked(panel?) };
    unsafe {
        window.setReleasedWhenClosed(false);
        let _: () = msg_send![&*window, setHidesOnDeactivate: false];
        let _: () = msg_send![&*window, setBecomesKeyOnlyIfNeeded: true];
    }
    window.setOpaque(false);
    // The shadow comes with a dark outline cut along whole pixels: the edge would look jagged.
    window.setHasShadow(false);
    let clear: Retained<AnyObject> = unsafe { msg_send![AnyClass::get(c"NSColor")?, clearColor] };
    let _: () = unsafe { msg_send![&*window, setBackgroundColor: &*clear] };
    window.setLevel(NSStatusWindowLevel);
    window.setCollectionBehavior(NSWindowCollectionBehavior::Stationary | NSWindowCollectionBehavior::IgnoresCycle);
    window.setCanHide(false);
    let view: Retained<ButtonView> = unsafe { msg_send![ButtonView::alloc(mtm), initWithFrame: rect] };
    // A layer-hosting view: the layer is set before `wantsLayer`, so AppKit leaves its contents to us.
    let _: () = unsafe { msg_send![&*view, setLayer: &*layer] };
    view.setWantsLayer(true);
    window.setContentView(Some(&view));
    Some(Mac { window, layer })
}

/// Main thread. `button`: a new picture or place; None keeps the one it has.
pub(super) fn show(button: Option<Button>) {
    let Some(mtm) = MainThreadMarker::new() else { return };
    MAC.with(|cell| {
        let Ok(mut held) = cell.try_borrow_mut() else { return };
        if held.is_none() {
            *held = create(mtm);
        }
        let Some(m) = held.as_ref() else { return };
        if let Some(b) = button {
            let [l, t, r, bottom] = b.frame;
            let Some(img) = image(&b.pixels, b.side, b.side) else { return };
            unsafe {
                let _: () = msg_send![&*m.layer, setContents: img.0.cast::<AnyObject>()];
            }
            let frame = NSRect::new(NSPoint::new(l, main_height() - bottom), NSSize::new(r - l, bottom - t));
            m.window.setFrame_display(frame, true);
        }
        m.window.orderFrontRegardless();
    });
}

pub(super) fn hide() {
    MAC.with(|cell| {
        if let Ok(held) = cell.try_borrow() {
            if let Some(m) = held.as_ref() {
                m.window.orderOut(None);
            }
        }
    });
}

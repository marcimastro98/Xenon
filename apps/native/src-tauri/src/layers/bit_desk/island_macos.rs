//! The black island around a Mac's notch (island.rs): a second borderless
//! panel under Bit's, at the status-bar level over the menu bar. It lets every
//! click through, grows out of the notch when Bit comes and goes with it, and
//! like Bit's own panel stays out of a full-screen app's Space.
//!
//! Main thread only, like macos.rs.

use objc2::rc::{Allocated, Retained};
use objc2::runtime::{AnyClass, AnyObject};
use objc2::msg_send;
use objc2_app_kit::{NSBackingStoreType, NSStatusWindowLevel, NSWindow, NSWindowCollectionBehavior, NSWindowStyleMask};
use objc2_foundation::{NSPoint, NSRect, NSSize};

use super::super::glow_macos::{image::image, main_height};
use super::island::{pill, tuck, Notch, RADIUS};
use super::Area;

pub(super) struct Island {
    window: Retained<NSWindow>,
    layer: Retained<AnyObject>,
    at: Area,
}

/// The notch of the screen `mon`, if it has one (monitor/notch.rs).
pub(super) fn notch_of(mon: Area) -> Option<Notch> {
    let (w, h) = ((mon.r - mon.l).max(0) as u32, (mon.b - mon.t).max(0) as u32);
    let n = crate::monitor::notch_at(mon.l, mon.t, w, h)?;
    Some(Notch { l: n.l, r: n.r, t: mon.t, b: mon.t + n.h })
}

/// An area in physical pixels as AppKit's frame in points.
fn frame_of(a: Area, scale: f64) -> NSRect {
    let s = scale.max(0.5);
    NSRect::new(
        NSPoint::new(f64::from(a.l) / s, main_height() - f64::from(a.b) / s),
        NSSize::new(f64::from(a.r - a.l) / s, f64::from(a.b - a.t) / s),
    )
}

fn create() -> Option<(Retained<NSWindow>, Retained<AnyObject>)> {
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
    }
    window.setOpaque(false);
    window.setHasShadow(false);
    window.setIgnoresMouseEvents(true);
    if let Some(clear) = AnyClass::get(c"NSColor").and_then(|c| unsafe { msg_send![c, clearColor] }) {
        let clear: Retained<AnyObject> = clear;
        let _: () = unsafe { msg_send![&*window, setBackgroundColor: &*clear] };
    }
    window.setLevel(NSStatusWindowLevel);
    window.setCollectionBehavior(
        NSWindowCollectionBehavior::CanJoinAllSpaces
            | NSWindowCollectionBehavior::Stationary
            | NSWindowCollectionBehavior::IgnoresCycle,
    );
    window.setCanHide(false);
    let view = window.contentView()?;
    // A layer-hosting view: the layer is set before `wantsLayer`, so AppKit leaves its contents to us.
    let _: () = unsafe { msg_send![&*view, setLayer: &*layer] };
    view.setWantsLayer(true);
    Some((window, layer))
}

/// Its picture for the size `a`, set at once.
fn paint(layer: &AnyObject, a: Area, scale: f64) {
    let (w, h) = ((a.r - a.l).max(1) as usize, (a.b - a.t).max(1) as usize);
    let Some(img) = image(&pill(w, h, RADIUS * scale), w, h) else { return };
    let Some(tx) = AnyClass::get(c"CATransaction") else { return };
    unsafe {
        let _: () = msg_send![tx, begin];
        let _: () = msg_send![tx, setDisableActions: true];
        let _: () = msg_send![layer, setContents: img.0.cast::<AnyObject>()];
        let _: () = msg_send![tx, commit];
    }
}

/// The island at `a` around `notch`: made and grown out of the notch when it
/// is new, else moved or resized at once. Under Bit's panel, which is ordered after.
pub(super) fn show(island: &mut Option<Island>, a: Area, notch: Notch, scale: f64) {
    let small = frame_of(Area { l: notch.l, t: notch.t, r: notch.r, b: notch.b }, scale);
    if let Some(i) = island.as_mut() {
        if i.at != a {
            paint(&i.layer, a, scale);
            // Out of the menu bar's way it stays behind the camera until the pointer goes (island/tuck.rs).
            i.window.setFrame_display(if tuck::tucked() { small } else { frame_of(a, scale) }, true);
            tuck::follow(&i.window, frame_of(a, scale), small);
            i.at = a;
        }
        return;
    }
    let Some((window, layer)) = create() else { return };
    paint(&layer, a, scale);
    window.setFrame_display(small, false);
    window.orderFrontRegardless();
    // Grows out of the camera's black, the way the island opens on a phone.
    let animator: Retained<AnyObject> = unsafe { msg_send![&*window, animator] };
    let _: () = unsafe { msg_send![&*animator, setFrame: frame_of(a, scale), display: true] };
    tuck::follow(&window, frame_of(a, scale), small);
    *island = Some(Island { window, layer, at: a });
}

pub(super) fn hide(island: &mut Option<Island>) {
    tuck::stop();
    if let Some(i) = island.take() {
        i.window.orderOut(None);
        i.window.close();
    }
}

//! The return button on X11: which windows stand over the dashboard, and a
//! transparent window for the picture that never takes the focus. On Wayland an
//! app is never told where the others are, so it is not offered there.
#![cfg(target_os = "linux")]

use std::cell::RefCell;
use std::rc::Rc;

use gtk::cairo::{Format, ImageSurface, Operator, RectangleInt, Region};
use gtk::gdk::{EventMask, WindowTypeHint};
use gtk::glib::Propagation;
use gtk::prelude::{GtkWindowExt, WidgetExt, WidgetExtManual};
use tauri::{Manager, WebviewWindow};

use super::super::anchor_x11;
use super::{tapped, Button, Over, Seen};

/// None while the dashboard is not on show: hidden, minimized or on another workspace.
pub(super) fn look(window: &WebviewWindow) -> Option<Seen> {
    let w = window.clone();
    crate::monitor::on_main(window.app_handle(), move || {
        let gtk_window = w.gtk_window().ok()?;
        let scale = f64::from(gtk_window.scale_factor().max(1));
        let (dashboard, over) = anchor_x11::over(&gtk_window.window()?)?;
        let over = over.into_iter().map(|(frame, full_screen)| Over { frame, full_screen }).collect();
        Some(Seen { dashboard, scale, over })
    })?
}

/// X counts in pixels already.
pub(super) fn pixels_of(side: f64, _scale: f64) -> usize {
    side as usize
}

struct Lin {
    window: gtk::Window,
    image: Rc<RefCell<Option<ImageSurface>>>,
}

thread_local! {
    /// The button's window, made at the first show and kept hidden after.
    static LIN: RefCell<Option<Lin>> = const { RefCell::new(None) };
}

/// None without an RGBA visual: the disc would stand in a black square.
fn create() -> Option<Lin> {
    let visual = gtk::gdk::Screen::default()?.rgba_visual()?;
    let window = gtk::Window::new(gtk::WindowType::Toplevel);
    window.set_visual(Some(&visual));
    window.set_app_paintable(true);
    window.set_decorated(false);
    window.set_resizable(false);
    window.set_skip_taskbar_hint(true);
    window.set_skip_pager_hint(true);
    window.set_accept_focus(false);
    window.set_focus_on_map(false);
    window.set_title("Xenon");
    window.set_type_hint(WindowTypeHint::Notification);
    window.set_keep_above(true);
    let image: Rc<RefCell<Option<ImageSurface>>> = Rc::default();
    let drawn = image.clone();
    window.connect_draw(move |_, cr| {
        cr.set_operator(Operator::Source);
        cr.set_source_rgba(0.0, 0.0, 0.0, 0.0);
        let _ = cr.paint();
        if let Some(image) = drawn.borrow().as_ref() {
            if cr.set_source_surface(image, 0.0, 0.0).is_ok() {
                let _ = cr.paint();
            }
        }
        Propagation::Stop
    });
    window.add_events(EventMask::BUTTON_PRESS_MASK | EventMask::BUTTON_RELEASE_MASK);
    window.connect_button_release_event(|_, e| {
        if e.button() == 1 {
            tapped();
        }
        Propagation::Stop
    });
    Some(Lin { window, image })
}

/// The disc alone takes the taps: the corners of its square belong to the app under it.
fn disc(side: i32) -> Region {
    let r = f64::from(side) / 2.0;
    let region = Region::create();
    for y in 0..side {
        let half = (r * r - (f64::from(y) + 0.5 - r).powi(2)).max(0.0).sqrt();
        let (from, to) = ((r - half).round() as i32, (r + half).round() as i32);
        let _ = region.union_rectangle(&RectangleInt::new(from, y, to - from, 1));
    }
    region
}

fn surface(b: Button, scale: f64) -> Option<ImageSurface> {
    let side = b.side as i32;
    // cairo's ARgb32 is this BGRA, premultiplied, on the little-endian machines Xenon ships for.
    let image = ImageSurface::create_for_data(b.pixels, Format::ARgb32, side, side, side * 4).ok()?;
    image.set_device_scale(scale, scale);
    Some(image)
}

/// Main thread. `button`: a new picture or place; None keeps the one it has.
pub(super) fn show(button: Option<Button>) {
    LIN.with(|cell| {
        let Ok(mut held) = cell.try_borrow_mut() else { return };
        if held.is_none() {
            *held = create();
        }
        let Some(l) = held.as_ref() else { return };
        if let Some(b) = button {
            // GTK counts in whole multiples of the pixels.
            let scale = f64::from(l.window.scale_factor().max(1));
            let [x, y, ..] = b.frame.map(|v| (v / scale).round() as i32);
            let side = (b.side as f64 / scale).round() as i32;
            *l.image.borrow_mut() = surface(b, scale);
            l.window.set_size_request(side, side);
            l.window.resize(side, side);
            l.window.move_(x, y);
            l.window.input_shape_combine_region(Some(&disc(side)));
            l.window.queue_draw();
        }
        if !l.window.is_visible() {
            l.window.show();
        }
        if let Some(w) = l.window.window() {
            w.raise();
        }
    });
}

pub(super) fn hide() {
    LIN.with(|cell| {
        if let Ok(held) = cell.try_borrow() {
            if let Some(l) = held.as_ref() {
                l.window.hide();
            }
        }
    });
}

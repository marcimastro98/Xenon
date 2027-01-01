//! System-tray icon for the Xenon kiosk: open Xenon, show / hide the window, restart,
//! exit, plus the screen controls (full-screen, which monitor, or "on my phone"),
//! remembered across launches. Its words are tray_words.rs's, in the dashboard's language.
//!
//! The dashboard keeps running in the backend service regardless of this window,
//! so "Hide" just parks the kiosk and "Exit" only closes the native shell — the
//! browser, phone and iCUE iframe surfaces stay available.

use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::TrayIconBuilder,
    App, Manager,
};

use crate::prefs::Placement;
use crate::{monitor, prefs};

/// Opens the Xenon menu the way its shortcut does (POST /screen-menu).
pub(crate) const OPEN_MENU_JS: &str = "try{fetch('/screen-menu',{method:'POST',headers:{'Content-Type':'application/json'},body:'{\"open\":true}'}).catch(function(){})}catch(e){}";

pub fn build(app: &App) -> tauri::Result<()> {
    let saved = prefs::load(app.handle());
    let words = crate::tray_words::for_code(saved.language.as_deref());
    let show = MenuItem::with_id(app, "show", words.show, true, None::<&str>)?;
    let hide = MenuItem::with_id(app, "hide", words.hide, true, None::<&str>)?;
    let restart = MenuItem::with_id(app, "restart", words.restart, true, None::<&str>)?;
    // Where the shell writes down what happened to it (see crash_log.rs). It is
    // in the tray because the file's entire purpose is to be found and pasted
    // into a bug report, and "open %APPDATA%\com.marcimastro98.xenon" is the
    // kind of instruction that gets a report abandoned instead of answered.
    let crash_log = MenuItem::with_id(app, "crash-log", words.crash_log, true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", words.quit, true, None::<&str>)?;
    #[cfg(not(windows))] // Windows lists Xenon in "Installed apps".
    let uninstall = MenuItem::with_id(app, "uninstall", words.uninstall, true, None::<&str>)?;
    // Xenon over the screen (screen-menu.js), for a forgotten shortcut; only where the shell draws it.
    let xenon_menu = crate::layers::draws_menu()
        .then(|| MenuItem::with_id(app, "xenon-menu", words.open, true, None::<&str>))
        .transpose()?;

    let window = app.get_webview_window("main");
    let displays_now = window.as_ref().map(monitor::displays).unwrap_or_default();

    // Full-screen is meaningless in exactly two states: on the Edge panel, which
    // is always borderless-fullscreen, and in phone mode, where there is no
    // window. It is NOT disabled merely because an Edge is attached — that was
    // the old rule, and it greyed the control out for anyone who had an Edge but
    // had chosen to put Xenon on another screen.
    let on_edge_panel = match saved.placement {
        Placement::Auto => window.as_ref().map(monitor::edge_present).unwrap_or(false),
        Placement::Screen => displays_now
            .iter()
            .any(|d| d.edge && Some(&d.id) == saved.monitor.as_ref()),
        Placement::Phone => false,
    };
    let phone = saved.placement == Placement::Phone;
    let placement_controls = !on_edge_panel && !phone;

    let fullscreen = CheckMenuItem::with_id(
        app,
        "fullscreen",
        words.fullscreen,
        placement_controls,
        saved.fullscreen && placement_controls,
        None::<&str>,
    )?;

    // "Show on ▸ <display>" — only when more than one monitor is connected.
    //
    // The item id carries the monitor's display id (its OS name, or its shape for
    // an output the OS did not name — see `monitor::display_id`), not its index.
    // This menu is built once at startup and never rebuilt, and on Windows the
    // index is the unstable half (`\\.\DISPLAYn` is assigned by order), so an id
    // keyed on the index would quietly point at a different physical screen after
    // a replug. A stale id simply no longer resolves, and the pick is refused.
    let displays = Submenu::with_id(app, "show-on", words.show_on, !phone)?;
    for d in &displays_now {
        let id = &d.id;
        let item = MenuItem::with_id(app, format!("mon:{id}"), d.tray_label(), true, None::<&str>)?;
        displays.append(&item)?;
    }

    // The two screen choices that name no monitor.
    let auto = MenuItem::with_id(app, "place-auto", words.automatic, true, None::<&str>)?;
    let on_phone = MenuItem::with_id(app, "place-phone", words.phone, true, None::<&str>)?;

    // Windows moves the mouse to every touch; this puts it back on the monitor
    // it was on once the touch ends (see cursor_guard.rs). Windows-only.
    #[cfg(windows)]
    let cursor_guard = CheckMenuItem::with_id(
        app,
        "cursor-guard",
        words.cursor_guard,
        true,
        saved.cursor_guard,
        None::<&str>,
    )?;

    // While a game runs, touches on the kiosk no longer steal the game's focus
    // (see focus_guard.rs). Windows-only.
    #[cfg(windows)]
    let focus_guard = CheckMenuItem::with_id(
        app,
        "focus-guard",
        words.focus_guard,
        true,
        saved.focus_guard,
        None::<&str>,
    )?;

    // Render the dashboard on the GPU that drives its screen (see gpu.rs). Offered
    // ONLY on a machine that actually has an integrated and a discrete adapter,
    // because anywhere else it is inert and a control that does nothing is worse
    // than no control. The check is on the HARDWARE, never on what we pinned, so
    // switching it off cannot make the switch vanish. The label says "next launch"
    // because it is a WebView2 environment option and genuinely cannot apply sooner.
    #[cfg(windows)]
    let hybrid_gpu = crate::gpu::is_hybrid();
    #[cfg(windows)]
    let gpu_pin = CheckMenuItem::with_id(
        app,
        "gpu-pin",
        words.gpu_pin,
        true,
        saved.gpu_pin,
        None::<&str>,
    )?;

    // Whether the app opens when the user signs in. The same switch as Task
    // Manager's Startup apps on Windows and the desktop's startup apps on Linux
    // (sign_in_switch.rs). Meaningless in phone mode, where nothing opens.
    let sign_in = CheckMenuItem::with_id(
        app,
        "sign-in",
        words.sign_in,
        !phone,
        saved.open_at_sign_in && !phone,
        None::<&str>,
    )?;

    let menu = Menu::new(app)?;
    if let Some(item) = &xenon_menu {
        menu.append(item)?;
    }
    menu.append(&show)?;
    menu.append(&hide)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&fullscreen)?;
    if displays_now.len() > 1 {
        menu.append(&displays)?;
    }
    menu.append(&auto)?;
    menu.append(&on_phone)?;
    #[cfg(windows)]
    menu.append(&cursor_guard)?;
    #[cfg(windows)]
    menu.append(&focus_guard)?;
    #[cfg(windows)]
    if hybrid_gpu {
        menu.append(&gpu_pin)?;
    }
    menu.append(&sign_in)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&crash_log)?;
    #[cfg(not(windows))]
    menu.append(&uninstall)?;
    menu.append(&restart)?;
    menu.append(&quit)?;
    crate::tray_words::keep(menu.clone());

    // The check items are set from inside the event handler, so they need their
    // own clones (menu-item handles are cheap, reference-counted clones).
    //
    // What a click on one of them means is read from the SAVED preference, never
    // from the item. muda flips a check item itself before it reports the click
    // (Windows and macOS; GTK flips it natively), so the item already shows the
    // new state when the handler runs. Reading it and flipping it again undid
    // every click: the switch could never be turned off or on from the tray.
    // The preference is the one truth on every platform; the checkmark is then
    // set to what was really saved, so the two can never drift apart.
    let fullscreen_toggle = fullscreen.clone();
    #[cfg(windows)]
    let cursor_guard_toggle = cursor_guard.clone();
    #[cfg(windows)]
    let focus_guard_toggle = focus_guard.clone();
    #[cfg(windows)]
    let gpu_pin_toggle = gpu_pin.clone();

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("Xenon")
        .on_menu_event(move |app, event| {
            let id = event.id.as_ref();
            match id {
                // The escape hatch, and the reason phone mode is not a trap: it
                // reveals the window even when a rule wants it hidden, and it
                // writes nothing — the user asked to see it now, not to move house.
                "show" => monitor::show_now(app),
                "hide" => {
                    if let Some(w) = app.get_webview_window("main") {
                        if !monitor::end_visit(&w) {
                            monitor::hide_window(&w);
                        }
                    }
                }
                "fullscreen" => {
                    let next = toggled(prefs::load(app).fullscreen);
                    monitor::set_fullscreen_pref(app, next);
                    // Refused on the Edge panel and in phone mode: show what stands.
                    let _ = fullscreen_toggle.set_checked(prefs::load(app).fullscreen);
                }
                "sign-in" => {
                    let next = toggled(prefs::load(app).open_at_sign_in);
                    // It ticks the item itself, once the system has taken the change.
                    crate::sign_in_choice::from_tray(app, next);
                }
                #[cfg(windows)]
                "cursor-guard" => {
                    let next = toggled(prefs::load(app).cursor_guard);
                    crate::cursor_guard::set_enabled(app, next);
                    let _ = cursor_guard_toggle.set_checked(prefs::load(app).cursor_guard);
                }
                #[cfg(windows)]
                "focus-guard" => {
                    let next = toggled(prefs::load(app).focus_guard);
                    crate::focus_guard::set_enabled(app, next);
                    let _ = focus_guard_toggle.set_checked(prefs::load(app).focus_guard);
                }
                // Recorded only: the GPU pin is a WebView2 environment option fixed
                // when this process created its first webview, so there is nothing
                // to apply now and nothing here pretends otherwise. `gpu::arm` reads
                // it at the next launch.
                #[cfg(windows)]
                "gpu-pin" => {
                    let next = toggled(prefs::load(app).gpu_pin);
                    prefs::update(app, |p| p.gpu_pin = next);
                    let _ = gpu_pin_toggle.set_checked(prefs::load(app).gpu_pin);
                }
                "place-auto" => monitor::set_placement(app, Placement::Auto, false),
                // Not applied now: the tray item is reached FROM the window, so
                // hiding it under the menu that was just used reads as a crash.
                // It takes effect at the next launch, as it always has.
                "place-phone" => monitor::set_placement(app, Placement::Phone, false),
                // Opened with whatever handles a .log file (Notepad on Windows);
                // if nothing does, show it selected in the file manager instead
                // so the menu item is never a no-op.
                "crash-log" => {
                    use tauri_plugin_opener::OpenerExt;
                    if let Some(path) = crate::crash_log::path() {
                        if !crate::external_open::open_path(app, &path) {
                            let _ = app.opener().reveal_item_in_dir(&path);
                        }
                    }
                }
                // The backend is stopped first: this handler runs on the main
                // thread, where restart() execs WITHOUT emitting RunEvent::Exit,
                // so the run loop's own teardown never gets to run — which is
                // also why the crash diary has to close its own session here,
                // rather than leaving a launch that appears never to have ended.
                "restart" => {
                    crate::crash_log::session_end("restart from the tray");
                    crate::stop_owned_backend();
                    crate::monitor::note_restart(app);
                    app.restart()
                }
                "quit" => app.exit(0),
                #[cfg(not(windows))]
                "uninstall" => monitor::ask_uninstall(app),
                // Asked of the server, which owns whether the menu is open: the
                // page in the main window (dashboard or driver) is on its origin.
                "xenon-menu" => {
                    if let Some(w) = app.get_webview_window("main") {
                        let _ = w.eval(OPEN_MENU_JS);
                    }
                }
                other => {
                    if let Some(name) = other.strip_prefix("mon:") {
                        monitor::move_to_named_monitor(app, name, None);
                    }
                }
            }
        });

    // Reuse the app icon for the tray so we don't ship a second asset.
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

/// What one click on a tray switch asks for: the opposite of what is saved.
/// A function of its own so the rule is stated once and tested.
fn toggled(saved: bool) -> bool {
    !saved
}

#[cfg(test)]
mod unit_tests;

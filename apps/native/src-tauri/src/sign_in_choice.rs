//! What starts with the PC, as Settings, the tray and the pages of the app see it.
//!
//! Two switches: the app's window (autostart.rs) and the engine behind it
//! (sign_in_engine.rs). An app that opens at sign-in starts its engine whatever the second
//! says, so Settings shows the second only with the first off, and it stays as it was left.
//!
//! Settings asks with `xenon-app:sign-in-ask` and changes with `sign-in-open?on=0|1`
//! and `sign-in-engine?on=0|1`; every one is answered with what the system says now,
//! read back, never with what was asked for.

use std::sync::Mutex;
use tauri::Manager;

/// One change at a time: two fast clicks must not register the task at once.
static BUSY: Mutex<()> = Mutex::new(());

/// A `sign-in-*` signal from the page in window `label`. Its own thread: it runs
/// system tools, and on Windows it may wait for the consent prompt.
pub(crate) fn signal(app: &tauri::AppHandle, label: &str, url: &tauri::Url) {
    let (app, label, verb) = (app.clone(), label.to_string(), url.path().to_string());
    let on = url.query_pairs().find(|(k, _)| k == "on").map(|(_, v)| v == "1");
    std::thread::spawn(move || {
        let _one = BUSY.lock().unwrap_or_else(|e| e.into_inner());
        let done = match (verb.as_str(), on) {
            ("sign-in-ask", _) => {
                // Task Manager or the desktop may have moved it since the app started.
                crate::autostart::adopt_system_switch(&app);
                Ok(())
            }
            ("sign-in-open", Some(on)) => crate::autostart::set_open_at_sign_in(&app, on),
            ("sign-in-engine", Some(on)) => crate::sign_in_engine::set(&app, on),
            _ => return,
        };
        answer(&app, &label, done);
    });
}

/// The tray's "Open at sign-in".
pub(crate) fn from_tray(app: &tauri::AppHandle, on: bool) {
    let app = app.clone();
    std::thread::spawn(move || {
        let _one = BUSY.lock().unwrap_or_else(|e| e.into_inner());
        let done = crate::autostart::set_open_at_sign_in(&app, on);
        answer(&app, "main", done);
    });
}

/// The phone was chosen as Xenon's only screen: with no window here to open Xenon from,
/// an engine that does not start at sign-in would leave it with nothing.
pub(crate) fn engine_for_phone(app: &tauri::AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        let _one = BUSY.lock().unwrap_or_else(|e| e.into_inner());
        let done = match crate::sign_in_engine::starts(&app) {
            Some(false) => crate::sign_in_engine::set(&app, true),
            _ => Ok(()),
        };
        answer(&app, "main", done);
    });
}

/// Tells the tray and the page what stands now. The main window hears it too when the
/// change came from the Xenon menu's window.
fn answer(app: &tauri::AppHandle, label: &str, done: Result<(), String>) {
    if let Err(reason) = &done {
        crate::crash_log::note("autostart", &format!("start at sign-in not changed: {reason}"));
    }
    let saved = crate::prefs::load(app);
    let open = saved.opens_at_sign_in();
    crate::tray_words::tick("sign-in", open);
    let js = page_js(open, crate::sign_in_engine::starts(app), !saved.shows_on_this_pc(), done.is_err());
    for win in ["main", label].iter().take(if label == "main" { 1 } else { 2 }).filter_map(|name| app.get_webview_window(name)) {
        let _ = win.eval(&js);
    }
}

/// `engine` is null where there is no entry to switch. Pure.
fn page_js(open: bool, engine: Option<bool>, phone: bool, failed: bool) -> String {
    let state = serde_json::json!({ "open": open, "engine": engine, "phone": phone, "failed": failed });
    format!("try{{window.XenonSignIn&&XenonSignIn.onState({state})}}catch(e){{}}")
}

#[cfg(test)]
mod tests {
    use super::page_js;

    #[test]
    fn the_page_hears_what_stands_in_plain_json() {
        let js = page_js(false, Some(true), false, true);
        assert!(js.contains(r#"XenonSignIn.onState({"engine":true,"failed":true,"open":false,"phone":false})"#), "{js}");
        assert!(page_js(true, None, false, false).contains(r#""engine":null"#));
    }
}

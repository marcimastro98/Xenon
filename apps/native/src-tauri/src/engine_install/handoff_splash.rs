//! What the splash is told while the app hands its engine over (handoff.rs):
//! `window.__XENON_HANDOFF__ = {state, percent, version}`, read by
//! apps/native/splash/index.html.

use std::sync::{Mutex, OnceLock};
use std::time::Duration;

/// The carried version, shown while the splash waits.
pub(super) static VERSION: OnceLock<String> = OnceLock::new();
/// Nothing until the handoff has decided: the splash waits a few seconds for it.
static WORD: Mutex<Option<(&'static str, u8)>> = Mutex::new(None);

pub(super) fn tell(state: &'static str, percent: u8) {
    if let Ok(mut w) = WORD.lock() {
        *w = Some((state, percent.min(100)));
    }
}

fn splash_js() -> Option<String> {
    let (state, percent) = (*WORD.lock().ok()?)?;
    let version = VERSION.get().map(String::as_str).unwrap_or("");
    let body = serde_json::json!({ "state": state, "percent": percent, "version": version });
    Some(format!("try{{window.__XENON_HANDOFF__={body};}}catch(e){{}}"))
}

/// An eval sent before the page has loaded is lost, so the word is sent again
/// every 400 ms until the handoff has ended, and a few times after.
pub(super) fn push_until_settled(app: &tauri::AppHandle) {
    use tauri::Manager;
    let mut after_end = 0;
    while after_end < 10 {
        let js = splash_js();
        if let (Some(js), Some(win)) = (js, app.get_webview_window("main")) {
            let _ = win.eval(js);
        }
        let ended = WORD.lock().ok().and_then(|w| w.map(|(state, _)| state != "updating")).unwrap_or(false);
        if ended {
            after_end += 1;
        }
        std::thread::sleep(Duration::from_millis(400));
    }
}

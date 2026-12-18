//! The pocket's page (pocket_window.rs): its address, what a reused page is told before a fresh pocket, and the
//! signals it sends.

use tauri::AppHandle;

use super::{fit, hide, Anchor};

impl Anchor {
    /// Out of a notch: the island's height and width, logical, and the side Bit stands on, where the pocket
    /// is flush with it and grows from (`notch=h,w,l|r`).
    pub(super) fn notch(&self) -> Option<(i32, i32, char)> {
        let [l, t, r, b] = self.island?;
        let s = self.scale.max(0.5);
        let side = if self.x >= (l + r) / 2 { 'r' } else { 'l' };
        Some(((f64::from(b - t) / s).round() as i32, (f64::from(r - l) / s).round() as i32, side))
    }
}

pub(super) fn page(anchor: &Anchor) -> Option<tauri::Url> {
    let port = crate::monitor::backend_port();
    let notch = anchor.notch().map(|(h, w, side)| format!("&notch={h},{w},{side}")).unwrap_or_default();
    tauri::Url::parse(&format!("http://127.0.0.1:{port}/?panel=sheet&open=pocket&alone=pocket{notch}")).ok()
}

/// What a reused page is told before a fresh pocket: whether it grows out of a notch now, its size and Bit's
/// side (js/ai/sheet-page.js reads the same from the address on a first load).
pub(super) fn notch_js(anchor: &Anchor) -> String {
    let set = match anchor.notch() {
        Some((h, w, side)) => format!(
            "r.classList.add('is-pocket-notch');r.classList.toggle('is-bit-right',{});r.style.setProperty('--pocket-notch-h','{h}px');r.style.setProperty('--pocket-island-w','{w}px');",
            side == 'r'
        ),
        None => "r.classList.remove('is-pocket-notch','is-bit-right');".to_string(),
    };
    format!("(function(r){{{set}}})(document.documentElement);")
}

pub(super) fn navigate(app: &AppHandle, nonce: &str, raw: &tauri::Url) -> bool {
    if !crate::nav_policy::is_signal(raw) {
        return crate::nav_policy::is_own_page(raw, crate::monitor::backend_port());
    }
    let Some(url) = crate::nav_policy::verified_signal(raw, nonce) else { return false };
    if url.scheme() != "xenon-app" {
        return false;
    }
    match url.path() {
        "bit-pocket-fit" => {
            let h = url.query_pairs().find(|(k, _)| k == "h").and_then(|(_, v)| v.parse::<f64>().ok());
            if let Some(h) = h.filter(|h| h.is_finite()) {
                fit(app, h);
            }
        }
        "bit-pocket-close" => hide(app),
        _ => {}
    }
    false
}

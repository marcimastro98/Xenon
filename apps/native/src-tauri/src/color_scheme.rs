//! Let the pages follow the light or dark of Windows, whatever the window's own theme.
//!
//! The main window is built with a dark theme (startup/main_window.rs) so its title
//! bar stays dark over the dashboard. On Windows that has two effects beyond the bar:
//! Tauri hands the window's theme to WebView2 as the profile's preferred color scheme,
//! which pins the page's `prefers-color-scheme` to dark, and tao stops reporting the
//! system's theme changes for a window with a theme of its own, so nothing ever moves
//! the pin. The dashboard's Auto (js/settings/settings.js) repaints the moment that
//! media query changes; with it pinned, Auto only noticed a change of Windows at its
//! 30-second check, and a switch looked ignored (GitHub #160, since 5.3.0).
//!
//! So each page that loads puts the profile back on `Auto`, where WebView2 follows
//! Windows by itself. Every page load, of every window: the profile is shared by the
//! windows of one WebView2 folder, and Tauri sets it again to a fixed light or dark
//! each time it builds one of them. The title bar is not touched. Windows only:
//! WKWebView and WebKitGTK have no such setting, and there the dashboard follows the
//! system through its own check of the OS.

/// Best-effort: an older WebView2 runtime without the setting keeps its scheme.
pub(crate) fn follow_system(webview: &tauri::webview::Webview) {
    #[cfg(windows)]
    {
        let _ = webview.with_webview(|platform| {
            // SAFETY: plain COM calls on the controller wry owns, made on the UI
            // thread `with_webview` runs us on, as in memory_level.rs.
            unsafe { set_auto(&platform) };
        });
    }
    #[cfg(not(windows))]
    let _ = webview;
}

#[cfg(windows)]
unsafe fn set_auto(platform: &tauri::webview::PlatformWebview) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_13, COREWEBVIEW2_PREFERRED_COLOR_SCHEME_AUTO,
    };
    use windows_core::Interface;

    let Ok(core) = platform.controller().CoreWebView2() else { return };
    let Ok(core) = core.cast::<ICoreWebView2_13>() else { return };
    let Ok(profile) = core.Profile() else { return };
    let _ = profile.SetPreferredColorScheme(COREWEBVIEW2_PREFERRED_COLOR_SCHEME_AUTO);
}

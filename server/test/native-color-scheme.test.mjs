// The app's pages follow the light or dark of Windows (GitHub #160).
//
// Since 5.3.0 the main window is built with a dark theme, for its title bar. Tauri hands
// that theme to WebView2 as the profile's preferred color scheme, and tao stops telling a
// window with its own theme that Windows changed, so the dashboard's prefers-color-scheme
// stayed dark for good. Auto repaints on that media query at once and only otherwise
// at its 30-second check of the OS, so a switch of Windows looked ignored.
// apps/native/src-tauri/src/color_scheme.rs puts the profile back on Auto at every page load.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './native-source.mjs';
import { readFileSync as readBrowser } from './browser-source.mjs';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const SCHEME = read('../../apps/native/src-tauri/src/color_scheme.rs');
const PAGE = read('../../apps/native/src-tauri/src/startup/page.rs');
const LIB = read('../../apps/native/src-tauri/src/lib.rs');
const MAIN = read('../../apps/native/src-tauri/src/startup/main_window.rs');
const SETTINGS = readBrowser(new URL('../js/settings/settings.js', import.meta.url), 'utf8');

test('the profile goes back to Auto, never to a fixed light or dark', () => {
  assert.match(SCHEME, /SetPreferredColorScheme\(COREWEBVIEW2_PREFERRED_COLOR_SCHEME_AUTO\)/);
  assert.doesNotMatch(SCHEME, /COREWEBVIEW2_PREFERRED_COLOR_SCHEME_(?:DARK|LIGHT)/);
  // Windows only, and a no-op elsewhere rather than a build error.
  assert.match(SCHEME, /#\[cfg\(windows\)\]\s*\{\s*let _ = webview\.with_webview/);
  assert.match(SCHEME, /#\[cfg\(not\(windows\)\)\]\s*let _ = webview;/);
});

test('every page load of every window asks for it, before anything that returns early', () => {
  assert.match(LIB, /^mod color_scheme;$/m);
  const body = PAGE.slice(PAGE.indexOf('pub(crate) fn on_page_load'));
  const call = body.indexOf('color_scheme::follow_system(_webview)');
  assert.ok(call > 0, 'on_page_load calls follow_system');
  // Not limited to the dashboard or to the main window: the profile is shared and any window rebuilds the pin.
  const firstGate = body.search(/if is_dashboard|_webview\.label\(\) == "main"|return;/);
  assert.ok(firstGate < 0 || call < firstGate, 'the call comes before any dashboard-only or main-only branch');
  assert.match(body.slice(Math.max(0, call - 120), call), /if started \{/);
});

test('the reason for the pin is still there, so the fix is still needed and still enough', () => {
  // If the main window stops setting a theme, tao and Tauri follow Windows again by
  // themselves and color_scheme.rs can go; if it sets one, the profile must be put back.
  assert.match(MAIN, /\.theme\(Some\(tauri::Theme::Dark\)\)/);
  // The dashboard repaints when the media query changes, which is what Auto restores.
  assert.match(SETTINGS, /matchMedia\('\(prefers-color-scheme: dark\)'\)\.addEventListener\('change'/);
  assert.match(SETTINGS, /setInterval\(refreshOsTheme, 30000\)/);
});

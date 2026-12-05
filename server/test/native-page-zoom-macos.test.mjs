import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './native-source.mjs';
import { readFileSync as readBrowser } from './browser-source.mjs';
import vm from 'node:vm';

// The interface scale on the macOS app.
//
// Reported on Discord against 4.11.11: the Nocturne Now Playing widget looked
// right in a browser but, in the macOS app, came out enlarged with blurry text
// and its controls cut off behind frame scrollbars. The scale was a CSS `zoom`
// on <html>; WKWebView carries that into the sandboxed widget frames without
// shrinking their viewport. The macOS shell now applies WKWebView page zoom
// instead, and the dashboard keeps the CSS path everywhere else.
//
// And on the Linux app (Discord, Dec 2026): at 150% the dashboard filled two
// thirds of the window. WebKitGTK does not enlarge viewport units under a CSS
// `zoom`, so the body counter-scaled by the zoom came out too small. The Linux
// shell applies the web view's page zoom too, and for a shell from before that
// the page counter-scales the body by what the engine really does.

const BRIDGE = readBrowser(new URL('../js/native-bridge.js', import.meta.url), 'utf8');
const PAGE_ZOOM = readBrowser(new URL('../js/grid/page-zoom.js', import.meta.url), 'utf8');
const SHELL = readFileSync(new URL('../../apps/native/src-tauri/src/lib.rs', import.meta.url), 'utf8');

function bridgeFn(name) {
  const at = BRIDGE.indexOf('function ' + name + '(');
  assert.ok(at > 0, name + ' exists');
  return BRIDGE.slice(at, BRIDGE.indexOf('\n  }\n', at));
}

test('the page-zoom signal goes only to shells that declare it', () => {
  const body = bridgeFn('applyNativeZoomCss');
  assert.match(body, /caps\.nativePageZoom === true/,
    'an older shell hands an unknown scheme to the OS opener');
  const native = body.slice(body.indexOf('nativePageZoom'), body.indexOf('return;'));
  assert.match(native, /el\.style\.zoom = ''/, 'no CSS zoom on top of the native one');
  assert.match(native, /window\.__pageZoom = 1/, 'client coordinates need no correction');
  assert.match(native, /sendPageZoomSignalSoon\(\)/);
  assert.match(body.slice(body.indexOf('return;')), /el\.style\.zoom = z === 1 \? '' : String\(z\)/,
    'every other shell keeps the CSS path');
});

test('the signal waits for the page to load and sends only the latest scale', () => {
  const body = bridgeFn('sendPageZoomSignalSoon');
  assert.match(body, /afterLoad\(fire\)/,
    'assigning location.href during load aborts the page in WebView2');
  assert.match(body, /pageZoomShellSignal === currentNativeZoom\) return/);
  assert.match(body, /'xenon-zoom:set\?z=' \+ currentNativeZoom/);
});

test('the shell declares the cap on macOS and Linux, never on Windows, and handles the signal there', () => {
  assert.match(SHELL, /"nativePageZoom": cfg!\(any\(target_os = "macos", target_os = "linux"\)\)/);
  const at = SHELL.indexOf('if scheme == "xenon-zoom"');
  assert.ok(at > 0, 'handler exists');
  const head = SHELL.slice(at - 80, at);
  assert.match(head, /#\[cfg\(any\(target_os = "macos", target_os = "linux"\)\)\]\s*$/);
  const body = SHELL.slice(at, SHELL.indexOf('return false;', at));
  assert.match(body, /\.clamp\(0\.6, 2\.5\)/, 'same range as the Settings slider');
  assert.match(body, /set_zoom\(z\)/);
});

// The CSS path, run for real on a page whose engine enlarges viewport units under the zoom
// (WebView2) or leaves them alone and zooms a font size's viewport units instead (WebKitGTK).
// `window` is 1500 px wide.
function cssZoomPage({ enlargesViewportUnits }) {
  const W = 1500;
  const el = { style: { zoom: '', props: {} } };
  el.style.setProperty = (k, v) => { el.style.props[k] = v; };
  el.style.removeProperty = (k) => { delete el.style.props[k]; };
  const body = { style: {}, probes: 0 };
  body.appendChild = () => { body.probes += 1; };
  const document = {
    documentElement: el, body, head: {}, styleSheets: [],
    createElement: () => {
      const n = { style: { cssText: '' } };
      n.append = () => {};
      n.getBoundingClientRect = () => {
        const z = Number(el.style.zoom) || 1;
        const css = n.style.cssText;
        // A container unit of a font: zoomed once more by WebKit only.
        if (css.includes('font-size:10cqw')) return { width: 100 * (enlargesViewportUnits ? 1 : z) };
        if (css.includes('width:10cqw')) return { width: 100 };
        if (css.includes('font-size:10vw;width:1em')) return { width: (W / 10) * z };
        const grow = enlargesViewportUnits ? z : 1;
        if (css.includes('width:100vw')) return { width: W * grow };
        if (css.includes('width:10vw')) return { width: (W / 10) * grow };
        return { width: W };
      };
      n.remove = () => { body.probes -= 1; };
      return n;
    },
  };
  const window = {};
  const src = `let currentNativeZoom = 1; const clampZoom = (v) => v; const scheduleZoomRelayout = () => {};
    const sendPageZoomSignalSoon = () => {};
    ${bridgeFn('applyNativeZoomCss')}\n  }
    applyNativeZoomCss`;
  const from = PAGE_ZOOM.indexOf('  function probeWidth(');
  const to = PAGE_ZOOM.indexOf('  window.XenonPageZoom = { measure, viewport, media, screenPerLayoutPx };');
  window.XenonPageZoom = { measure: vm.runInNewContext(PAGE_ZOOM.slice(from, to) + '\nmeasure', { document, MutationObserver: class { observe() {} } }) };
  return { apply: vm.runInNewContext(src, { document, window }), el, body, window, fontScale: () => el.style.props['--xe-vu'], factor: (name) => el.style.props[name] };
}

test('WebView2 enlarges viewport units with the zoom: the body is counter-scaled by it, as before', () => {
  const p = cssZoomPage({ enlargesViewportUnits: true });
  p.apply(1.5);
  assert.equal(p.el.style.zoom, '1.5');
  assert.equal(p.body.style.width, (100 / 1.5) + 'vw');
  assert.equal(p.body.style.height, (100 / 1.5) + 'vh');
  assert.equal(p.window.__pageZoom, 1.5);
  // A 100vw box was 1.5 windows wide: every viewport unit, of a box or of a font, takes 1/1.5.
  assert.equal(Number(p.factor('--xe-vp')).toFixed(4), (1 / 1.5).toFixed(4));
  assert.equal(Number(p.fontScale()).toFixed(4), (1 / 1.5).toFixed(4));
  assert.equal(p.factor('--xe-cu'), undefined, 'a container unit follows its real container');
  assert.equal(p.body.probes, 0, 'the measuring boxes are gone');
});

test('WebKitGTK leaves viewport units alone: the body keeps the whole window', () => {
  const p = cssZoomPage({ enlargesViewportUnits: false });
  p.apply(1.5);
  assert.equal(p.el.style.zoom, '1.5');
  assert.equal(p.body.style.width, '100vw', 'counter-scaled by 1.5 it filled two thirds of the window');
  assert.equal(p.body.style.height, '100vh');
  assert.equal(Number(p.fontScale()).toFixed(4), (1 / 1.5).toFixed(4), 'a 10vw heading was 1.5 times a 10vw box');
  assert.equal(Number(p.factor('--xe-cu')).toFixed(4), (1 / 1.5).toFixed(4), 'and a 10cqw one 1.5 times a 10cqw box');
  assert.equal(p.factor('--xe-vp'), undefined, 'a box in viewport units is right');
  p.apply(1);
  assert.deepEqual([p.el.style.zoom, p.body.style.width, p.body.style.height], ['', '', '']);
  assert.deepEqual(['--xe-vp', '--xe-vu', '--xe-cu'].map(p.factor), [undefined, undefined, undefined]);
});

test('before page-zoom.js has loaded the body is counter-scaled by the zoom, and that file applies the scale again', () => {
  const p = cssZoomPage({ enlargesViewportUnits: false });
  delete p.window.XenonPageZoom;
  p.apply(1.5);
  assert.equal(p.body.style.width, (100 / 1.5) + 'vw');
  const head = PAGE_ZOOM.slice(0, PAGE_ZOOM.indexOf('if (window.__XENON_NATIVE__ === true'));
  assert.match(head, /const shellScale = window\.__pageZoom;[^\n]*\n\s*window\.__pageZoom = 1;/, 'the scale is read before the reset');
  assert.match(head, /window\.XenonPageZoom = \{ measure, viewport, media, screenPerLayoutPx \};[\s\S]*window\.XenonNative\?\.setNativeZoom\?\.\(shellScale\)/, 'and applied again once the measure exists, in the app too');
});

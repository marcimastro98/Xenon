'use strict';

// "Edit on your monitor", in the bar of Edit dashboard: the same dashboard opens in the browser of a
// larger screen, already in edit mode and in this screen's proportions (/edit-screen, edit-screen-page.js),
// while this one shows every change as it is made. Asked by somebody with a new Edge (Discord, 28 Dec
// 2026): it could be done by typing the address in a browser, which nobody could guess.
//
// The same file runs in both dashboards: here it offers the key, and in the frame of /edit-screen it turns
// edit mode on and tells the page around it when that ends.
(() => {
  const FRAME_NAME = 'xenon-edit-screen';   // server/edit-screen.html, and js/grid/page-zoom.js
  const HYDRATED_POLL_MS = 100;
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v12h-8v2h4v2H7v-2h4v-2H3V4Zm2 2v8h14V6H5Z"/></svg>';

  const inEditFrame = () => window.name === FRAME_NAME;
  const framed = () => { try { return window.top !== window.self; } catch { return true; } };

  /** Only on a second screen: the app away from the main monitor, or the dashboard inside iCUE. */
  function offered() {
    if (inEditFrame() || !window.EditDashboard?.available()) return false;
    const native = window.XenonNative;
    if (!native?.isNative) return framed();
    const { displays, active } = native.displayState();
    const main = displays.find((d) => d.primary);
    return displays.length > 1 && !!active && !!main && main.id !== active;
  }

  /** The page to open: this screen's size as the dashboard lays out in it, and the page it is on. */
  function address() {
    const { width, height } = window.XenonPageZoom?.viewport() || { width: window.innerWidth, height: window.innerHeight };
    const url = new URL('/edit-screen', window.location.origin);
    url.searchParams.set('w', String(Math.round(width)));
    url.searchParams.set('h', String(Math.round(height)));
    url.searchParams.set('page', window.DashboardPager?.getCurrentPage?.() || '');
    return url.href;
  }

  async function open() {
    let ok = false;
    try {
      const res = await fetch('/actions/run', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'openUrl', url: address() }),
      });
      ok = res.ok && (await res.json()).ok === true;
    } catch (e) { console.warn('[edit-on-monitor]', e?.message); }
    if (!ok) {
      window.XenonToast?.show({ type: 'error', title: t('edit_monitor_failed'), message: address() });
      return;
    }
    // A dashboard being edited does not take changes from another one (settings/hydrate.js): this one stops.
    setDashboardLayoutEditMode(false);
    window.XenonToast?.show({ type: 'success', title: t('edit_monitor_opened'), message: t('edit_monitor_opened_msg') });
  }

  function dockKeys() {
    return offered() ? [createDashboardChip('edit_monitor', 'edit_monitor_hint', ICON, open, 'layout-dock-monitor')] : [];
  }

  // ── In the frame of /edit-screen ───────────────────────────────
  /** Edit mode went on or off (edit-dashboard.js): the page around the frame says so. */
  function editing(on) {
    if (inEditFrame()) window.frameElement?.dispatchEvent(new CustomEvent('xenon-editing', { detail: on }));
  }

  // /edit-screen?look only shows the dashboard: it says it is ready and stays out of edit mode.
  // Never before the settings came from the engine: an edit made on a browser's old copy could be lost.
  function startInFrame() {
    if (typeof _hubHydratedFromServer === 'undefined' || !_hubHydratedFromServer) { setTimeout(startInFrame, HYDRATED_POLL_MS); return; }
    const page = window.frameElement?.dataset.page;
    if (page) window.DashboardPager?.goToPage?.(page);
    if (window.frameElement?.dataset.look) editing(false);
    else window.EditDashboard.open();
  }
  if (inEditFrame()) window.addEventListener('load', startInFrame, { once: true });

  window.EditOnMonitor = { offered, address, open, dockKeys, editing };
})();

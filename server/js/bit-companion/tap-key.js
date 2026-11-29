'use strict';
// One key of the pocket on a tap of the person's own Bit (prefs.tap 'key', prefs.tapKey; server/bit/prefs.js):
// the keys its pocket holds on this PC (server/bit/pocket.js, GET /api/bit/pocket), run the way the pocket runs
// them (pocket.js act): a Deck action through /actions/run, a screen in the Xenon menu's window, on the
// dashboard when there is none. Used by companion.js (the dashboard's Bit), desk.js (the desktop Bit) and its
// room's tap row (room-tap.js). Loaded by companion.js, and by desk-driver.js in "widgets only".
(() => {
  const FRESH_MS = 60 * 1000; // what this PC can run changes rarely: one read a minute at most

  let list = null;
  let readAt = 0;

  const post = (path, body) => fetch(SERVER + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).then((r) => r.json()).catch(() => ({ ok: false }));

  /** The keys this PC can run now: [{ id, icon, label, act }], [] when the server can't say. */
  function choices() {
    if (!list || Date.now() - readAt > FRESH_MS) {
      readAt = Date.now();
      list = fetch(SERVER + '/api/bit/pocket').then((r) => r.json())
        .then((r) => (r?.ok === true && Array.isArray(r.choices) ? r.choices : []))
        .catch(() => { list = null; return []; });
    }
    return list;
  }

  /** Runs the key `id`: false when this PC has no such key, and the caller opens the pocket instead. */
  async function run(id) {
    const act = id ? (await choices()).find((c) => c.id === id)?.act : null;
    if (!act) return false;
    if (act.run) {
      const r = await post('/actions/run', act.run);
      if (r?.ok === false) window.XenonToast?.show({ type: 'error', message: typeof t === 'function' ? t('mybit_pocket_failed') : '' });
      return true;
    }
    const open = String(act.open || '').split(':')[0];
    const r = await post('/screen-menu', { sheet: { open } });
    if (r?.where !== 'screen') window.DashboardOpen?.run({ open });
    return true;
  }

  window.BitTapKey = Object.freeze({ choices, run });
})();

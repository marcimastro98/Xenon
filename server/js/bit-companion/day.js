'use strict';
// The one thing Bit tells a day (server/bit-daily/), on this page. The engine holds it: this file keeps what it says
// ('bit_day' on the live stream, GET /api/bit/day at load) and puts up its sign until somebody reads it (signals.js).
// Its row in the pocket is pocket-now.js, the line beside Bit day-line.js; both hear 'xenon-bit-day'.
(() => {
  let today = null;   // { day, kind, vars, can, open, did, undo, until }

  /** Today's, or null: a page left open overnight lets go of yesterday's by itself. */
  const now = () => (today && today.until > Date.now() ? today : null);

  function heard(next) {
    today = next && typeof next === 'object' && typeof next.kind === 'string' ? next : null;
    window.BitSignals?.heard('bit_day', { today: now() });
    dispatchEvent(new CustomEvent('xenon-bit-day'));
  }

  async function request(path, options) {
    try { return await fetch(SERVER + path, options).then((res) => res.json()); }
    catch { return { ok: false }; } // the engine restarts: the stream says it again
  }

  const post = (path, body) => request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  async function load() {
    const r = await request('/api/bit/day', { cache: 'no-store' });
    if (r?.ok === true) heard(r.today);
  }

  /** What the person did with it (POST /api/bit/day/did): the engine answers with how it stands. */
  async function did(what) {
    const r = await post('/api/bit/day/did', { what });
    if (r && 'today' in r) heard(r.today);
    return r || { ok: false };
  }

  /** A picture its button found, by the id the engine gave (server/search/): its address here, and it opened on the PC. */
  const picture = (id) => `${SERVER}/search/thumb?id=${encodeURIComponent(id)}`;
  const openPicture = (id) => post('/search/open', { id });

  /** Its words on this page, or null. */
  function words() {
    return window.BitDayWords?.words(now(), {
      t, locale: t('locale'),
      fahrenheit: window.CustomWidgetHostSays?.hwTempUnit() === 'f', remote: !!window.__xenonRemote,
      appName: prettyAppName,
    }) || null;
  }

  /** The pocket showed it: read, on every screen. */
  function read() {
    if (!now() || today.open) return;
    today = { ...today, open: true };
    did('open');
  }

  window.BitDay = Object.freeze({ heard, now, did, words, read, picture, openPicture });
  load();
})();

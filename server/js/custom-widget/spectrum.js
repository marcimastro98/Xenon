// The `audioSpectrum` stream: each widget hears the whole PC, or the one app it asked for with a
// `spectrum` message. The engine listens only while a page says that a widget on screen wants it
// (POST /sdk/spectrum), so this says it when something changes and again while it lasts.
(() => {
  'use strict';

  const STREAM = 'audioSpectrum';
  const SAY_EVERY_MS = 10000;
  const APP_MAX = 64;
  // http on a phone has no crypto.randomUUID.
  const PAGE = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

  /** @type {{ frames: Map<any, any>, hears: (entry: any) => boolean, api: Function, post: Function } | null} */
  let host = null;
  let said = '';
  let timer = null;
  const lastOf = new Map();   // source → its last reading, for a widget that comes to it later

  const sourceOf = (entry) => (typeof entry.spectrumApp === 'string' ? entry.spectrumApp : '');
  // A background frame draws nothing, so it never keeps the listening on.
  const listening = (entry) => entry.ready && !entry.service && !document.hidden && entry.spectrumOff !== true && host.hears(entry);

  function wanted() {
    const out = new Set();
    for (const [, entry] of host.frames) if (listening(entry)) out.add(sourceOf(entry));
    return [...out].sort();
  }

  async function say(sources) {
    try {
      const answer = await host.api('/sdk/spectrum', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ page: PAGE, sources }),
      });
      // What was said before this page asked; anything heard since is newer.
      for (const reading of answer?.last || []) if (!lastOf.has(reading.app)) deliver(reading);
    } catch { said = ''; /* the next round says it again */ }
  }

  // A widget that starts listening, or comes back on screen, gets the last reading: after a state
  // or a silence no other comes.
  function catchUp(entry) {
    const source = listening(entry) ? sourceOf(entry) : null;
    if (source === entry.spectrumHears) return;
    entry.spectrumHears = source;
    const last = lastOf.get(source);
    if (last) host.post(entry, { type: 'data', stream: STREAM, data: last });
  }

  /** A frame that just said hello: a page loaded again knows nothing. */
  function start(entry) {
    entry.spectrumHears = null;
    sync();
  }

  function sync(again) {
    if (!host) return;
    const sources = wanted();
    const key = JSON.stringify(sources);
    if (sources.length && !timer) timer = setInterval(() => sync(true), SAY_EVERY_MS);
    if (!sources.length && timer) { clearInterval(timer); timer = null; }
    for (const source of lastOf.keys()) if (!sources.includes(source)) lastOf.delete(source);
    for (const [, entry] of host.frames) catchUp(entry);
    if (key === said || (!sources.length && !said)) { if (again === true && sources.length) say(sources); return; }
    said = sources.length ? key : '';
    say(sources);
  }

  /** What a widget asks: `{ app: 'spotify' }`, `{ app: '' }` for the whole PC, `{ on: false }` to stop. */
  function ask(entry, grant, msg) {
    if (!grant.streams.includes(STREAM)) return;
    if (typeof msg.app === 'string') entry.spectrumApp = msg.app.trim().toLowerCase().replace(/\.exe$/, '').slice(0, APP_MAX);
    entry.spectrumOff = msg.on === false;
    start(entry);
  }

  function deliver(reading) {
    if (!host || !reading || typeof reading.app !== 'string') return;
    lastOf.set(reading.app, reading);
    for (const [, entry] of host.frames) {
      if (listening(entry) && sourceOf(entry) === reading.app) host.post(entry, { type: 'data', stream: STREAM, data: reading });
    }
  }

  window.CustomWidgetSpectrum = { use: (h) => { host = h; }, sync, start, ask, deliver };
})();

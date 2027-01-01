'use strict';
// Who is looking at the spectrum: each page says what its widgets on screen listen to and says it
// again while they are there. A page that stops saying it (closed, asleep, off the network) is
// forgotten, and with nobody left the program stops. No setting of its own: the permission the person
// gave the widget is the consent, so safe mode, a pause or a removed permission stop it too.

const { broadcastSSE } = require('../http/sse-clients.js');
const { sdkStreamGranted } = require('../widget-sdk/grants.js');
const { CAPTURE_EXE } = require('../screens/capture-exe.js');
const { createSpectrumListener } = require('./spectrum-listener.js');

const STREAM = 'audioSpectrum';
const KEEP_MS = 30000;
const CHECK_MS = 5000;
const MAX_PAGES = 16;
const MAX_SOURCES = 4;
const APP_NAME = /^\P{Cc}{0,64}$/u;
const PAGE_ID = /^[a-z0-9-]{8,40}$/i;

/** @param {{ listener: { listenTo(s: string[]): void, stop(): void, lastOf(app: string): object | undefined }, granted: () => boolean, now?: () => number }} deps */
function createSpectrumWatch({ listener, granted, now = Date.now }) {
  /** @type {Map<string, { sources: string[], until: number }>} */
  const pages = new Map();
  let timer = null;

  function refresh() {
    for (const [id, p] of pages) if (p.until <= now()) pages.delete(id);
    const wanted = granted() ? [...new Set([...pages.values()].flatMap((p) => p.sources))].slice(0, MAX_SOURCES) : [];
    listener.listenTo(wanted);
    if (pages.size && !timer) { timer = setInterval(refresh, CHECK_MS); timer.unref?.(); }
    if (!pages.size && timer) { clearInterval(timer); timer = null; }
    return wanted;
  }

  /** @param {unknown} page @param {unknown} sources */
  function watch(page, sources) {
    if (typeof page !== 'string' || !PAGE_ID.test(page) || !Array.isArray(sources)) return { ok: false, error: 'bad_request' };
    if (!granted()) { refresh(); return { ok: false, error: 'not_granted' }; }
    const names = [...new Set(sources.filter((s) => typeof s === 'string').map((s) => s.trim().toLowerCase().replace(/\.exe$/, '')))]
      .filter((s) => APP_NAME.test(s)).slice(0, MAX_SOURCES);
    if (!names.length) pages.delete(page);
    else if (!pages.has(page) && pages.size >= MAX_PAGES) return { ok: false, error: 'busy' };
    else pages.set(page, { sources: names, until: now() + KEEP_MS });
    const heard = refresh();
    const mine = names.filter((s) => heard.includes(s));
    return { ok: true, sources: mine, last: mine.map((s) => listener.lastOf(s)).filter(Boolean) };
  }

  function stop() {
    pages.clear();
    clearInterval(timer);
    timer = null;
    listener.stop();
  }

  return { watch, refresh, stop };
}

const spectrumWatch = createSpectrumWatch({
  listener: createSpectrumListener({ exe: CAPTURE_EXE, onReading: (reading) => broadcastSSE('audiospectrum', reading) }),
  granted: () => sdkStreamGranted(STREAM),
});

module.exports = { createSpectrumWatch, spectrumWatch, KEEP_MS, MAX_SOURCES };

// The site's pump screen (docs/pump-live/, built by tools/site-kits.mjs): the app's own face page,
// with this file standing in for Xenon. It answers the few addresses the page asks
// (pump-screen/handlers.js: /pump/hello, /pump, /pump/colors, /weather) and plays the event stream
// with invented readings and an invented song, so the faces draw exactly as on a pump. Nothing
// leaves the page: any other address gets a refusal. The page that frames it (docs/pump-lights.js,
// same origin only) picks the moment, the style and the visitor's own look (colours, a line, a
// picture of theirs that stays in the browser), and hears the ring's colours back.
// Runs after the faces' scripts and before pump-face.js.
(() => {
  'use strict';

  // The face's words in the site's languages: tools/site-kits.mjs writes them in from
  // server/pump-screen/strings.js, as the app puts them in the page it serves.
  /** @type {Record<string, Record<string, string>>} */
  const WORDS = /* words */ {};
  const SCREEN = 'pump';
  const RUN = 'site';
  const SYSTEM_EVERY_MS = 2000;
  const query = new URLSearchParams(location.search);
  const lang = Object.hasOwn(WORDS, query.get('lang')) ? query.get('lang') : 'en';
  const prefs = { accent: '#6ee787', lang, tempUnit: 'c', hwTempUnit: 'c', clockFormat: 'auto' };
  const UPLOAD = (name) => '/uploads/' + name;
  const Faces = window.PumpFaces;

  // What each moment shows, in three of the ways a person can set it up: each screen on the
  // page takes one (?look=0..2), so no two look alike.
  const MOMENTS = Object.freeze({
    game: { why: 'game', looks: [
      { face: 'game', readings: ['fps', 'gpuTemp', 'cpuTemp'] },
      { face: 'game', readings: ['fps', 'gpu', 'gpuTemp'] },
      { face: 'game', readings: ['fps', 'cpuTemp'] }] },
    music: { why: 'music', looks: [
      { face: 'music', style: 'cover' }, { face: 'music', style: 'vinyl' }, { face: 'music', style: 'pulse' }] },
    clock: { why: 'base', looks: [
      { face: 'clock', style: 'analog' }, { face: 'clock', style: 'digital' }, { face: 'clock', style: 'digital', seconds: true }] },
    picture: { why: 'base', looks: [
      { face: 'picture', items: ['art:aurora'] }, { face: 'picture', items: ['art:ember'] }, { face: 'picture', items: ['art:orbit'] }] },
  });
  const STYLES = Object.freeze(['xenon', 'gauge']);
  const look = Math.min(2, Math.max(0, Number.parseInt(query.get('look') || '0', 10) || 0));

  // The visitor's own: a set of colours, a line of words, and a picture read in their browser
  // (never sent anywhere), which the picture face takes under an /uploads/ name of its own.
  const OWN_PICTURE = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/;
  const OWN_PICTURE_MAX = 8 * 1024 * 1024;
  const own = { colors: 'live', text: '', picture: '', name: '' };
  let pictures = 0;
  const Kit = window.PumpFaceKit;
  const safeImage = Kit.safeImage;
  Kit.safeImage = (url) => (own.name && url === own.name ? own.picture : safeImage(url));

  const settings = window.PumpModel.screenFor({ v: 2, screens: {} }, SCREEN);
  // Invented messages: show their words, as a person who turned the text on sees them.
  settings.alerts.hideText = false;
  let moment = Object.hasOwn(MOMENTS, query.get('show')) ? query.get('show') : 'game';
  function showOf() {
    const base = MOMENTS[moment].looks[look];
    const mine = moment === 'picture' && own.name ? { items: [own.name] } : {};
    return Faces.normalizeFace({ ...base, ...mine, colors: own.colors, text: own.text });
  }
  const nowOf = () => ({ show: showOf(), why: MOMENTS[moment].why });

  // ── Invented readings and song ────────────────────────────────────────
  const started = Date.now();
  const wave = (period, phase = 0) => Math.sin(((Date.now() - started) / period + phase) * Math.PI * 2);
  const systemNow = () => ({
    cpu: Math.round(38 + 7 * wave(9000)), gpu: Math.round(91 + 5 * wave(7000, 0.3)),
    cpuTemp: Math.round(62 + 4 * wave(13000)), gpuTemp: Math.round(71 + 3 * wave(11000, 0.5)),
    memory: { percent: 54 }, vramUsed: 9200, vramTotal: 16384,
    fps: Math.round(152 + 9 * wave(5000, 0.2)), power: { total: Math.round(318 + 22 * wave(8000)) },
    cpuClockMHz: 5120, gpuClockMHz: 2655, liquidTemp: 36.4,
  });
  const SONG_S = 214;
  const mediaNow = () => ({
    title: 'Long Way to the Coast', artist: 'The Paper Lanterns', album: 'Night Roads',
    playbackStatus: 'Playing', active: true, duration: SONG_S,
    positionMs: (83000 + Date.now() - started) % (SONG_S * 1000), thumbnail: UPLOAD('pump-demo-cover.png'),
  });
  const WEATHER = { ok: true, code: 116, tempC: 14, condition: '' };
  const NOTE = { app: 'Discord', title: '#raid-night', body: 'Starting in five, bring snacks.' };

  // ── The event stream ──────────────────────────────────────────────────
  const streams = new Set();
  class SiteSource {
    constructor(url) {
      this.url = String(url);
      this.readyState = SiteSource.CONNECTING;
      this.handlers = new Map();
      if (new URL(this.url, location.href).pathname === '/sse') streams.add(this);
      setTimeout(() => {
        if (this.readyState === SiteSource.CLOSED) return;
        this.readyState = SiteSource.OPEN;
        this.emit('open');
        if (streams.has(this)) { this.emit('system', systemNow()); this.emit('media', mediaNow()); }
      }, 0);
    }
    addEventListener(name, fn) {
      if (!this.handlers.has(name)) this.handlers.set(name, new Set());
      this.handlers.get(name).add(fn);
    }
    removeEventListener(name, fn) { this.handlers.get(name)?.delete(fn); }
    close() { this.readyState = SiteSource.CLOSED; streams.delete(this); }
    emit(name, data) {
      const event = data === undefined ? { type: name } : { type: name, data: JSON.stringify(data) };
      for (const fn of this.handlers.get(name) || []) fn(event);
    }
  }
  Object.assign(SiteSource, { CONNECTING: 0, OPEN: 1, CLOSED: 2 });
  window.EventSource = SiteSource;
  const broadcast = (name, data) => { for (const s of streams) s.emit(name, data); };

  let playing = true;
  setInterval(() => {
    if (!playing || document.hidden) return;
    broadcast('system', systemNow());
    broadcast('media', mediaNow());
  }, SYSTEM_EVERY_MS);

  // ── The addresses the page asks ───────────────────────────────────────
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const view = () => ({ ok: true, screens: { [SCREEN]: settings }, now: { [SCREEN]: nowOf() }, prefs, run: RUN });

  function tellRing(body) {
    const ring = body && typeof body === 'object' ? body : {};
    const effect = Faces.ringEffect(settings.leds, showOf(), settings.style);
    parent.postMessage({ type: 'xenon-pump-ring', colors: ring.colors || null, level: ring.level ?? null, effect }, location.origin);
  }

  const routes = {
    'POST /pump/hello': () => reply({ ok: true, screen: SCREEN, settings, now: nowOf(), run: RUN }),
    'GET /pump': () => reply(view()),
    'POST /pump/colors': (init) => { tellRing(JSON.parse(init.body || '{}')); return reply({ ok: true }); },
    'GET /weather': () => reply(WEATHER),
  };
  const ownFetch = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    const route = routes[`${String(init.method || 'GET').toUpperCase()} ${url.pathname}`];
    if (url.origin === location.origin && route) return route(init);
    // The pictures this page shows are its own files; nothing else is fetched.
    if (url.origin === location.origin && url.pathname.startsWith('/uploads/pump-demo-')) return ownFetch(url.href, init);
    return reply({ ok: false, error: 'site_demo' }, 404);
  };

  // The face's words, as the app puts them in the page it serves (handlers.js page()).
  const words = document.createElement('script');
  words.type = 'application/json';
  words.id = 'pump-strings';
  words.textContent = JSON.stringify({ words: WORDS[lang], prefs, run: RUN });
  document.body.append(words);

  // ── What the framing page asks ────────────────────────────────────────
  const showNow = () => broadcast('pump', { now: { [SCREEN]: nowOf() } });
  const ASKS = {
    show(v) {
      if (!Object.hasOwn(MOMENTS, v)) return;
      moment = v;
      showNow();
    },
    colors(v) {
      if (!Faces.COLOR_SETS.includes(v)) return;
      own.colors = v;
      showNow();
    },
    text(v) {
      if (typeof v !== 'string') return;
      own.text = v;
      showNow();
    },
    picture(v) {
      if (typeof v !== 'string' || v.length > OWN_PICTURE_MAX || !OWN_PICTURE.test(v)) return;
      pictures += 1;
      own.picture = v;
      own.name = UPLOAD(`pump-demo-yours-${pictures}.png`);
      moment = 'picture';
      showNow();
    },
    style(v) {
      if (!STYLES.includes(v)) return;
      settings.style = v;
      broadcast('pump', { changed: true });
    },
    message() { broadcast('windows_notification', NOTE); },
    play(v) { playing = v === true; },
  };
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== parent || e.data?.type !== 'xenon-pump') return;
    const ask = ASKS[e.data.ask];
    if (ask) ask(e.data.value);
  });
})();

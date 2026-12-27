'use strict';
// The static browser demo's engine. Loaded FIRST — before shared/src/constants.js
// and therefore before every one of the dashboard's ~115 scripts — because
// settings.js reads localStorage synchronously at script-evaluation time and
// several modules probe location.hash on their way up.
//
// Why four global shims instead of patching call sites: server/index.html carries
// ~200 inline onclick= handlers that resolve against global scope and 22 modules
// capture `const api = apiJson` at evaluation time, so neither can be gated
// individually. But apiJson IS fetch, so shimming fetch covers apiJson, all its
// aliases and every raw fetch() in one move. EventSource, WebSocket and
// sendBeacon are the three paths that bypass fetch entirely.
//
// The ONLY source file the build patches is server/js/state.js (its `SERVER`
// const is not reachable from script scope). Everything else here is an override.
(function () {
  const D = window.__XD__;
  const BUILD = '__BUILD__';
  const VERSION = '__V__';
  // A running timer started some minutes before the demo opened (data.js keeps it as data).
  for (const t of D.timers) if (t.status === 'running') t.startedAt = Date.now();

  // ── 1. Park the fragment ──────────────────────────────────────────────────
  // Read it, remember it, and REMOVE it before anything else looks. Two things
  // depend on that: edge-preview.js tests `hash.indexOf('edge') >= 0`, so a
  // preset code containing "edge" anywhere would silently boot the demo into the
  // 2560x720 letterbox; and preset-share.js's own checkHash() would race us for
  // a #preset= code.
  try {
    const m = /[#&?](try|preset)=([A-Za-z0-9_\-]+)/.exec(location.hash || '');
    if (m) {
      window.__XENON_DEMO_PRESET__ = { mode: m[1], value: m[2] };
      history.replaceState(null, '', location.pathname + location.search);
    }
  } catch { /* fragment stays; worst case is a cosmetic letterbox */ }

  // ── 1b. The Maker's preview ───────────────────────────────────────────────
  // xenon-app.com/maker opens this demo in a frame with ?maker to show the
  // widget being edited (demo/maker.js), only ever from a parent on this same
  // origin. That visit must not touch the visitor's own demo, so the dashboard
  // gets an in-memory localStorage: every script reads the global, so swapping
  // it here, before any of them runs, isolates all its call sites at once. If
  // the swap fails the channel stays off rather than writing to the real one.
  try {
    const fromMaker = /[?&]maker(?:[=&]|$)/.test(location.search)
      && window.parent !== window && window.parent.location.origin === location.origin;
    if (fromMaker) {
      const real = window.localStorage;
      const mem = new Map();
      // The site's language and theme still apply, read once, never written back.
      for (const k of ['xenon.site.lang', 'xenon.site.theme']) {
        const v = real.getItem(k);
        if (v !== null) mem.set(k, v);
      }
      // The Maker's own language, when it says one, wins for this visit.
      const makerLang = new URLSearchParams(location.search).get('lang');
      if (makerLang && /^[a-z]{2}$/.test(makerLang)) mem.set('xenon.site.lang', makerLang);
      // A preview shows the creation at once: no boot splash (js/first-run/boot-splash.js).
      mem.set('xeneonedge.bootLook.v1', '{"off":true}');
      const store = {
        getItem: (k) => (mem.has(String(k)) ? mem.get(String(k)) : null),
        setItem: (k, v) => { mem.set(String(k), String(v)); },
        removeItem: (k) => { mem.delete(String(k)); },
        clear: () => { mem.clear(); },
        key: (i) => [...mem.keys()][i] ?? null,
        get length() { return mem.size; },
      };
      Object.defineProperty(window, 'localStorage', { value: store, configurable: true });
      if (window.localStorage === store) window.__XENON_DEMO_MAKER__ = { packages: [] };
    }
  } catch { /* not from the Maker, or no swap: a normal demo visit */ }

  // ── 2. Seed the settings mirror ───────────────────────────────────────────
  const SETTINGS_KEY = 'xeneonedge.settings.v1';
  const SEED_KEY = 'xenon.demo.seed';
  let settings = null;
  try {
    if (localStorage.getItem(SEED_KEY) !== BUILD) {
      const seed = Object.assign({}, D.settings);
      // Follow the site's language so a visitor arriving from a Japanese catalog
      // page gets a Japanese dashboard. i18n.js reads its own `uiLang` key, so
      // both have to be written or the two disagree on the first paint; with
      // neither set the app auto-detects from the browser, which is the right
      // default for a demo whose whole point is global reach.
      const siteLang = localStorage.getItem('xenon.site.lang');
      if (siteLang) { seed.language = siteLang; localStorage.setItem('uiLang', siteLang); }
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(seed));
      localStorage.setItem(SEED_KEY, BUILD);
    }
    settings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
  } catch { settings = Object.assign({}, D.settings); }
  let settingsRev = 1;

  // ── 3. The simulator ──────────────────────────────────────────────────────
  // Deterministic, never Math.random() per tick: raw noise reads as broken
  // hardware. Layered sinusoids over elapsed time, plus a seeded spike envelope,
  // plus first-order lag on the temperatures so they look thermal instead of
  // twitchy. That lag is the detail that sells it.
  const T0 = Date.now();
  // seedGraphs() rewinds the clock to replay the minutes before the page opened.
  let rewindMs = 0;
  const el = () => Date.now() - T0 - rewindMs;
  const wob = (t, base, amp, period, phase) => base + amp * Math.sin(2 * Math.PI * (t / period) + phase);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  function seeded(n) {           // mulberry32, one draw per integer
    let s = (n * 0x6D2B79F5) | 0;
    s = (s + 0x6D2B79F5) | 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  }
  // Smooth noise: a sensor wanders, where a sine wave reads as a demo. Between -1 and 1.
  function drift(t, period, seed) {
    const i = Math.floor(t / period);
    const f = t / period - i;
    const a = seeded(i * 31 + seed);
    const b = seeded((i + 1) * 31 + seed);
    return (a + (b - a) * f * f * (3 - 2 * f)) * 2 - 1;
  }
  // A ~6 s burst roughly every 40 s, its size fixed per window so replays match.
  function spike(t) {
    const win = Math.floor(t / 40000);
    const into = t - win * 40000;
    if (into > 6000) return 0;
    const shape = Math.sin(Math.PI * (into / 6000));
    return shape * (18 + seeded(win) * 42);
  }

  const sim = {
    cpuTemp: 50, gpuTemp: 60,
    micMuted: false,
    speakerVolume: D.audio.speaker.volume,
    speakerMuted: false,
    micVolume: D.audio.mic.volume,
    track: 0, position: 0, playing: true, lastTick: Date.now(),
    bootAt: new Date(T0 - (4 * 3600 + 37 * 60) * 1000).toISOString(),
  };

  function cpuLoad() {
    const t = el();
    return clamp(34 + drift(t, 15000, 1) * 10 + drift(t, 3100, 2) * 4 + spike(t), 2, 97);
  }
  function gpuLoad() {
    const t = el() - 4000;            // trails the CPU
    return clamp(68 + drift(t, 18000, 3) * 9 + drift(t, 4700, 4) * 5 + spike(t) * 0.4, 1, 98);
  }
  function stepTemps(dtMs) {
    const k = Math.min(0.35, dtMs / 3000);
    sim.cpuTemp += ((38 + cpuLoad() * 0.42) - sim.cpuTemp) * k;
    sim.gpuTemp += ((36 + gpuLoad() * 0.38) - sim.gpuTemp) * k;
  }
  function stepMedia() {
    const now = Date.now();
    const dt = Math.max(0, (now - sim.lastTick) / 1000);
    sim.lastTick = now;
    if (!sim.playing) return;
    sim.position += dt;
    const cur = D.playlist[sim.track];
    if (sim.position >= cur.duration) { sim.position = 0; sim.track = (sim.track + 1) % D.playlist.length; }
  }

  function systemPayload() {
    const cpu = cpuLoad();
    const ramPct = clamp(47 + drift(el(), 40000, 5) * 3, 20, 92);
    const total = D.system.memoryTotal;
    return {
      hostname: D.system.hostname,
      uptime: Math.floor((Date.now() - new Date(sim.bootAt).getTime()) / 1000),
      cpu: Math.round(cpu),
      cpuName: D.system.cpuName,
      cpuTemp: Math.round(sim.cpuTemp),
      memory: { used: Math.round(total * ramPct / 100), total, percent: Math.round(ramPct) },
      ramDetail: D.system.ramDetail,
      gpu: Math.round(gpuLoad()),
      gpuName: D.system.gpuName,
      gpuTemp: Math.round(sim.gpuTemp),
      vramUsed: Math.round(D.system.vramTotal * clamp(wob(el(), 0.44, 0.09, 33000, 1.1), 0.08, 0.95)),
      vramTotal: D.system.vramTotal,
      disks: D.system.disks.map((d) => Object.assign({}, d, {
        free: d.total - d.used, percent: Math.round(d.used / d.total * 100),
      })),
      fans: D.system.fans.map((f) => Object.assign({}, f, {
        rpm: Math.round(f.rpm + cpu * 6 + wob(el(), 0, 25, 9000, 0)),
      })),
    };
  }
  function mediaPayload() {
    stepMedia();
    const tr = D.playlist[sim.track];
    return {
      active: true, app: 'Spotify', title: tr.title, artist: tr.artist, album: tr.album,
      thumbnail: tr.thumbnail, playbackStatus: sim.playing ? 'Playing' : 'Paused',
      position: Math.round(sim.position), duration: tr.duration,
    };
  }
  function audioPayload() {
    return {
      speaker: Object.assign({}, D.audio.speaker, { volume: sim.speakerVolume, muted: sim.speakerMuted }),
      mic: Object.assign({}, D.audio.mic, { volume: sim.micVolume, muted: sim.micMuted }),
      speakerApps: D.audio.speakerApps, micApps: D.audio.micApps,
    };
  }
  function networkPayload() {
    const t = el();
    return {
      downloadBps: Math.max(0, Math.round(D.network.downloadBps * clamp(1 + drift(t, 8000, 12) * 0.7 + drift(t, 2300, 13) * 0.2 + spike(t) / 90, 0.02, 3))),
      uploadBps: Math.max(0, Math.round(D.network.uploadBps * clamp(1 + drift(t, 9400, 14) * 0.6, 0.05, 2.4))),
      ping: Math.round(clamp(12 + drift(t, 11000, 6) * 3 + drift(t, 2900, 7) * 2, 4, 40)),
      latency: Math.round(clamp(9 + drift(t, 13000, 8) * 2 + drift(t, 3300, 9) * 1.5, 2, 30)),
      // The fake PC is playing Cyberfall, the game Bit talks about in the chat.
      fps: Math.round(clamp(144 + drift(t, 9000, 10) * 7 + drift(t, 2700, 11) * 3, 30, 240)),
    };
  }
  function statusPayload() {
    return {
      muted: sim.micMuted, gaming: false, activity: 'other', process: 'explorer.exe',
      gameRunning: false, gameProcess: '', idleSec: 12, bootAt: sim.bootAt,
      // Constant, so main.js's version fence never triggers a reload loop.
      version: VERSION,
    };
  }

  // ── 4. The route table ────────────────────────────────────────────────────
  // Three tiers. The default tier is what makes it safe to mock ~28 endpoints
  // instead of the ~116 the client can call.
  const ok = (body) => ({ status: 200, body: Object.assign({ ok: true }, body) });

  // Tier B — anything that would touch a real PC. Answered with a refusal AND a
  // toast, because a silently dead button is worse than an honest "not here".
  const BLOCKED = [
    '/actions/run', '/actions/perf', '/disk/scan', '/disk/clean', '/disk/scan/cancel',
    '/disk/clean/cancel', '/api/disk/advisor', '/windows/launch', '/windows/focus', '/windows/close',
    '/system/enable-sensors', '/api/performance/plan', '/api/performance/powerplan',
    '/update/prepare', '/update/apply', '/sdk/install', '/icon-pack', '/sound-pack',
    '/search/open', '/search/reveal', '/spotlight/claimed', '/lock',
    '/api/community/rate', '/api/community/redeem', '/api/screenshot', '/api/screenshot/monitor',
    '/api/devclean/run', '/api/devclean/compact', '/api/features/devclean/unlock', '/api/features/lyrics/unlock', '/api/features/lyrics/trial',
    '/api/community/trial/check', '/api/community/trial/tried',
    '/api/claude/history/delete',
  ];
  const blockedPrefixes = ['/api/ai/', '/api/mcp/', '/api/stt/', '/remote/', '/api/lighting/set', '/deck/press'];

  // Reads the app makes on its own while it starts, under a blocked prefix.
  // Answered quietly: the "runs on your PC" toast is for something the visitor
  // pressed, never for opening the page.
  const QUIET_READS = {
    '/remote/status': () => ok({ ready: false, installed: false, blocked: false, connectedClients: [] }),
    '/api/ai/memory': () => ok({ facts: [] }),
    // Settings lists the local models when it opens: the demo has none.
    '/api/ai/models': () => ok({ models: [] }),
    // The Sparks chip reads the balance on start: the demo has no code, so no balance.
    '/api/ai/xenon/balance': () => ok({ ok: false, error: 'no_code' }),
    '/api/mcp/dev/clients': () => ok({ ok: true, clients: [] }),
    '/api/mcp/dev/pairs': () => ok({ ok: true, pairs: [] }),
  };

  let lastToastAt = 0;
  function refuse() {
    const now = Date.now();
    // The highest-intent moment in the demo: the visitor just tried to do
    // something real. demo.js turns this into the conversion sheet, once.
    try { window.dispatchEvent(new CustomEvent('xenon:demo-blocked')); } catch { /* ignore */ }
    if (now - lastToastAt > 4000 && window.XenonToast) {
      lastToastAt = now;
      const tr = (k, fb) => (typeof window.t === 'function' && window.t(k) !== k) ? window.t(k) : fb;
      window.XenonToast.show({
        type: 'notification', kicker: 'Demo',
        title: tr('demo_blocked_title', 'This one runs on your PC'),
        message: tr('demo_blocked_msg', 'Not available in the browser demo. Get Xenon free at xenon-app.com'),
        duration: 7000,
      });
    }
    return { status: 200, body: { ok: false, error: 'demo', demo: true } };
  }

  const seenUnmocked = new Set();
  const realFetch = window.fetch.bind(window);

  async function passthroughJson(path) {
    try {
      const r = await realFetch(path, { cache: 'no-store' });
      return r.ok ? await r.json() : null;
    } catch { return null; }
  }
  async function passthroughText(path) {
    try {
      const r = await realFetch(path, { cache: 'no-store' });
      return r.ok ? await r.text() : null;
    } catch { return null; }
  }

  async function route(url, init) {
    const p = url.pathname;
    const method = ((init && init.method) || 'GET').toUpperCase();
    const q = url.searchParams;

    if (method === 'GET' && Object.hasOwn(QUIET_READS, p)) return QUIET_READS[p]();
    if (BLOCKED.includes(p) || blockedPrefixes.some((pre) => p.startsWith(pre))) return refuse();

    switch (p) {
      case '/settings':
        if (method === 'POST') {
          // Mirror the write so a re-read is consistent. The localStorage copy is
          // written by the app itself (saveLocalHubSettings), untouched here.
          try {
            const body = JSON.parse((init && init.body) || '{}');
            if (body && body.settings) settings = body.settings;
          } catch { /* keep the previous blob */ }
          return ok({ rev: ++settingsRev });
        }
        // THE keystone. Answering this on the FIRST try sets
        // _hubHydratedFromServer, which stops the 4 s retry loop, unparks every
        // server-bound save, and lets the first-run question run: it only ever
        // starts from the hydrate success path.
        return ok({ settings: Object.assign({}, settings, { rev: settingsRev }) });

      case '/status': return { status: 200, body: statusPayload() };
      case '/system': return { status: 200, body: systemPayload() };
      case '/audio': return { status: 200, body: audioPayload() };
      case '/media': return { status: 200, body: mediaPayload() };
      case '/network': return { status: 200, body: networkPayload() };
      case '/weather': return { status: 200, body: D.weather };
      case '/version': return ok({ version: VERSION });

      // Live controls. Deliberately NOT blocked: there is no PC to affect, and
      // "I pressed pause and it actually paused" is the moment the demo earns
      // its trust.
      case '/toggle':
        sim.micMuted = !sim.micMuted;
        push('status', statusPayload());
        return { status: 200, body: { muted: sim.micMuted } };
      case '/mic/volume':
        sim.micVolume = clamp(parseInt(q.get('v') || q.get('value'), 10) || sim.micVolume, 0, 100);
        push('audio', audioPayload());
        return ok({});
      case '/volume/set':
        sim.speakerVolume = clamp(parseInt(q.get('v') || q.get('value'), 10) || sim.speakerVolume, 0, 100);
        push('audio', audioPayload());
        return ok({});
      case '/speaker/mute':
        sim.speakerMuted = !sim.speakerMuted;
        push('audio', audioPayload());
        return ok({});
      case '/media/playpause':
        sim.playing = !sim.playing; stepMedia(); push('media', mediaPayload()); return ok({});
      case '/media/next':
        sim.track = (sim.track + 1) % D.playlist.length; sim.position = 0; push('media', mediaPayload()); return ok({});
      case '/media/previous': case '/media/prev':
        sim.track = (sim.track + D.playlist.length - 1) % D.playlist.length; sim.position = 0;
        push('media', mediaPayload()); return ok({});

      // The demo playlist is invented, so LRCLIB really has nothing for it.
      case '/api/lyrics': return ok({ state: 'none', key: '', title: D.playlist[sim.track].title, source: 'LRCLIB' });

      case '/notes/list': return ok(D.notes);
      case '/notes/save': return ok({ rev: ++D.notes.rev });
      case '/tasks': return ok({ tasks: D.tasks });
      case '/deck/states-now': return ok({ states: D.deckStates });
      case '/events': return ok({ events: D.events });
      case '/external-events': return ok({ events: [] });
      case '/api/timers': return ok({ timers: D.timers });
      case '/api/battery': return ok(D.battery);
      case '/api/stocks': return ok({ quotes: D.stocks });
      case '/api/news': return ok({ items: D.news });
      // The Calcio tile: fixtures + the identity map on the seed, the table and
      // the headlines on their own tabs (the app fetches those on demand too).
      case '/api/football': return ok({
        teams: D.football.teams, favorites: D.football.favorites, info: D.football.info,
        live: D.football.live, tile: D.football.tile, refreshedAt: Date.now(),
      });
      case '/api/football/standings': return ok(D.football.standings);
      case '/api/football/news': return ok({ items: D.football.news, refreshedAt: Date.now() });
      case '/api/football/search': return ok({ results: [] });
      case '/api/gamemode/status': return ok({ gaming: false });
      case '/api/native/status': return ok({ installed: true }); // a website installs nothing: no offer of the native app (js/native-bridge.js)
      // Paired-device access, honestly off: the demo IS a browser tab on the
      // public site, so there is no PC to pair with and no LAN address to show.
      // Mocked rather than left to the Tier C default so the panel renders its
      // real off-state instead of an error nobody can act on.
      case '/api/remote-access/status':
        return ok({ enabled: false, port: 3030, addresses: [], devices: [], maxDevices: 16, pairing: null });
      // The Maker's preview lists the widget being edited (demo/maker.js).
      case '/sdk/widgets':
        return ok({ packages: window.__XENON_DEMO_MAKER__ ? window.__XENON_DEMO_MAKER__.packages.slice() : [] });
      // An empty Deck store is a real, valid store: the widget renders its own
      // "add a key" empty state rather than an error, and the editor works.
      // Inventing keys here would mean carrying deck.json's schema in this file.
      case '/deck-config':
        return method === 'POST'
          ? ok({ rev: 1, configs: {}, instanceRevs: {} })
          : ok({ configs: {}, rev: 1, savedAt: null, instanceRevs: {}, presets: [], keyPresets: [] });
      // Empty on purpose: a "what's new in this version" modal makes no sense
      // over an install the visitor does not have.
      case '/whatsnew': return ok({ id: '', items: [] });
      case '/actions/catalog': return ok({ actions: [], capabilities: { fanControl: false } });   // no fans in a browser: Fans leaves the rail
      case '/index/status': return ok({ ready: false, building: false, count: 0 });
      case '/update/check': case '/update/self-status':
        return ok({ current: VERSION, latest: VERSION, updateAvailable: false });

      // The in-app Store, served from the site's OWN catalog files. Two proxy
      // routes and the whole storefront works: browse the real catalog, import a
      // real theme, watch it apply. Best moment in the demo, cheapest to build.
      case '/api/community/catalog': {
        const cat = await passthroughJson('../community/catalog.json');
        if (!cat) return ok({ entries: [] });
        // The server's rule: a pulled or expired entry is not in the Store.
        const now = Date.now();
        const shown = (e) => e.active === true || (e.active !== false && !(Date.parse(e.activeFrom) > now) && !(Date.parse(e.activeUntil) < now));
        return ok({ ...cat, entries: (cat.entries || []).filter(shown) });
      }
      case '/api/community/code': {
        const id = String(q.get('id') || '');
        if (!/^[a-z0-9][a-z0-9_-]{0,60}$/.test(id)) return { status: 200, body: { ok: false, error: 'bad id' } };
        const code = await passthroughText('../community/codes/' + id + '.txt');
        return code ? ok({ code: code.trim() }) : { status: 200, body: { ok: false, error: 'missing' } };
      }
      case '/api/community/ratings': return ok({ ratings: {} });
      case '/api/community/installs': return ok({ installs: {} });
      case '/api/community/limited-status': return ok({ drops: {} });
      default: break;
    }

    // Tier C. HTTP 200 with ok:false, never a 404: dozens of call sites treat a
    // non-ok RESPONSE as a hard error and start a backoff loop, while {ok:false}
    // is the shape a disabled feature already returns. Each unique path is
    // logged once — that list is the deliverable of a QA pass.
    if (!seenUnmocked.has(p)) {
      seenUnmocked.add(p);
      console.info('[demo] unmocked', method, p);
    }
    return { status: 200, body: { ok: false, error: 'demo_unavailable' } };
  }

  // ── 5. fetch shim ─────────────────────────────────────────────────────────
  window.fetch = function (input, init) {
    let raw = '';
    if (typeof input === 'string') raw = input;
    else if (input && typeof input.url === 'string') raw = input.url;
    let url;
    try { url = new URL(raw, location.href); } catch { return realFetch(input, init); }
    // Fonts, the R2 asset host and the supporter-hub Worker are real.
    if (url.origin !== location.origin) return realFetch(input, init);
    // The demo's own assets and the site's static files are real too. The
    // leading ^ is load-bearing: an unanchored /community/ also matches inside
    // /api/community/catalog, which sent the in-app Store to the site's 404 page
    // instead of to its mock. Camera frames are pictures fetched as bytes: real.
    if (/^\/(demo|community|images|get|catalog|submit|create|api\/unifiprotect\/snapshot|api\/ha\/camera\/snapshot)\//.test(url.pathname)
      || /\.(js|css|png|jpe?g|webp|svg|gif|woff2?|json|txt|mp4|ico)$/i.test(url.pathname)) {
      return realFetch(input, init);
    }
    return route(url, init || {}).then((r) => new Response(JSON.stringify(r.body), {
      // A real Response matters: settings.js reads res.ok after res.arrayBuffer(),
      // and several call sites read res.status.
      status: r.status || 200,
      headers: { 'Content-Type': 'application/json' },
    }));
  };

  // ── 6. EventSource shim ───────────────────────────────────────────────────
  // It never errors and never reaches readyState CLOSED. That single property is
  // the entire mechanism that keeps main.js's polling fallback from ever
  // starting (it only fires on es.onerror with readyState === CLOSED).
  const streams = new Set();
  function push(type, obj) {
    streams.forEach((s) => s._emit(type, obj));
  }
  function DemoEventSource(url) {
    this.url = String(url);
    this.readyState = 0;
    this.withCredentials = false;
    this._handlers = Object.create(null);
    this.onopen = null; this.onmessage = null; this.onerror = null;
    streams.add(this);
    setTimeout(() => {
      this.readyState = 1;
      if (typeof this.onopen === 'function') this.onopen(new Event('open'));
      seed(this);
    }, 0);
  }
  DemoEventSource.prototype.addEventListener = function (type, fn) {
    (this._handlers[type] || (this._handlers[type] = [])).push(fn);
  };
  DemoEventSource.prototype.removeEventListener = function (type, fn) {
    const a = this._handlers[type];
    if (a) this._handlers[type] = a.filter((h) => h !== fn);
  };
  DemoEventSource.prototype._emit = function (type, obj) {
    if (this.readyState !== 1) return;
    const ev = new MessageEvent(type, { data: JSON.stringify(obj) });
    (this._handlers[type] || []).forEach((h) => { try { h(ev); } catch (e) { console.error(e); } });
    if (type === 'message' && typeof this.onmessage === 'function') this.onmessage(ev);
  };
  DemoEventSource.prototype.close = function () { this.readyState = 2; streams.delete(this); };
  DemoEventSource.CONNECTING = 0; DemoEventSource.OPEN = 1; DemoEventSource.CLOSED = 2;
  window.EventSource = DemoEventSource;

  // Seed order mirrors the real server exactly: system, media, audio, then
  // status LAST, because the status handler is what calls setOnline().
  function seed(s) {
    s._emit('system', systemPayload());
    s._emit('media', mediaPayload());
    s._emit('audio', audioPayload());
    s._emit('status', statusPayload());
    s._emit('notes', D.notes);
    s._emit('battery', D.battery);
    s._emit('stocks', { quotes: D.stocks });
    s._emit('news', { items: D.news });
    s._emit('football', { teams: D.football.teams, info: D.football.info, live: D.football.live, refreshedAt: Date.now() });
    s._emit('discord', D.discord);
    for (const name of ['homeassistant', 'wavelink', 'claude', 'obs']) s._emit(name, D[name]);
    s._emit('obs_preview', D.obsPreview);
    s._emit('timer_update', { timers: D.timers });
  }

  // Cadences mirror the real broadcaster so the UI's own change-detection behaves.
  let lastStatus = '';
  const SYSTEM_PUSH_MS = 2000;
  setInterval(() => { stepTemps(SYSTEM_PUSH_MS); push('system', systemPayload()); }, SYSTEM_PUSH_MS);
  setInterval(() => {
    const p = statusPayload();
    const key = JSON.stringify(p);
    if (key !== lastStatus) { lastStatus = key; push('status', p); }
  }, 3000);
  setInterval(() => push('audio', audioPayload()), 5000);
  setInterval(() => { if (sim.playing) push('media', mediaPayload()); }, 1000);

  // ── 7. WebSocket + sendBeacon ─────────────────────────────────────────────
  // Stuck at CONNECTING forever, deliberately: browser-tile.js and
  // second-screen-tile.js both early-return from ensureRelay() while
  // readyState is 0 or 1, so the first call is also the last — no reconnect
  // churn, no error spam.
  function DemoWebSocket(url) {
    this.url = String(url); this.readyState = 0; this.bufferedAmount = 0;
    this.onopen = null; this.onmessage = null; this.onerror = null; this.onclose = null;
  }
  DemoWebSocket.prototype.addEventListener = function () {};
  DemoWebSocket.prototype.removeEventListener = function () {};
  DemoWebSocket.prototype.send = function () {};
  DemoWebSocket.prototype.close = function () { this.readyState = 3; };
  DemoWebSocket.CONNECTING = 0; DemoWebSocket.OPEN = 1; DemoWebSocket.CLOSING = 2; DemoWebSocket.CLOSED = 3;
  window.WebSocket = DemoWebSocket;

  // Four call sites bypass fetch entirely (deck.js, settings.js x2, main.js) and
  // a beacon to a 404 reports nothing, so the failure would be invisible.
  if (navigator.sendBeacon) navigator.sendBeacon = function () { return true; };

  // ── 8. Splash ─────────────────────────────────────────────────────────────
  // 115 classic scripts execute serially; on a mid laptop that is seconds of
  // blank page. This is the highest-value 30 lines in the whole demo.
  // i18n.js is not loaded yet, so the line carries its own copy in the app's
  // languages, picked the way the dashboard will pick its own.
  const SPLASH_TEXT = {
    en: 'Loading the Xenon demo…',
    it: 'Caricamento della demo di Xenon…',
    es: 'Cargando la demo de Xenon…',
    fr: 'Chargement de la démo Xenon…',
    de: 'Xenon-Demo wird geladen…',
    pt: 'A carregar a demo do Xenon…',
    nl: 'Xenon-demo wordt geladen…',
    ru: 'Загрузка демо Xenon…',
    ja: 'Xenon デモを読み込んでいます…',
    ko: 'Xenon 데모를 불러오는 중…',
    zh: '正在加载 Xenon 演示…',
  };
  function splashLang() {
    const said = [];
    try { said.push(localStorage.getItem('uiLang'), localStorage.getItem('xenon.site.lang')); } catch { /* none */ }
    for (const l of navigator.languages || [navigator.language]) said.push(l);
    for (const l of said) {
      const code = String(l || '').slice(0, 2).toLowerCase();
      if (SPLASH_TEXT[code]) return code;
    }
    return 'en';
  }
  (function splash() {
    // The Maker covers its preview frame with its own loading state.
    if (window.__XENON_DEMO_MAKER__) return;
    const s = document.createElement('div');
    s.id = 'demo-splash';
    s.setAttribute('style', [
      'position:fixed', 'inset:0', 'z-index:2147483600', 'display:flex',
      'flex-direction:column', 'align-items:center', 'justify-content:center', 'gap:18px',
      'background:#14181c', 'color:#f0f3f1', 'font:600 15px/1.5 system-ui,sans-serif',
      'transition:opacity .45s ease',
    ].join(';'));
    const lang = splashLang();
    s.lang = lang;
    s.innerHTML = '<div style="width:46px;height:46px;border-radius:50%;'
      + 'border:3px solid rgba(110,231,135,.18);border-top-color:#6ee787;'
      + 'animation:demospin 900ms linear infinite"></div>'
      + '<div style="opacity:.7"></div>'
      + '<style>@keyframes demospin{to{transform:rotate(360deg)}}</style>';
    s.children[1].textContent = SPLASH_TEXT[lang];
    const mount = () => { if (document.body) document.body.appendChild(s); };
    if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount, { once: true });
    window.addEventListener('load', () => {
      setTimeout(() => {
        s.style.opacity = '0';
        setTimeout(() => s.remove(), 500);
      }, 250);
    });
  })();

  // An empty chat says nothing about Bit, so the demo opens on an exchange. The app
  // draws its welcome once its first paint is done, hence the wait.
  const CHAT_SEED_DELAY_MS = 1800;
  function seedChat() {
    if (typeof _aiAppendBubble !== 'function') return;
    _aiDropWelcome();
    for (const [role, text] of D.chat) _aiAppendBubble(role, text);
    if (typeof mirrorChatCopies === 'function') mirrorChatCopies();
  }
  // Graphs draw what they have seen, so a page just opened would show a flat line.
  // The same simulation plays the minutes before it, one sample per point on the graph.
  const GRAPH_POINTS = 40;
  function seedGraphs() {
    for (let i = GRAPH_POINTS - 1; i >= 0; i--) {
      rewindMs = i * SYSTEM_PUSH_MS;
      push('system', systemPayload());
      if (typeof applyNetwork === 'function') applyNetwork(networkPayload());
    }
    rewindMs = 0;
  }
  if (!window.__XENON_DEMO_MAKER__) {
    window.addEventListener('load', () => setTimeout(() => { seedChat(); seedGraphs(); }, CHAT_SEED_DELAY_MS));
  }

  window.__XENON_DEMO__ = { push, sim, seenUnmocked, build: BUILD, version: VERSION };
})();

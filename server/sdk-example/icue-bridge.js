// iCUE in a Xenon widget frame. The Xenon iCUE import copies this file into every widget it
// converts (as xenon-icue/bridge.js) and loads it right after xenon-icue/env.js, before the
// widget's own scripts. It plays the part of iCUE's own bootstrap and of its plugins, fed by the
// Xenon SDK bridge instead of Qt's WebChannel: the widget's code runs unchanged.
//
// What iCUE does, in the same order: the settings become globals (`window[name]`), then `tr`,
// `iCUE`, `resourcePath`, the plugins with their `plugin<Name>_initialized` flag and
// `onInitialized` event, then `iCUE_initialized` and `icueEvents.onICUEInitialized`, then the
// `icue-channel-ready` event. A later settings change calls `icueEvents.onDataUpdated`.
// Plugin getters answer as iCUE does: `method(requestId, ...args)` and the value comes back on
// the `asyncResponse(requestId, value)` signal; `getDefaultSensorIdBlock` answers at once.
(function () {
  'use strict';

  const cfg = window.__xenonIcue;
  const vars = window.__xenonIcueVars;
  if (!cfg || !vars) return;

  const LANG_TO_ICUE = { en: 'en', de: 'de', es: 'es', fr: 'fr', it: 'it', ja: 'ja', ko: 'ko', pt: 'pt', ru: 'ru', zh: 'zh_CN' };
  const START_WAIT_MS = 2000;        // the longest the first data may take before the widget starts anyway
  const NO_VALUE = '-1';             // what iCUE answers for a sensor it cannot read

  const state = {
    lang: 'en', hwUnit: 'c', options: {}, started: false, actionId: 0,
    sensors: new Map(), media: null, waiting: new Set(),
  };
  let resolveReady;
  const ready = new Promise((r) => { resolveReady = r; });

  const post = (msg) => window.parent.postMessage(Object.assign({ xenonSdk: 1 }, msg), '*');

  function signal() {
    const fns = [];
    const sig = {
      connect(fn) { if (typeof fn === 'function') fns.push(fn); },
      disconnect(fn) { const i = fns.indexOf(fn); if (i >= 0) fns.splice(i, 1); },
    };
    const emit = (...args) => {
      for (const fn of fns.slice()) {
        try { fn(...args); } catch (e) { console.error(e); }
      }
    };
    return [sig, emit];
  }

  // ── Translations, labels and the setting values ────────────────────────────
  function translate(key) {
    const t = cfg.translations || {};
    const pick = (code) => t[code] && t[code].translation && t[code].translation[key];
    return pick(LANG_TO_ICUE[state.lang] || 'en') || pick('en') || key;
  }

  function evaluate(desc) {
    if (!desc) return undefined;
    if ('v' in desc) return desc.v;
    if (desc.tr) return translate(desc.tr);
    if (desc.fn === 'tempUnit') return state.hwUnit === 'f' ? '°F' : '°C';
    if (desc.fn === 'timeZone') return clock.zone();
    if (desc.fn === 'timeZones') return clock.zones();
    if (desc.fn === 'hour24') return clock.hour24();
    if (desc.fn === 'defaultSensor') return sensorsApi.defaultSensor(desc.args[0], desc.args[1]);
    if (desc.arr) return desc.arr.map(evaluate);
    if (desc.obj) {
      const out = {};
      for (const k of Object.keys(desc.obj)) out[k] = evaluate(desc.obj[k]);
      return out;
    }
    return undefined;
  }

  const FALLBACK = { switch: false, textfield: '', color: '#ffffff' };

  // A picked picture or video as iCUE describes one (MediaViewer in common/tools): here it fills
  // the widget, centered, measured against the widget's size now (`base*`), so it scales with it.
  function icueMedia(m) {
    const bw = Math.max(1, window.innerWidth || 0);
    const bh = Math.max(1, window.innerHeight || 0);
    const scale = Math.max(bw / m.width, bh / m.height);
    return {
      pathToAsset: m.url, scale, angle: 0, baseWidth: bw, baseHeight: bh,
      positionX: (bw - m.width * scale) / 2, positionY: (bh - m.height * scale) / 2,
    };
  }

  // The value the person chose in Xenon, or undefined where iCUE's own default applies: a list on
  // Automatic, a sensor left to the widget, a color, number or text whose default is worked out
  // at run time and that was not changed (`untouched`, its option's own default).
  function chosenOf(prop) {
    if (!prop.option || !Object.prototype.hasOwnProperty.call(state.options, prop.option)) return undefined;
    const chosen = state.options[prop.option];
    if (prop.keys) return chosen === 'auto' ? undefined : prop.keys[Number(String(chosen).slice(1))];
    if (prop.type === 'switch') return chosen === true;
    if ((prop.type === 'sensors-combobox' || prop.type === 'combobox') && chosen === '') return undefined;   // a sensor or zone left to iCUE's default
    if (prop.type === 'sensors-factory') return Array.isArray(chosen) ? chosen.map((s) => ({ sensorId: s.sensor, color: s.color })) : undefined;
    if (prop.type === 'media-selector') return chosen && typeof chosen.url === 'string' ? icueMedia(chosen) : undefined;
    if (prop.type === 'search-combobox') return chosen && chosen.id ? String(chosen.id) : undefined;   // an Open-Meteo place id
    if ('untouched' in prop && chosen === prop.untouched) return undefined;
    return chosen;
  }

  function valueOf(prop) {
    const chosen = chosenOf(prop);
    if (chosen !== undefined) return chosen;
    if (prop.type === 'media-selector') return undefined;   // none picked: iCUE leaves it undefined
    const v = evaluate(prop.default);
    // A sensor list's default is one sensor id: the widget reads a list (`.length`, `[i].sensorId`), so
    // it gets a list of one, its color left to the widget's own default.
    if (prop.type === 'sensors-factory' && typeof v === 'string') return v ? [{ sensorId: v }] : [];
    if (v !== undefined) return v;
    if (prop.type === 'slider') return typeof prop.min === 'number' ? prop.min : 0;
    if (prop.keys) return prop.keys[0];
    return Object.prototype.hasOwnProperty.call(FALLBACK, prop.type) ? FALLBACK[prop.type] : '';
  }

  function applyData(names) {
    for (const prop of cfg.properties) {
      if (!names || names.includes(prop.name)) window[prop.name] = valueOf(prop);
    }
  }

  // ── Sensors plugin ─────────────────────────────────────────────────────────
  const sensorsApi = (function () {
    const [asyncResponse, respond] = signal();
    const [sensorAdded, added] = signal();
    const [sensorRemoved, removed] = signal();
    const [sensorDataChanged, dataChanged] = signal();
    const [sensorValueChanged, valueChanged] = signal();
    const [sensorUnitsChanged, unitsChanged] = signal();

    const fahrenheit = (s) => s.type === 'temperature' && state.hwUnit === 'f';
    const typeOf = (s) => (s.type === 'fan' && /pump/i.test(s.name) ? 'pump' : s.type === 'clock' ? 'frequency' : s.type);
    function kindOf(s) {
      if (s.type !== 'temperature') return 'default';
      if (s.hwKind === 'cpu') return /package|tctl|tdie/i.test(s.name) ? 'package' : /core/i.test(s.name) ? 'core' : 'cpu-temp';
      return s.hwKind === 'gpu' ? 'gpu-temp' : 'default';
    }
    const unitsOf = (s) => (!s ? NO_VALUE : fahrenheit(s) ? '°F' : s.unit || '');
    function valueText(s) {
      if (!s || s.value == null || !Number.isFinite(Number(s.value))) return NO_VALUE;
      const v = Number(s.value);
      return String(fahrenheit(s) ? Math.round((v * 9 / 5 + 32) * 10) / 10 : v);
    }

    function defaultSensor(type, kind) {
      const all = [...state.sensors.values()];
      const ofType = all.filter((s) => typeOf(s) === type);
      const best = (kind && ofType.find((s) => kindOf(s) === kind)) || ofType[0] || all[0];
      return best ? best.id : '';
    }

    const later = (rid, fn) => setTimeout(() => respond(rid, fn()), 0);
    const plugin = {
      asyncResponse, sensorAdded, sensorRemoved, sensorDataChanged, sensorValueChanged, sensorUnitsChanged,
      getSensorValue: (rid, id) => later(rid, () => valueText(state.sensors.get(id))),
      getSensorUnits: (rid, id) => later(rid, () => unitsOf(state.sensors.get(id))),
      getSensorName: (rid, id) => later(rid, () => (state.sensors.get(id) || {}).name || ''),
      getSensorDeviceName: (rid, id) => later(rid, () => (state.sensors.get(id) || {}).hw || ''),
      getSensorType: (rid, id) => later(rid, () => { const s = state.sensors.get(id); return s ? typeOf(s) : ''; }),
      getSensorKind: (rid, id) => later(rid, () => { const s = state.sensors.get(id); return s ? kindOf(s) : ''; }),
      getAllSensorIds: (rid) => later(rid, () => [...state.sensors.keys()]),
      sensorIsConnected: (rid, id) => later(rid, () => valueText(state.sensors.get(id)) !== NO_VALUE),
      getDefaultSensorId: (rid, type, kind) => later(rid, () => defaultSensor(type, kind)),
      getDefaultSensorIdBlock: (type, kind) => defaultSensor(type, kind),
    };

    function update(list) {
      const next = new Map();
      for (const s of Array.isArray(list) ? list : []) if (s && typeof s.id === 'string') next.set(s.id, s);
      const before = state.sensors;
      state.sensors = next;
      if (!state.started) return;
      for (const [id, s] of next) {
        const old = before.get(id);
        if (!old) { added(id); continue; }
        if (valueText(old) !== valueText(s)) {
          if ((valueText(old) === NO_VALUE) !== (valueText(s) === NO_VALUE)) dataChanged(id);
          valueChanged(id, valueText(s));
        }
        if (unitsOf(old) !== unitsOf(s)) unitsChanged(id, unitsOf(s));
      }
      for (const id of before.keys()) if (!next.has(id)) removed(id);
    }

    // Xenon's catalog when this machine has one; on a Mac (one reading per chip, no catalog) or
    // while it is empty, the headline readings of `system` stand in, so a sensor widget still shows.
    let catalog = [];
    let headline = [];
    const current = () => (catalog.length ? catalog : headline);
    function fromCatalog(list) { catalog = Array.isArray(list) ? list : []; update(current()); }
    function fromSystem(d) { headline = headlineSensors(d); update(current()); }

    return { plugin, fromCatalog, fromSystem, defaultSensor };
  })();

  // The `system` payload's readings as catalog entries (docs/WIDGET_SDK.md, `system` and §3b).
  function headlineSensors(d) {
    if (!d || typeof d !== 'object') return [];
    const out = [];
    const add = (id, hwKind, type, name, value, unit) => {
      if (value == null || !Number.isFinite(Number(value))) return;
      out.push({ id: `xenon/${id}`, hw: hwKind === 'cpu' ? 'CPU' : hwKind === 'gpu' ? 'GPU' : 'PC', hwKind, type, name, value: Number(value), unit });
    };
    add('cpu/temperature', 'cpu', 'temperature', 'CPU Package', d.cpuTemp, '°C');
    add('gpu/temperature', 'gpu', 'temperature', 'GPU Core', d.gpuTemp, '°C');
    add('cooler/temperature', 'cooler', 'temperature', 'Liquid', d.liquidTemp, '°C');
    add('cpu/load', 'cpu', 'load', 'CPU Total', d.cpu, '%');
    add('gpu/load', 'gpu', 'load', 'GPU Core', d.gpu, '%');
    add('memory/load', 'memory', 'load', 'Memory', d.memory && d.memory.percent, '%');
    const power = d.power && typeof d.power === 'object' ? d.power : {};
    add('cpu/power', 'cpu', 'power', 'CPU Package', power.cpu, 'W');
    add('gpu/power', 'gpu', 'power', 'GPU Power', power.gpu, 'W');
    (Array.isArray(d.fans) ? d.fans : []).forEach((f, i) => {
      if (f && typeof f.name === 'string') add(`fan/${i}`, f.kind === 'gpu' ? 'gpu' : 'board', 'fan', f.name, f.rpm, 'RPM');
    });
    return out;
  }

  // ── Media plugin ───────────────────────────────────────────────────────────
  const mediaApi = (function () {
    const FIELDS = ['songName', 'artist', 'album', 'thumbnail', 'isPlaying'];
    const [asyncResponse, respond] = signal();
    const signals = {};
    const plugin = { asyncResponse, songName: '', artist: '', album: '', thumbnail: '', isPlaying: false };
    for (const f of FIELDS) {
      const [sig, emit] = signal();
      plugin[`${f}Changed`] = sig;
      signals[f] = emit;
    }
    const getter = (f) => (rid) => setTimeout(() => respond(rid, plugin[f]), 0);
    Object.assign(plugin, {
      getSongName: getter('songName'), getArtist: getter('artist'), getAlbum: getter('album'),
      getThumbnail: getter('thumbnail'), getIsPlaying: getter('isPlaying'),
      triggerPlayPause: () => mediaAction('playpause'),
      triggerNextTrack: () => mediaAction('next'),
      triggerPreviousTrack: () => mediaAction('previous'),
    });

    function mediaAction(cmd) {
      state.actionId += 1;
      post({ type: 'action', id: state.actionId, action: { type: 'media', cmd } });
    }

    function update(m) {
      const thumb = m && typeof m.thumbnail === 'string' && m.thumbnail.startsWith('data:image/') ? m.thumbnail : '';
      const next = {
        songName: (m && m.title) || '', artist: (m && m.artist) || '', album: (m && m.album) || '',
        thumbnail: thumb, isPlaying: !!m && m.playbackStatus === 'Playing',
      };
      for (const f of FIELDS) {
        if (plugin[f] === next[f]) continue;
        plugin[f] = next[f];
        if (state.started) signals[f]();
      }
    }

    return { plugin, update };
  })();

  const PLUGINS = { Sensorsdataprovider: sensorsApi.plugin, Mediadataprovider: mediaApi.plugin };
  const STREAMS_OF = { Sensorsdataprovider: ['sensors', 'system'], Mediadataprovider: ['media'] };

  // What iCUE answers from the PC's own clock: the zone, every zone, 12 or 24 hours, a date.
  const clock = {
    zone: () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } },
    zones: () => (typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [clock.zone()]),
    hour24() {
      try {
        const cycle = new Intl.DateTimeFormat(state.lang || undefined, { hour: 'numeric' }).resolvedOptions().hourCycle;
        return cycle === 'h23' || cycle === 'h24';
      } catch { return true; }
    },
    date(timeZone, locale) {
      const opts = { timeZone: timeZone || clock.zone() };
      try { return new Date().toLocaleDateString(locale || state.lang || undefined, opts); }
      catch { return new Date().toLocaleDateString(); }
    },
  };

  // ── Globals iCUE defines ───────────────────────────────────────────────────
  if (typeof window.tr !== 'function') window.tr = (key) => ready.then(() => translate(String(key)));
  if (typeof window.resourcePath !== 'function') window.resourcePath = (p) => p;
  if (typeof window.pathToMacrosFormat !== 'function') window.pathToMacrosFormat = (p) => p;

  function icueGlobal() {
    return {
      iCUELanguage: LANG_TO_ICUE[state.lang] || 'en',
      fpsLimit: 30,
      isPreview: false,
      defaultTemperatureUnit: () => (state.hwUnit === 'f' ? '°F' : '°C'),
      defaultTimeZone: clock.zone,
      allTimeZones: clock.zones,
      default24HourFormat: clock.hour24,
      formatUserLocaleDate: (timeZone, locale) => Promise.resolve(clock.date(timeZone, locale)),
    };
  }

  function call(fn) {
    if (typeof fn !== 'function') return;
    try { fn(); } catch (e) { console.error(e); }
  }

  function start() {
    if (state.started) return;
    state.started = true;
    applyData(null);
    if (!window.iCUE) window.iCUE = icueGlobal();
    window.plugins = window.plugins || {};
    for (const name of cfg.plugins) {
      if (!PLUGINS[name]) continue;
      window.plugins[name] = PLUGINS[name];
      vars[`plugin${name}_initialized`].set(true);
      call((vars[`plugin${name}Events`].get() || {}).onInitialized);
    }
    vars.iCUE_initialized.set(true);
    call((vars.icueEvents.get() || {}).onICUEInitialized);
    document.dispatchEvent(new Event('icue-channel-ready'));
  }

  function dataArrived(stream) {
    if (!state.waiting.delete(stream) || state.waiting.size || state.started) return;
    start();
  }

  function onInit(m) {
    state.lang = typeof m.lang === 'string' ? m.lang : 'en';
    state.hwUnit = m.hwTempUnit === 'f' || (!m.hwTempUnit && m.tempUnit === 'f') ? 'f' : 'c';
    state.options = m.options && typeof m.options === 'object' ? m.options : {};
    const granted = Array.isArray(m.streams) ? m.streams : [];
    for (const name of cfg.plugins) {
      for (const stream of STREAMS_OF[name] || []) if (granted.includes(stream)) state.waiting.add(stream);
    }
    resolveReady();
    if (!state.waiting.size) start();
    else setTimeout(start, START_WAIT_MS);
  }

  function onOptions(values) {
    if (!values || typeof values !== 'object') return;
    state.options = values;
    if (!state.started) return;
    applyData(cfg.properties.filter((p) => p.option).map((p) => p.name));
    call((vars.icueEvents.get() || {}).onDataUpdated);
  }

  // A picture fills the widget at its new size too.
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const media = cfg.properties.filter((p) => p.type === 'media-selector' && p.option).map((p) => p.name);
      if (!state.started || !media.length) return;
      applyData(media);
      call((vars.icueEvents.get() || {}).onDataUpdated);
    }, 150);
  });

  window.addEventListener('message', (e) => {
    if (e.source !== window.parent) return;
    const m = e.data;
    if (!m || m.xenonSdk !== 1) return;
    if (m.type === 'init') onInit(m);
    else if (m.type === 'data' && m.stream === 'sensors') { sensorsApi.fromCatalog(m.data && m.data.sensors); dataArrived('sensors'); }
    else if (m.type === 'data' && m.stream === 'system') { sensorsApi.fromSystem(m.data); dataArrived('system'); }
    else if (m.type === 'data' && m.stream === 'media') { mediaApi.update(m.data); dataArrived('media'); }
    else if (m.type === 'options') onOptions(m.values);
    else if (m.type === 'lang' && typeof m.lang === 'string') state.lang = m.lang;
    else if (m.type === 'tempUnit') state.hwUnit = (m.hwTempUnit || m.tempUnit) === 'f' ? 'f' : 'c';
  });

  // iCUE has the settings in place before the page's own scripts run, and widgets read them at
  // load (`textColor` in a top-level call): the defaults go in now, the real values at start.
  applyData(null);
  post({ type: 'hello' });
})();

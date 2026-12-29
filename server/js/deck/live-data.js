// What the Deck's live cards and the honeycomb page read: the last thing heard on the dashboard's stream for each topic, a
// short memory of the PC's readings, and the weather and the agenda, asked for only while a card on
// screen shows them. window.DeckLiveData.
'use strict';

(() => {
  const HISTORY = 60;                       // readings a graph draws
  const AGENDA_EVERY_MS = 5 * 60 * 1000;
  const LIGHTS_EVERY_MS = 30 * 1000;        // nothing on the stream says they changed
  const NETWORK_EVERY_MS = 3 * 1000;        // as the Network card
  const FETCH_DEADLINE_MS = 20 * 1000;

  const last = { media: null, sensors: {}, obs: null, preview: null, discord: null, claude: null, weather: null, agenda: null, timers: null, audio: null, lights: null, network: null };
  const history = {};                       // metric -> [numbers]
  const since = { rec: 0, live: 0 };        // when a recording or a stream was seen to start
  const listeners = new Set();
  const say = (topic) => { for (const fn of listeners) fn(topic); };

  // The server leaves a cover out while the track is the same (server/media/cover-memory.js).
  function onMedia(d) {
    const was = last.media;
    const same = was && d && was.title === d.title && was.artist === d.artist;
    last.media = same && !d.thumbnail && was.thumbnail ? { ...d, thumbnail: was.thumbnail } : d;
  }

  function onSystem(d) {
    const read = window.DeckModel?.sensorsFromSystem?.(d) || {};
    const mem = d?.memory?.percent;
    if (Number.isFinite(mem)) read.ram = mem;
    last.sensors = read;
    for (const [name, value] of Object.entries(read)) {
      if (typeof value !== 'number') continue;
      history[name] ||= [];
      const list = history[name];
      list.push(value);
      if (list.length > HISTORY) list.shift();
    }
  }

  // Whether something was seen to start: true only for a change heard here, so a recording that was
  // already on when the page opened shows no made-up time.
  function onObs(d) {
    const was = last.obs;
    last.obs = { ...was, ...d };
    for (const [mark, field] of [['rec', 'obsRecording'], ['live', 'obsStreaming']]) {
      if (!last.obs[field]) since[mark] = 0;
      else if (was && was[field] === false) since[mark] = Date.now();
    }
  }

  const TOPICS = {
    media: ['media', onMedia],
    system: ['pc', onSystem],
    obs: ['obs', onObs],
    obs_preview: ['obs', (d) => { last.preview = d; }],
    discord: ['discord', (d) => { last.discord = d; }],
    claude: ['claude', (d) => { last.claude = d; }],
    timer_update: ['timer', (d) => { last.timers = d.timers || []; }],
    audio: ['audio', (d) => { if (!d.unavailable) last.audio = d; }],
    ha_states: ['home', () => {}],
  };

  /** Adds the listeners to a stream the page already has open. */
  function listen(es) {
    for (const [event, [topic, take]] of Object.entries(TOPICS)) {
      es.addEventListener(event, (e) => {
        let d;
        try { d = JSON.parse(e.data); } catch { return; }   // a cut frame: the next one is whole
        take(d);
        say(topic);
      });
    }
  }

  async function getJson(path) {
    const res = await fetch((typeof SERVER === 'string' ? SERVER : '') + path, { signal: AbortSignal.timeout(FETCH_DEADLINE_MS) });
    if (!res.ok) throw new Error('http ' + res.status);
    return res.json();
  }

  const READERS = {
    weather: {
      every: () => window.WidgetFeed?.weatherDelay?.(pageSettings(), Date.now()) || 15 * 60 * 1000,
      run: async () => {
        const lang = document.documentElement.lang || 'en';
        const query = window.WidgetFeed?.weatherQuery?.(pageSettings(), lang) || '';
        last.weather = await getJson('/weather' + (query ? '?' + query : ''));
      },
    },
    agenda: {
      every: () => AGENDA_EVERY_MS,
      run: async () => {
        const [own, outside] = await Promise.all([getJson('/events'), getJson('/external-events').catch(() => null)]);
        last.agenda = [...(own.events || []), ...(outside?.events || [])];
      },
    },
  };
  READERS.lights = { every: () => LIGHTS_EVERY_MS, run: async () => { last.lights = await getJson('/api/lighting/status'); } };
  READERS.network = { every: () => NETWORK_EVERY_MS, run: async () => { if (!document.hidden) last.network = await getJson('/network'); } };
  // These two change on the stream; asked once for what was already there.
  Object.assign(READERS, {
    timers: { every: () => AGENDA_EVERY_MS, run: async () => { last.timers = (await getJson('/api/timers')).timers || []; } },
    audio: { every: () => AGENDA_EVERY_MS, run: async () => { const d = await getJson('/audio'); if (!d.unavailable) last.audio = d; } },
  });
  const pageSettings = () => (typeof hubSettings === 'object' && hubSettings) || {};
  const screens = new Map();                // who shows topics -> what it shows now (the Deck, a honeycomb page)
  const onScreen = () => new Set([...screens.values()].flatMap((shown) => [...shown()]));
  const running = new Map();                // topic -> its loop, { timer }

  function start(topic) {
    const loop = { timer: 0 };
    running.set(topic, loop);
    const tick = async () => {
      if (loop.timer && !onScreen().has(topic)) { running.delete(topic); return; }   // its card is gone
      try { await READERS[topic].run(); say(topic); } catch (err) { console.warn('[deck] ' + topic + ' not read, trying again later:', err?.message); }
      // Stopped, or stopped and started again, while it was being read: this loop is over.
      if (running.get(topic) === loop) loop.timer = setTimeout(tick, READERS[topic].every());
    };
    tick();
  }

  /** Called when what is on screen changed. New topics start being read, the others stop. */
  function want() {
    const topics = onScreen();
    for (const [topic, loop] of running) if (!topics.has(topic)) { clearTimeout(loop.timer); running.delete(topic); }
    for (const topic of topics) if (READERS[topic] && !running.has(topic)) start(topic);
  }

  /** Something this page has just done itself, said without waiting for the next reading. */
  function take(topic, value) { last[topic] = value; say(topic); }

  window.DeckLiveData = { last, take, history, since, listen, want, askScreen: (who, shown) => { screens.set(who, shown); }, onChange: (fn) => { listeners.add(fn); } };
})();

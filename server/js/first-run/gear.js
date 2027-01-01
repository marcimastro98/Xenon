'use strict';

// What this PC's own hardware can do with Xenon: the pump's screen, the LED lights, the fans, as
// the engine found them (GET /api/starter/hardware, server/starter-presets/hardware.js). One place
// for the first run's step (js/usage-ask/gear-step.js) and Bit's one card (js/first-run/gear-offer.js):
// it reads what is there, lights the real lights and the real pump while the person tries them, puts
// them back, and opens the page where the rest is set up. The picture and the rows are gear-picture.js
// and gear-rows.js, fetched only where something was found: a Mac or a laptop loads nothing more.
(() => {
  if (window.XenonGear) return;   // the first run and Bit's card both bring this file: one keeps what it tried
  const PARTS = Object.freeze(['pump', 'lights', 'fans']);
  const STYLES = Object.freeze(['components/FirstRunGear/FirstRunGear.css']);
  const EFFECTS = Object.freeze(['colour', 'calm', 'moving', 'pc'].map((n) => `js/light-fx/light-fx-${n}.js`).concat('js/light-fx/light-fx.js', 'js/light-fx/light-fx-preview.js'));
  const DRAWING = Object.freeze(['js/light-fx/pump-art.js', 'js/light-fx/pump-scene.js', 'js/first-run/gear-case.js', 'js/first-run/gear-picture.js', 'js/first-run/gear-rows.js']);
  // What the real lights do while they are tried, and the picture with them.
  const LOOK = Object.freeze({ style: 'turn', palette: Object.freeze(['#ff3d8b', '#ffb13d', '#4dffa8', '#4d8dff']), speed: 40 });
  // What can be picked right there for a live part: a face for the pump's screen, a look for the lights.
  // The first is what a part shows when nothing was picked. Load and memory, not temperatures: every PC
  // gives them before anything is set up, so no face says "no reading".
  const DUSK = Object.freeze(['#ffb08a', '#7fd6c9', '#ff3b30', '#141a33']);   // the colours of that background
  const CHOICES = Object.freeze({
    pump: Object.freeze([
      { key: 'gear_face_clock', words: 'Clock', show: { face: 'clock', style: 'digital', seconds: false, date: true, weather: false, colors: DUSK, bg: 'art:dusk', size: 'big' } },
      { key: 'gear_face_sensors', words: 'PC load', show: { face: 'sensors', style: 'rings', readings: ['cpu', 'ram'], colors: DUSK, bg: 'art:dusk', size: 'big' } },
      { key: 'gear_face_picture', words: 'Picture', show: { face: 'picture', items: ['art:aurora'] } },
    ]),
    lights: Object.freeze([
      { key: 'gear_look_turn', words: 'Spin', show: LOOK },
      { key: 'gear_look_rainbow', words: 'Rainbow', show: { style: 'rainbow', palette: LOOK.palette, speed: 40 } },
      { key: 'gear_look_breathe', words: 'Breathing', show: { style: 'breathe', palette: ['#4d8dff'], speed: 40 } },
      { key: 'gear_look_fire', words: 'Flames', show: { style: 'fire', palette: ['#ff3d00', '#ffb13d'], speed: 50 } },
    ]),
  });
  const PUMP_TRIES = 30;   // the very first start took 11 s on a real PC, the next ones 1.5
  const PUMP_EVERY_MS = 1000;

  let reading = null;
  let drawing = null;

  const base = () => (typeof SERVER === 'string' ? SERVER : '');

  // keepalive: "widgets only" leaves this page the moment the last thing is asked.
  async function ask(path, body) {
    try {
      const res = await fetch(base() + path, body === undefined ? { cache: 'no-store' }
        : { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return res.ok ? await res.json() : null;
    } catch { return null; }
  }

  /** What was found: { pump, lights, fans }, each null when not there. Asked once per page; `fresh` asks again. */
  function read(fresh = false) {
    if (fresh) {
      reading = null;
      // How things are now is what counts, unless a try is still changing them or could not be put back.
      if (![...tries.values()].some((s) => s.running || s.real === null)) { tries.clear(); before = null; }
    }
    reading ||= ask('/api/starter/hardware').then((d) => (d?.ok ? { pump: d.pump || null, lights: d.lights || null, fans: d.fans || null } : null));
    return reading;
  }

  /** The parts worth showing: found, and not doing anything with Xenon yet. */
  const toShow = (gear) => PARTS.filter((id) => gear?.[id] && gear[id].on !== true);
  /** A part that does something the moment it is tapped, with no page to go through. */
  const isLive = (gear, id) => (id === 'pump' ? gear.pump?.way === 'direct' : id === 'lights' ? gear.lights?.ready === true : false);

  const add = (tag, from) => new Promise((resolve) => { document.head.append(Object.assign(document.createElement(tag), from, { onload: resolve, onerror: resolve })); });

  /** The styles and scripts that draw it, once. True when they are here. */
  function prepare() {
    // The effects may be here already: the Lighting page and the pump's cards bring them too.
    drawing ||= Promise.all([
      ...STYLES.map((href) => add('link', { rel: 'stylesheet', href })),
      ...[...(window.LightFxPreview ? [] : EFFECTS), ...DRAWING].map((src) => add('script', { src, async: false })),
    ]);
    return drawing.then(() => !!(window.XenonGearPicture && window.XenonGearRows));
  }

  // ── What a part shows ──────────────────────────────────────────
  const chosen = { pump: 0, lights: 0 };
  const choice = (id) => CHOICES[id][chosen[id]].show;

  // The pump keeps what was picked as its own face, shown now even while a song is on. `always` false:
  // a pump somebody already set up is left as it is, and none of ours is then marked as on it.
  let kept = false;
  async function dressPump(always) {
    const now = await ask('/pump');
    if (!now?.ok) return;
    const id = Object.keys(now.screens || {})[0] || 'pump';
    if (now.screens?.[id]?.set !== true) await ask('/pump', { screen: id, setup: 'game' });
    else if (!always) { kept = true; heard('pump'); return; }
    const show = choice('pump');
    await ask('/pump', { screen: id, patch: { base: show } });
    await ask('/pump', { screen: id, show, minutes: 1 });
  }

  // ── Trying it for real ─────────────────────────────────────────
  let before = null;       // how the lights were, kept until they are back to it
  let restoring = null;    // putting them back, while the engine has not answered

  async function lights(on) {
    if (on) {
      if (!before) {
        const now = await ask('/api/lighting/status');
        if (!now) return false;
        before = { enabled: now.enabled === true, lightsOut: now.lightsOut === true, animation: now.animation || { style: 'none' } };
      }
      // The look first: turned on before it, the lights would flash another colour.
      if (!await ask('/api/lighting/animation', choice('lights'))) return false;
      const lit = await ask('/api/lighting/effects', { enabled: true });
      return !!lit && (lit.devices?.length > 0 || lit.providers?.some((p) => p.devices?.length));
    }
    if (!before) return true;
    // As settings, whole: the animation's own route would take its colour from the palette.
    restoring = ask('/api/lighting/effects', before);
    const back = await restoring;
    restoring = null;
    if (!back) return false;
    // Switched on again meanwhile: what to go back to is still how they were, not what is lit by now.
    if (!tryOf('lights').wanted) before = null;
    return true;
  }

  const act = (action) => ask('/actions/run', action);
  const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

  // Xenon opens a page of its own for the pump, so the first picture takes a few seconds.
  async function pump(on, wanted) {
    if (!on) return (await act({ type: 'pumpDirect', on: 'off' }))?.ok === true;
    await dressPump(false);   // before: its first picture is the face on show here
    if ((await act({ type: 'pumpDirect', on: 'on' }))?.ok !== true) return false;
    for (let i = 0; i < PUMP_TRIES && wanted(); i++) {
      await pause(PUMP_EVERY_MS);   // first: the state read at once is still the one from before
      const state = (await act({ type: 'pumpGet' }))?.direct?.state;
      if (state === 'drawing') return true;
      if (state === 'failed' || state === 'busy' || state === 'none') break;
    }
    return false;
  }

  // What was asked of each live part and how the real one is. Kept here and not by the rows: Back and
  // Continue draw new rows while a try is still running.
  const tries = new Map();
  let heard = () => {};
  const tryOf = (id) => {
    if (!tries.has(id)) tries.set(id, { wanted: false, real: false, taps: 0, running: false, failed: false });
    return tries.get(id);
  };
  /** The rows on screen now: told each time a try starts, ends or fails. */
  const listen = (fn) => { heard = fn; };

  /**
   * The switch of a live part, moved at once; the real thing follows, one change at a time, until it is as
   * the switch says. One that fails goes back to how it was, and `failed` says so.
   */
  async function flip(id) {
    const s = tryOf(id);
    s.wanted = !s.wanted;
    s.taps += 1;
    s.failed = false;
    const follows = s.running;
    s.running = true;
    heard(id);
    if (follows) return;
    const run = id === 'pump' ? pump : lights;
    while (s.real !== s.wanted) {
      const { wanted, taps } = s;
      const still = () => s.taps === taps;
      if (await run(wanted, still)) { s.real = wanted; continue; }
      // Not put back either: nobody knows how it is (null). The switch stays on, so a tap turns it off again.
      s.real = wanted && await run(false, still) ? false : null;
      if (!still()) continue;   // tapped meanwhile: not a failure to tell, it goes on
      s.wanted = s.real === null;
      s.failed = true;
      break;
    }
    s.running = false;
    heard(id);
  }

  /**
   * Picks what a part shows: the pictures follow, and the real one too. Lights that cannot light yet
   * keep the look (`keep`) for when they are set up; those that can, only while their switch is on.
   */
  async function choose(id, n, keep = false) {
    chosen[id] = n;
    if (id === 'pump') kept = false;
    heard(id);
    if (id === 'pump') { await dressPump(true); return; }
    await restoring;   // the look after "as they were", never under it
    if (keep || tryOf(id).wanted) await ask('/api/lighting/animation', choice(id));
  }

  // ── The rest, on its own page ──────────────────────────────────
  const PAGE = Object.freeze({ pump: 'screens', lights: 'lighting', fans: 'airflow' });

  /** The parts picked that still need their page. */
  const pagesOf = (gear, picks) => PARTS.filter((id) => picks.includes(id) && gear?.[id] && !isLive(gear, id));

  /** Opens the page of `id`. `over`: this page has no dashboard to stand on ("widgets only"), so over the screen. */
  function openPage(gear, id, over = false) {
    // iCUE shows its own import: the one step a CORSAIR pump needs, with its page behind for a second go.
    if (id === 'pump' && gear.pump.way === 'icue') act({ type: 'pumpIcue' });
    if (over) { ask('/screen-menu', id === 'lights' ? { sheet: { open: 'settings', cat: PAGE.lights } } : { open: true, section: PAGE[id] }); return; }
    if (id === 'pump') window.XenonMenuScreens?.want?.('setup');
    if (typeof openSettings === 'function') openSettings(PAGE[id]);
  }

  // Nothing opens by itself once the first run is over: Bit says what is left, a key for each part
  // (js/first-run/gear-offer.js), on the dashboard or over the screen. The parts are in the message's id.
  const NEXT = 'gear:next:';
  const say = (key, words) => { const v = window.t?.(key); return v && v !== key ? v : words; };
  /** What is left to do for a part, in one line: each asks something else of the person. */
  function needOf(gear, id) {
    if (id === 'fans') return say('gear_need_fans', 'Xenon has to test them first. It takes a few minutes and they will be loud: you start it when you like.');
    if (id === 'lights') return say('gear_need_lights', 'You tell Xenon what is plugged into your motherboard.');
    return gear.pump.way === 'icue' ? say('gear_need_icue', 'iCUE asks you to add Xenon: you only confirm.') : say('gear_need_cam', 'You paste one address into NZXT CAM.');
  }
  const ONE = Object.freeze({ pump: 'One step left for the pump', lights: 'One step left for the lights', fans: 'One step left for the fans' });
  /** The words of what is left: one part says its own step; more say it under each key (gear-offer.js). */
  function nextWords(gear, ids) {
    if (ids.length === 1) return { title: say(`gear_next_title_${ids[0]}`, ONE[ids[0]]), body: needOf(gear, ids[0]) };
    return { title: say('gear_next_title', 'Let’s finish what you turned on'), body: say('gear_next_text', 'One step is left for each. Do it now, or whenever you like.') };
  }
  function fileNext(gear, ids, over) {
    const M = window.BitMessages;
    if (!M || !ids.length) return;
    const { title, body } = nextWords(gear, ids);
    M.file([{ id: NEXT + ids.join('.'), kind: 'gear', surface: over ? 'any' : 'dashboard', title, line: M.firstLine(body), body }], undefined, over);
  }
  const nextOf = (id) => (String(id).startsWith(NEXT) ? String(id).slice(NEXT.length).split('.').filter((part) => PARTS.includes(part)) : []);

  window.XenonGear = { PARTS, LOOK, CHOICES, read, toShow, isLive, prepare, tryOf, listen, flip, choose, chosen: (id) => (id === 'pump' && kept ? -1 : chosen[id]), choice, pagesOf, openPage, needOf, nextWords, fileNext, nextOf };
})();

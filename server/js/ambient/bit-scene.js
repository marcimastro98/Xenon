'use strict';
// The Ambient scene of the person's own Bit: its theatre (bit-companion/room-scenery.js) over the whole
// screen, with the Bit on its stand, the time, and the things it owns on its shelves, which it goes and
// takes now and then (bit-scene-walk.js). It lives here as on the dashboard: it dances to the music, works
// beside Claude Code, waves at a new day (moments.js reaches every data-own-bit). With the person away it
// sleeps at night only: by day this is the screen left on, and it keeps it company.
// The same scene on the dashboard (ambient-mode.js), behind the desktop icons and as the PC's screensaver
// (screen-scene.js). window.BitScene, loaded by bit-scene-load.js.
(() => {
  const NIGHT = { from: 22, to: 7 }; // the lights go down
  const ASLEEP_UNTIL = 6; // moments.js: past midnight it falls asleep with the person away
  const OFF_SHELF = new Set(['home', 'move']); // a home stands behind it while it sleeps, a move is no thing
  const MINUTE = 60000;
  const SHIFTS = [[0, 0], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]; // lockscreen.js: spares an OLED
  const SHIFT_PX = 3;
  let scene = null; // what is on screen: { root, stop, ... }

  const app = () => window.BitApp;
  const bitNow = () => app()?.state() || null;
  const say = (key, vars = {}) => String(t(key)).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

  function pace(now = new Date()) {
    if (document.body.classList.contains('overlay-frozen')) return 'still';
    const p = window.BitMoments?.pace(now, true) || 'live';
    if (p === 'asleep') return now.getHours() < ASLEEP_UNTIL ? 'asleep' : 'live';
    // The dashboard's own rest (ambient-idle) is why this scene is up.
    return p === 'slow' && !document.body.matches('.low-power-gpu, .perf-mode') ? 'live' : p;
  }

  function timeOf(now) {
    const hours = clockUses12h() ? String(now.getHours() % 12 || 12) : String(now.getHours()).padStart(2, '0');
    return `${hours}:${String(now.getMinutes()).padStart(2, '0')}`;
  }

  function wordsOf(bit) {
    if (!bit?.hatched) return '';
    const age = say('mybit_age', { stage: say(`mybit_stage_${bit.stage}`), n: Number(bit.days) || 1 });
    return bit.name ? `${bit.name}\u00a0· ${age}` : age;
  }

  // The clock: the time in cells, the day, and whose Bit this is.
  function paintClock(s) {
    const now = new Date();
    const text = timeOf(now);
    if (s.time.dataset.time !== text) {
      s.time.dataset.time = text;
      s.time.setAttribute('aria-label', text);
      s.time.replaceChildren(window.BitSceneArt.time(text));
      s.shift = (s.shift + 1) % SHIFTS.length;
      const [x, y] = SHIFTS[s.shift];
      s.root.style.setProperty('--shift-x', `${x * SHIFT_PX}px`);
      s.root.style.setProperty('--shift-y', `${y * SHIFT_PX}px`);
    }
    s.date.textContent = new Intl.DateTimeFormat(t('locale'), { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
    s.root.classList.toggle('is-night', now.getHours() >= NIGHT.from || now.getHours() < NIGHT.to);
    app()?.sweep(); // past midnight, or in the morning, its pace is another
  }

  // The things it owns and does not wear, the newest first: as many as the shelves hold (AmbientBit.css).
  // The one it took leaves its place empty.
  function paintShelf(s) {
    const W = window.Xenon?.bitWardrobe;
    const bit = bitNow();
    const wears = new Set(app()?.personal()?.ids || []);
    const things = !W || !bit?.hatched ? [] : (bit.owned || []).map((id) => W.item(id)).filter((it) => it && !OFF_SHELF.has(it.slot) && !wears.has(it.id)).reverse();
    s.shelf.hidden = !things.length;
    s.shelf.replaceChildren(...things.map((it) => {
      const place = makeEl('span', 'abit-place');
      place.dataset.item = it.id;
      if (it.id !== s.taken) place.append(window.BitSceneArt.thing(it));
      return place;
    }));
  }

  function paintStage(s, bit) {
    const key = JSON.stringify([!!bit?.hatched, bit?.genes?.palette]);
    if (s.stageKey === key || !window.BitScenery) return;
    s.stageKey = key;
    const { pieces, colours } = window.BitScenery.draw(bit);
    s.scenery.replaceChildren(...pieces);
    // On a screen taller than a stage the curtains and the light still reach the floor.
    for (const p of s.scenery.querySelectorAll('.broom-curtain, .broom-light')) p.setAttribute('preserveAspectRatio', 'none');
    for (const name of ['wall', 'text', 'muted', 'brass', 'cloth', 'standLow']) s.root.style.setProperty(`--abit-${name}`, colours[name]);
  }

  // Out of its shelves another of its things, on top of what it wears; every other time only puts it back.
  function dress(s) {
    const shown = [...s.shelf.children].filter((p) => p.offsetTop < s.shelf.clientHeight).map((p) => p.dataset.item);
    const id = s.taken ? null : shown[Math.floor(Math.random() * shown.length)] || null;
    s.taken = id;
    s.tried = id ? app()?.dressed([...(bitNow()?.worn || []), id]) || null : null;
    s.player?.refresh();
    paintShelf(s);
    return id ? window.Xenon?.bitDirector?.actOf(id)?.id || null : null;
  }

  // The Bit of the moment: the person's own, the egg it hatches from, or with no Bit of their own the classic one.
  function standBit(s, bit) {
    const kind = bit?.hatched ? 'bit' : bit?.ok ? 'egg' : 'classic';
    if (s.kind === kind) return;
    s.kind = kind;
    s.walk?.stop();
    const host = makeEl('button', 'abit-bit');
    host.type = 'button';
    host.setAttribute('aria-label', kind === 'egg' ? say('mybit_egg_label') : say('mybit_poke'));
    if (kind === 'bit') host.setAttribute('data-own-bit', '');
    host.addEventListener('click', () => s.player?.poke());
    s.spot.replaceChildren(host);
    s.player = app()?.mount(host, { mood: kind === 'egg' ? 'egg' : 'idle', fidgets: kind !== 'egg', look: s.look, pace }) || null;
    window.BitSigns?.paint();
    s.walk = kind === 'bit' && s.player && !matchMedia('(prefers-reduced-motion: reduce)').matches ? window.BitSceneWalk.create({
      host, player: s.player, dress: () => dress(s),
      free: () => pace() === 'live' && s.player.running && s.player.mood === 'idle' && !s.shelf.hidden,
      rest: () => window.BitMoments?.rest() || 'idle',
      way: () => wayToShelf(s, host),
    }) : null;
  }

  // From the stand to under the shelves, in cells of the stage (BitCompanion.css --c); 0 when they hang above it.
  function wayToShelf(s, host) {
    const c = host.offsetWidth / Number(getComputedStyle(host).getPropertyValue('--cells')) || 0;
    const shelf = s.shelf.getBoundingClientRect();
    const spot = s.stage.getBoundingClientRect();
    const middle = spot.left + spot.width / 2;
    return c && shelf.left > middle ? Math.round(((shelf.left + shelf.right) / 2 - middle) / c) : 0;
  }

  function fill(bit) {
    const s = scene;
    if (!s) return;
    paintStage(s, bit);
    if (s.taken && !(bit?.owned || []).includes(s.taken)) { s.taken = null; s.tried = null; }
    standBit(s, bit);
    s.player?.refresh();
    s.name.textContent = wordsOf(bit);
    paintShelf(s);
  }

  function build(onClose) {
    const root = makeEl('div', 'abit');
    const stage = makeEl('div', 'broom-theatre abit-stage');
    const s = { root, stage, scenery: makeEl('div', 'broom-scenery'), spot: makeEl('div', 'abit-spot'), shelf: makeEl('div', 'abit-shelf'),
      time: makeEl('div', 'abit-time'), date: makeEl('p', 'abit-date'), name: makeEl('p', 'abit-name'),
      shift: 0, taken: null, tried: null, player: null, walk: null, look: () => s.tried || app()?.personal() || null };
    s.time.setAttribute('role', 'img');
    s.shelf.setAttribute('aria-hidden', 'true');
    const clock = makeEl('div', 'abit-clock');
    clock.append(s.time, s.date, s.name);
    stage.append(s.scenery, makeEl('div', 'abit-dark'), clock, s.shelf, s.spot);
    root.append(stage);
    if (onClose) {
      const exit = makeEl('button', 'lockscreen-exit abit-exit');
      exit.type = 'button';
      exit.title = say('ambient_exit');
      exit.setAttribute('aria-label', exit.title);
      exit.append(cross());
      exit.addEventListener('click', onClose);
      root.append(exit);
    }
    return s;
  }

  function cross() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', 'm6.4 5 12.6 12.6-1.4 1.4L5 6.4 6.4 5Zm11.2 0L19 6.4 6.4 19 5 17.6 17.6 5Z');
    svg.append(path);
    return svg;
  }

  /** Shows the scene. @param {{ onClose?: () => void }} [opts] onClose: with its button to leave (the dashboard) */
  function mount(opts = {}) {
    if (scene) return true;
    const stop = new AbortController();
    scene = build(opts.onClose);
    const s = scene;
    s.stop = stop;
    document.body.append(s.root);
    document.body.classList.add('ambient-scene-open', 'bit-scene-open'); // the first keeps cards and toasts off every scene
    addEventListener('xenon-bit', (e) => fill(e.detail), { signal: stop.signal });
    fill(bitNow());
    const tick = () => {
      paintClock(s);
      s.timer = setTimeout(tick, MINUTE - (Date.now() % MINUTE) + 5);
    };
    tick();
    return true;
  }

  function unmount() {
    const s = scene;
    if (!s) return;
    scene = null;
    s.stop.abort();
    clearTimeout(s.timer);
    s.walk?.stop();
    s.root.remove();
    document.body.classList.remove('ambient-scene-open', 'bit-scene-open');
    app()?.sweep();
  }

  window.BitScene = Object.freeze({ mount, unmount, isOpen: () => !!scene });
})();

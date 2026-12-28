// Bitville (in the code, the Bit square: docs/bit-square/, the page is bit.html) inside the screen of the home's first view: it takes
// turns there with the dashboard, whose walk (in index.html) says when, and the Bit that sits on it brings it at once. Its files
// are asked for once the page has loaded, in the order bit.html loads them. A tap on a Bit opens its card there.
(() => {
  'use strict';
  const FILES = [
    'item-names', 'act-words', 'words', 'hub', 'sprites', 'pixels', 'places', 'ground', 'buildings', 'props', 'life', 'crowd', 'house',
    'train', 'solo', 'together', 'director', 'sky-things', 'heavens', 'camera', 'lively', 'painter', 'tags', 'view',
  ]; // prettier-ignore
  const DIVE_MS = 420; // the Bit on the screen jumps in, then the pixels start
  const $ = (id) => document.getElementById(id);
  const scr = $('scr');
  const inside = $('sq-view');
  const door = $('sq-door');
  const bit = $('hero-bit');
  const screen = window.HomeScreen;
  if (!scr || !inside || !door || !screen) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));

  let opening = null;
  let alive = false; // the Bits of the people are in it
  let on = false;
  let busy = false;
  let seen = false; // both counted once a visit
  let picked = false;

  const add = (tag, props) =>
    new Promise((done, failed) => {
      const node = Object.assign(document.createElement(tag), props, { onload: done, onerror: failed });
      document.head.append(node);
    });
  const script = (src) => add('script', { src, async: false });

  function enter(who) {
    window.xusage?.('square.click');
    const number = who?.bit && !who.bit.house ? who.bit.number : 0;
    location.href = number ? `${door.pathname}#${number}` : door.pathname;
  }
  async function open() {
    await Promise.all([
      add('link', { rel: 'stylesheet', href: '/bit-square/square.css' }),
      ...['/home-mosaic.js', '/create/bit-kit.js', '/bit-profile-words.js', ...FILES.map((name) => `/bit-square/${name}.js`)].map(script),
    ]);
    const { hub, crowd, house, view, director, painter } = window.BitSquare;
    crowd.open(painter.doors);
    view.on.touch = enter;
    view.start();
    const [stats] = await Promise.all([hub.stats(), hub.items()]);
    if (stats) {
      hub.from(Math.floor(Math.random() * stats.born));
      crowd.join(stats.recent, { fresh: true });
      crowd.join((await hub.more()) || []);
      alive = true;
    }
    crowd.join(house.bits());
    crowd.fill();
    director.start();
    if (!on) view.pause(true);
    view.still();
  }
  const load = () => (opening ||= open());

  /** From one picture to the other, both already in place under the pixels. */
  async function change(to) {
    const scene = $('sq-scene');
    const now = scr.querySelector('img');
    const turn = () => {
      on = to;
      scr.classList.toggle('is-square', to);
      screen.square(to);
      window.BitSquare.view.pause(to ? screen.stopped() : true);
    };
    bit?.classList.toggle('dive', to);
    if (calm) return turn();
    if (to) await wait(DIVE_MS);
    const shot = Object.assign(document.createElement('canvas'), { width: scene.width, height: scene.height });
    if (!to) shot.getContext('2d').drawImage(scene, 0, 0);
    const box = scr.getBoundingClientRect();
    const feet = bit?.getBoundingClientRect();
    const at = { x: feet ? (feet.left + feet.width / 2 - box.left) / box.width : 0.5, y: 0 };
    const run = window.HomeMosaic.run(scr, to ? now : shot, to ? scene : now, at);
    turn();
    await run;
  }
  async function go(to) {
    if (busy || to === on) return;
    busy = true;
    try {
      await load();
      await change(to);
      if (to && !seen) window.xusage?.('home.square');
      seen ||= to;
    } catch (err) {
      console.warn('The Bit square did not open:', err?.message || err);
    } finally {
      busy = false;
    }
  }

  // The Bit on the screen and the key in the row under it: both bring the square, and so does the keyboard.
  for (const key of document.querySelectorAll('[data-scene="square"]'))
    key.addEventListener('click', async (e) => {
      if (on) return go(false);
      if (!picked) window.xusage?.('square.pick');
      picked = true;
      await go(true);
      if (on) screen.stay();
      if (on && key === bit && !e.detail) door.focus({ preventScroll: true }); // the Bit is gone: the sign is in its place
    });
  inside.addEventListener('pointerdown', () => screen.stay());

  const saving = navigator.connection?.saveData;
  const early = () =>
    (window.requestIdleCallback || setTimeout)(() => load().catch((err) => console.warn('The Bit square did not open:', err?.message || err)));
  if (!calm && !saving) {
    if (document.readyState === 'complete') early();
    else window.addEventListener('load', early, { once: true });
  }
  window.HomeSquare = Object.freeze({
    ready: () => alive && !busy,
    show: () => go(true),
    hide: () => go(false),
    pause: (stop) => on && window.BitSquare.view.pause(stop),
  });
})();

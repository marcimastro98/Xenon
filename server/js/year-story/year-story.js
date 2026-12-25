'use strict';
// Xenon's 2026, told inside Xenon: a full-screen story the reader moves on (buttons, arrows, a tap on
// either side, a swipe), never a clock. It starts from the first button, goes through what was made and
// who helped, fills the screen with every Bit born this year and brings the person's own to the front.
// Bit's message of late December opens it (bit-companion/companion.js); year.js loads this file.
(() => {
  const CSS_HREF = 'components/YearStory/YearStory.css';
  const SWIPE_PX = 48;
  const BACK_SHARE = 0.3; // of the width, on the left: a tap there goes back
  // Two screens hold two steps each: the heart and the names on it, the crowd and the own Bit.
  const STEPS = Object.freeze({ heart: 4, names: 5, crowd: 6, you: 7, end: 8 });
  const LAST = STEPS.end;
  const SPRITE = Object.freeze({ x: 2, y: 2, w: 18 }); // the player's stage against the crowd's box, in cells
  const BLACK = '#0a0a0a';
  let ui = null;
  let sheet = null;

  const say = (key, vars = {}) => String(t(key)).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  const code = () => (typeof lang === 'string' ? lang : 'en');
  const num = (n) => Number(n).toLocaleString(code());
  const date = (day) => new Date(`${day}T12:00:00`).toLocaleDateString(code(), { day: 'numeric', month: 'long' });
  const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
    || document.body.classList.contains('low-power-gpu') || document.body.classList.contains('perf-mode');

  function styles() {
    if (sheet) return sheet;
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: CSS_HREF });
    sheet = new Promise((done) => { link.onload = done; link.onerror = done; });
    document.head.append(link);
    return sheet;
  }

  // The person's own Bit in words, or nothing before it is born.
  function yours(bit) {
    if (!bit?.hatched || !bit.genes) return null;
    const number = bit.number ? say('mybit_number', { n: num(bit.number) }) : '';
    const name = (typeof bit.name === 'string' && bit.name.trim()) || '';
    const days = bit.recap?.year?.days;
    const together = days > 0 && window.BitRecap ? window.BitRecap.counted(say, num, 'mybit_recap_days', days, code()) : '';
    return {
      title: name ? say('year_you_named', { name }) : say('year_you_h'),
      line: [number, together].filter(Boolean).join(', '),
      caption: [name, number].filter(Boolean).join(', ') || say('mybit_title'),
    };
  }

  function key(cls, text, run, signal) {
    const b = window.YearScenes.el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', run, { signal });
    return b;
  }

  // Every name on the screen, as large as they all fit.
  function fitNames(list) {
    for (let px = 43; px >= 12; px--) {
      list.style.setProperty('--fit', `${px}px`);
      if (list.scrollHeight <= list.clientHeight) return;
    }
  }

  function build() {
    const { el } = window.YearScenes;
    const S = window.YearScenes;
    const stop = new AbortController();
    const { signal } = stop;
    const state = window.BitApp?.state();
    const you = yours(state);
    const bit = you ? state : null;
    const root = el('div', 'ys');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', say('year_story'));
    root.tabIndex = -1;
    const first = S.first(say);
    const names = S.names(say);
    const crowd = S.crowd(say, you, typeof hubSettings === 'object' && hubSettings?.bitAi === false);
    const end = window.YearEnd.build({ bit, you, say, signal, leave: close });
    const scenes = [first.node, S.may(say), S.grow(say, date), S.made(say), names.node, crowd.node, end.node];
    const mic = window.YearMic.make(root, { label: say('year_mic'), signal, onPress: first.heard });
    const dots = Array.from({ length: LAST + 1 }, () => el('span'));
    const shut = key('ys-x', '', close, signal);
    shut.setAttribute('aria-label', say('close'));
    const bar = el('div', 'ys-dots', ...dots);
    bar.setAttribute('aria-hidden', 'true');
    const heard = el('p', 'ys-sr');
    heard.setAttribute('aria-live', 'polite');
    const u = {
      root, scenes, mic, dots, heard, crowd, thanks: names, names: names.list, end, you, stop, signal, at: 0, player: null,
      back: key('ys-key', say('year_back'), () => go(u.at - 1), signal),
      next: key('ys-key is-main', say('year_next'), () => (u.at === LAST ? close() : go(u.at + 1)), signal),
    };
    root.append(...scenes, mic.node, el('div', 'ys-bar', bar, shut), el('div', 'ys-nav', u.back, u.next), heard);
    u.heart = window.YearHeart.make(names.canvas, { word: names.word, press: names.press, background: BLACK, still, signal });
    names.press.addEventListener('click', () => u.heart.thump(), { signal });
    u.flock = window.YearCrowd.make(crowd.canvas, {
      count: window.YearData.BORN, background: BLACK, still, signal, own: bit ? own(bit) : null,
    });
    return u;
  }

  // Its look on the crowd's black, and its place: the number it was born with, the last one for a
  // number past the crowd's and for a Bit born without the hub.
  function own(bit) {
    const X = window.Xenon;
    const born = window.YearData.BORN;
    return {
      look: X.bitLook.lookOf(bit.genes, { worn: X.bitWardrobe.outfit(bit.worn || []), background: BLACK }),
      index: (bit.number > 0 && bit.number <= born ? bit.number : born) - 1,
    };
  }

  const sceneAt = (at) => at - (at >= STEPS.names) - (at >= STEPS.you);

  // What the crowd stays clear of: the words of its step, the bar and the keys.
  function measure(u) {
    const keys = [...u.root.querySelectorAll('.ys-bar, .ys-nav .ys-key:not([hidden])')].map((n) => n.getBoundingClientRect());
    u.flock.fit([u.crowd.words.getBoundingClientRect(), ...keys], room(u).concat(keys));
  }

  // The own Bit and its words, with nobody standing in the gap between the two.
  function room(u) {
    const boxes = [...u.crowd.room.children].map((n) => n.getBoundingClientRect());
    const [first, second] = boxes;
    if (!second || second.left < first.right) return boxes; // no Bit yet, or the words are under it
    return [first, new DOMRect(first.right, second.top, second.right - first.right, second.height)];
  }

  function meet(u) {
    const { figure } = u.crowd;
    if (!figure) { u.flock.part(null); return; }
    const r = figure.getBoundingClientRect();
    const cell = r.width / SPRITE.w;
    const side = window.YearCrowd.BOX.side;
    figure.classList.remove('is-here');
    u.flock.part({ left: r.left + SPRITE.x * cell, top: r.top + SPRITE.y * cell, width: side * cell }, () => {
      if (ui !== u || u.at !== STEPS.you) return;
      if (!u.player) u.player = window.BitApp.mount(figure, { mood: 'idle', look: () => own(window.BitApp.state()).look, hold: [] });
      figure.classList.add('is-here');
      u.flock.handOver();
      u.player?.play('hello');
      cheer(u);
    });
  }

  function cheer(u) {
    const r = u.crowd.figure.getBoundingClientRect();
    u.flock.cheer(r.left + r.width / 2, r.top + r.height * 0.7);
  }

  // The own Bit's step: coming back from the last screen it is still there, as it was left.
  function stepOut(u, from) {
    if (from === LAST && u.crowd.figure?.classList.contains('is-here')) { u.flock.resume(); return; }
    if (from !== STEPS.crowd) measure(u);
    meet(u);
  }

  // The heart grows for who arrives, and gives way to the names and back.
  function thank(u, from) {
    const { at } = u;
    const { node } = u.thanks;
    if (at !== STEPS.heart && at !== STEPS.names) { u.heart.stop(); return; }
    node.dataset.step = at === STEPS.names ? 'names' : 'heart';
    node.dataset.sheet = at === STEPS.names ? 'heart' : 'black';
    if (from !== STEPS.heart && from !== STEPS.names) u.heart.fit();
    if (at === STEPS.heart) { if (from === STEPS.names) u.heart.shrink(); else u.heart.grow(); }
    else if (from === STEPS.heart) u.heart.swell();
    else u.heart.full();
  }

  function enter(u, from) {
    const { at } = u;
    thank(u, from);
    u.crowd.node.dataset.step = at >= STEPS.you ? 'you' : 'crowd';
    if (at === STEPS.crowd) {
      const total = window.YearData.BORN;
      const count = (n) => { u.crowd.number.textContent = num(n); };
      count(total); // its room is measured with the whole number in it
      measure(u);
      if (from === STEPS.you) u.flock.close();
      else u.flock.fill((n) => { if (u.at === STEPS.crowd) count(n); });
    } else if (at === STEPS.you) stepOut(u, from);
    else u.flock.stop();
    if (at >= STEPS.crowd - 1) u.end.prepare();
    if (at === LAST) u.end.seen();
  }

  function paint(u, from, now = false) {
    const { at } = u;
    u.scenes.forEach((scene, i) => {
      scene.classList.toggle('is-shown', i <= sceneAt(at));
      scene.inert = i !== sceneAt(at);
    });
    u.dots.forEach((dot, i) => { dot.classList.toggle('is-done', i <= at); });
    const scene = u.scenes[sceneAt(at)];
    u.back.hidden = at === 0;
    u.next.textContent = say(at === LAST ? 'close' : 'year_next');
    enter(u, from);
    u.root.dataset.now = scene.dataset.sheet;
    const title = at === STEPS.you ? u.crowd.room.querySelector('h2') : scene.querySelector('h2');
    u.heard.textContent = at === STEPS.crowd ? say('year_crowd_h', { n: num(window.YearData.BORN) })
      : at === STEPS.names ? say('year_names_list') : title.textContent;
    u.mic.place(scene, now);
  }

  function go(to) {
    const u = ui;
    if (!u || to < 0 || to > LAST || to === u.at) return;
    const from = u.at;
    u.at = to;
    paint(u, from);
    // What was pressed may be gone, or out of reach, on the screen it led to.
    const held = document.activeElement;
    if (held?.closest?.('.ys-nav') && !held.hidden) return;
    u.next.focus({ preventScroll: true });
  }

  // A tap on the left goes back, anywhere else goes on, and a swipe does the same. Buttons and the names
  // being selected keep their own meaning.
  function touch(u) {
    let down = null;
    const on = (type, fn) => u.root.addEventListener(type, fn, { signal: u.signal });
    on('pointerdown', (e) => {
      const key = e.target.closest('button, a');
      // The big ones can start a swipe with a finger; a tap on them stays a press.
      const big = e.pointerType === 'touch' && key?.matches('.ys-mic, .ys-you-bit, .ys-heart-press');
      down = key && !big ? null : { x: e.clientX, y: e.clientY, key };
    });
    on('pointercancel', () => { down = null; });
    on('pointerup', (e) => {
      if (!down) return;
      const [dx, dy] = [e.clientX - down.x, e.clientY - down.y];
      const pressed = down.key;
      down = null;
      if (String(window.getSelection())) return;
      const r = u.root.getBoundingClientRect();
      if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) go(u.at + (dx < 0 ? 1 : -1));
      else if (!pressed && Math.abs(dx) < 10 && Math.abs(dy) < 10) go(u.at + (e.clientX - r.left < r.width * BACK_SHARE ? -1 : 1));
    });
    on('keydown', (e) => {
      if (e.key === 'ArrowRight') go(u.at + 1);
      else if (e.key === 'ArrowLeft') go(u.at - 1);
    });
  }

  function resized(u) {
    fitNames(u.names);
    if (sceneAt(u.at) === STEPS.heart) u.heart.fit();
    u.mic.place(u.scenes[sceneAt(u.at)], true);
    if (u.at === LAST) u.crowd.figure?.classList.remove('is-here'); // measured again on the way back
    if (u.at !== STEPS.crowd && u.at !== STEPS.you) return;
    measure(u);
    if (u.at === STEPS.you) meet(u);
  }

  async function open() {
    if (ui) return;
    await styles();
    if (ui) return;
    const u = build();
    ui = u;
    document.body.append(u.root);
    window.ambientFreeze?.('year-story', true);
    fitNames(u.names);
    paint(u, -1, true);
    touch(u);
    u.crowd.figure?.addEventListener('click', () => { u.player?.play('cheer'); cheer(u); }, { signal: u.signal });
    let seen = false; // the first call says the size it already has
    const watch = new ResizeObserver(() => { if (seen) resized(u); seen = true; });
    watch.observe(u.root);
    u.signal.addEventListener('abort', () => watch.disconnect(), { once: true });
    u.letGo = window.DialogFocus?.hold(u.root, { start: u.next, onEsc: close });
  }

  function close() {
    const u = ui;
    if (!u) return;
    ui = null;
    u.stop.abort();
    u.flock.stop();
    u.player?.destroy();
    u.root.remove();
    u.letGo?.();
    window.BitApp?.sweep();
    window.ambientFreeze?.('year-story', false);
  }

  window.XenonInterrupts?.registerOverlay('.ys');
  window.YearStory = Object.freeze({ open, close, yours });
})();

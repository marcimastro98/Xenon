'use strict';
// A new Bit's birth, on a stage of its own over the whole screen, never in its room: the little computer
// it lives in waits there switched off, and pressing it is the one way on: no "later" (27 Nov 2026). The
// one other button is for a person who wants no Bit and no AI at all (30 Nov 2026, bit-ai-switch.js). Only
// when it cannot boot (no hub yet) does a Close show, so nobody is held on a stage that cannot finish. Pressed, it boots (the lines it types under it), it shakes,
// flashes and comes apart into the Bit (birth-fx.js draws all of that), and the Bit says hello with a
// line of its own on what it is there for, the same for the same Bit (its seed picks it). Then a short talk
// (birth-talk.js): its name, its page, the other screens; and it flies to its place. While the stage
// is up no other Bit of the page shows ('xenon-bit-birth', which companion.js, desk.js and moments.js
// follow), so the Bit appears once: when it is born.
// Opened by itself once (companion.js meetRoom), by a tap on the computer in the top bar and from its room.
(() => {
  const CSS_HREF = 'components/BitCompanion/BitBirth.css';
  const LINES = 12; // mybit_born_1..12
  const BOOT_LINES = ['mybit_boot_1', 'mybit_boot_2', 'mybit_boot_3'];
  // ms: when each line starts, one character typed, the boot (its last line typed before it ends), the
  // fade with no flight; and how long its hello stays before the talk, by its length: a look, then about
  // 16 letters a second, never under or over `read`. A hello gone in 1.6 s could not be read (27 Nov 2026).
  const BEATS = Object.freeze({ lines: Object.freeze([0, 900, 1700]), type: 26, boot: 2700, leave: 320, read: Object.freeze([4000, 11000]), look: 1800, letter: 60 });
  const readMs = (text) => Math.min(BEATS.read[1], Math.max(BEATS.read[0], BEATS.look + [...text].length * BEATS.letter));
  let ui = null;
  let styled = false;
  let count = 0;

  const say = (key, vars = {}) => String(t(key)).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  const num = (n) => Number(n).toLocaleString(typeof lang === 'string' ? lang : 'en');
  const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  const told = (out) => { if (out?.ok && out.bit && window.BitApp) window.BitApp.heard(out.bit); };
  const tell = () => dispatchEvent(new CustomEvent('xenon-bit-birth'));

  async function post(path, body) {
    try {
      const res = await fetch(`${typeof SERVER === 'string' ? SERVER : ''}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
      return (await res.json().catch(() => null)) || { ok: false, error: 'offline' };
    } catch { return { ok: false, error: 'offline' }; }
  }

  function styles() {
    if (styled) return;
    styled = true;
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: CSS_HREF }));
  }

  /** The line a Bit says when it is born: one of LINES, always the same for the same seed. */
  function lineFor(bit) {
    let h = 0;
    for (const ch of String(bit?.seed || bit?.number || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return `mybit_born_${(h % LINES) + 1}`;
  }

  function button(cls, text, onClick, signal) {
    const b = Object.assign(makeEl('button', cls, text), { type: 'button' });
    b.addEventListener('click', onClick, { signal });
    return b;
  }

  function later(u, fn, ms) {
    const id = setTimeout(() => { if (ui === u && !u.signal.aborted) fn(); }, ms);
    u.signal.addEventListener('abort', () => clearTimeout(id), { once: true });
  }

  // The figure on the stage: the computer (switched off, 'pcOff'), or the Bit once born. A new button
  // each time, so the player of the one before goes with it.
  function stand(u, hatched) {
    u.sprite?.remove();
    window.BitApp?.sweep();
    const sprite = button('bbirth-bit', '', () => (u.phase === 'egg' ? go() : u.player?.poke()), u.signal);
    sprite.setAttribute('aria-label', say(hatched ? 'mybit_poke' : 'mybit_hatch'));
    if (!hatched) sprite.dataset.hatch = '';
    u.figure.append(sprite);
    u.sprite = sprite;
    const hold = window.BitApp ? window.BitApp.TILE_HOLD.filter((name) => name !== 'overlay-frozen') : [];
    u.player = window.BitApp?.mount(sprite, { mood: hatched ? 'idle' : 'pcOff', fidgets: hatched, look: () => window.BitApp.personal(), hold }) || null;
  }

  // The lines the computer types under it, one after the other (whole, without motion).
  function typeLines(u, log) {
    BOOT_LINES.forEach((key, i) => { later(u, () => {
      const row = makeEl('li', '', '');
      log.append(row);
      const text = say(key);
      if (still()) { row.textContent = text; return; }
      let n = 0;
      const step = () => { row.textContent = text.slice(0, ++n); if (n < text.length) later(u, step, BEATS.type); };
      step();
    }, still() ? 0 : BEATS.lines[i]); });
  }

  async function go() {
    const u = ui;
    if (u?.phase !== 'egg') return;
    u.phase = 'boot';
    const ready = post('/api/bit/hatch', {}).then((out) => { if (!out.ok) throw out; return out; });
    const log = makeEl('ol', 'bbirth-log');
    u.title.hidden = true;
    u.words.replaceChildren(u.title, log);
    u.root.focus({ preventScroll: true }); // nothing to press while it boots: the focus stays on the stage
    typeLines(u, log);
    u.fx = still() ? null : window.BitBirthFx?.start(u.root, u.figure, u.signal) || null;
    if (u.fx) { u.sprite.remove(); u.sprite = null; window.BitApp?.sweep(); } // the canvas draws it now
    else if (u.sprite) { delete u.sprite.dataset.hatch; u.player?.setMood('egg'); } // still: its screen comes on at once
    if (u.fx) await u.fx.boot(BEATS.boot, ready);
    let out;
    try { out = await ready; } catch (err) { if (ui === u) fail(u, err); return; }
    if (ui !== u) return;
    told(out); // nothing else shows it while the stage is up
    if (u.fx) {
      await u.fx.flash();
      u.words.replaceChildren(u.title);
      u.shape = await u.fx.morph(window.BitApp?.personal());
      await u.fx.land(u.shape);
    }
    if (ui === u) born(u, window.BitApp?.state() || out.bit);
  }

  // It could not boot: switched off again, why, and pressing it tries again; Close is there from now on.
  function fail(u, err) {
    u.fx?.stop();
    u.fx = null;
    u.phase = 'egg';
    u.failed = true;
    u.title.hidden = false;
    u.hint.textContent = say('mybit_birth_retry'); // not "switch it on" over a line saying it could not
    u.words.replaceChildren(u.title, u.lead, u.hint, u.note, u.acts);
    u.note.textContent = say(err?.error === 'waiting' ? 'mybit_hatch_wait' : 'mybit_hatch_failed');
    stand(u, false);
    u.sprite.focus({ preventScroll: true });
  }

  function born(u, bit) {
    u.phase = 'born';
    u.fx?.clear();
    stand(u, true);
    u.player?.play('hello');
    const look = window.BitApp?.personal();
    if (look?.accent) u.root.style.setProperty('--bbirth-ink', look.accent);
    const hello = say(lineFor(bit));
    const number = makeEl('p', 'bbirth-number', bit?.number ? say('mybit_number', { n: num(bit.number) }) : say('mybit_local'));
    // Next goes on sooner; nobody has to press it. Reading takes as long with reduced motion.
    const next = button('bitc-seg-btn is-main', say('mybit_guide_next'), () => where(u), u.signal);
    const acts = makeEl('div', 'bitc-acts');
    acts.append(next);
    const box = makeEl('section', 'bbirth-where');
    box.append(acts);
    u.bubble.replaceChildren(makeEl('p', 'bbirth-say is-hello', hello));
    u.words.replaceChildren(u.title, number, box);
    next.focus({ preventScroll: true });
    later(u, () => where(u, true), readMs(hello));
  }

  // The talk after its hello (birth-talk.js): its name, its page, the other screens. Esc or its last
  // answer leaves with what is chosen so far. Once: Next or the time after the hello, whichever comes first.
  function where(u, auto = false) {
    if (u.phase !== 'born') return;
    u.phase = 'where';
    if (window.BitBirthTalk) window.BitBirthTalk.start(u, { done: () => leave() }, { auto });
    else leave();
  }

  // Where it went: the clock in the top bar; none when it is hidden.
  function landing() {
    const btn = window.BitCompanion?.spots?.().chip;
    return btn?.querySelector('svg') ? btn : null;
  }

  // The page goes on under the stage: the other Bits come back and what waited for it opens. False in
  // "widgets only": the page leaves for the hidden driver page (layers-shell.js), stage and all.
  function letGo(u) {
    u.phase = 'leaving';
    u.free = true;
    tell();
    return window.LayersShell?.leaving?.() !== true;
  }

  // Out with no Bit to fly anywhere (declined, or an egg that did not boot): at once when nothing is coming.
  function dismiss(u) {
    if (ui !== u || u.phase === 'leaving' || !letGo(u)) return;
    const next = window.XenonFirstMake?.covering?.();
    if (next) next.then(() => { if (ui === u) close(); });
    else close();
  }

  // Done: the room's own setup asks nothing more (prefs.setup), the other Bits come back, and this one
  // flies to its place while the stage fades.
  async function leave() {
    const u = ui;
    if (!u || (u.phase !== 'where' && u.phase !== 'born')) return;
    u.phase = 'leaving';
    const out = await post('/api/bit/prefs', { setup: true, met: true });
    if (ui !== u) return;
    if (out.ok) told(out);
    if (!letGo(u)) return;
    // The widget step may be next (js/first-run/first-make.js): the stage stays until its window covers it.
    const next = window.XenonFirstMake?.covering?.();
    const covered = !!next && await next;
    if (ui !== u) return;
    if (covered) { close(); return; } // with the window there the Bit has no bar to fly to
    const target = landing();
    u.root.classList.add('is-leaving');
    if (u.fx && u.shape && target && !still()) {
      target.classList.add('bbirth-arriving');
      u.sprite?.remove();
      window.BitApp?.sweep();
      try { await u.fx.fly(u.shape, target.querySelector('svg')); } finally { target.classList.remove('bbirth-arriving'); }
      window.BitApp?.playerFor(target)?.play('hop');
    } else if (!still()) await new Promise((r) => setTimeout(r, BEATS.leave));
    if (ui === u) close();
  }

  function onEsc() {
    if (!ui) return;
    if (ui.phase === 'egg' && ui.failed) dismiss(ui);
    else if (ui.phase === 'born' || ui.phase === 'where') leave();
  }

  // While it is up no notice talks over it (toast.js holds them as it does for the first-run question);
  // only the stage that set the class lets it go.
  function hush(u, on) {
    const c = document.body.classList;
    if (on && !c.contains('first-run-asking')) { c.add('first-run-asking'); u.hushed = true; } else if (!on && u.hushed) c.remove('first-run-asking');
  }

  /** Opens the stage for a Bit not yet born; false when there is none to be born. */
  function open() {
    if (ui) return true;
    const bit = window.BitApp?.state();
    if (bit?.ok !== true || bit.hatched || !window.BitApp) return false;
    styles();
    const stop = new AbortController();
    const root = makeEl('div', 'bbirth');
    // Inside the melt of the first question (view-melt.js) its ground is there at once: fading in, it let the
    // dashboard show through the melt.
    if (document.documentElement.classList.contains('xenon-melting')) root.classList.add('is-melted');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.tabIndex = -1;
    const title = makeEl('h2', 'bbirth-title', say('mybit_egg_label'));
    title.id = `bbirth-title-${++count}`;
    root.setAttribute('aria-labelledby', title.id);
    const figure = makeEl('div', 'bbirth-figure');
    // What it says, in a comic balloon over its head; the room is there from the start, so it never moves.
    const bubble = makeEl('div', 'bbirth-bubble');
    const words = makeEl('div', 'bbirth-words');
    for (const node of [bubble, words]) node.setAttribute('aria-live', 'polite');
    const note = makeEl('p', 'bbirth-note');
    const u = { root, figure, bubble, words, title, note, phase: 'egg', stop, signal: stop.signal, sprite: null, player: null, fx: null, cells: null, free: false, failed: false };
    u.lead = makeEl('p', 'bbirth-lead', say(bit.founder ? 'mybit_card_text' : 'mybit_birth_line')); // a Founder reads why it has the mark
    u.hint = makeEl('p', 'bbirth-hint', say('mybit_birth_press'));
    u.acts = makeEl('div', 'bitc-acts');
    u.acts.append(button('bitc-seg-btn', say('close'), () => dismiss(u), u.signal));
    u.hands = { say, num, post, told, signal: u.signal, note: (text) => { note.textContent = text; } };
    words.append(title, u.lead, u.hint, note);
    // The one way out before it boots: Xenon with no Bit and no AI at all (bit-ai-switch.js); gone once it boots.
    if (window.BitAiSwitch) words.append(button('bit-quiet-btn bbirth-skip', say('bitai_skip'), () => decline(u), u.signal));
    const hero = makeEl('div', 'bbirth-hero');
    hero.append(bubble, figure);
    const scene = makeEl('div', 'bbirth-scene');
    scene.append(hero, words);
    root.append(makeEl('div', 'bbirth-back'), scene);
    document.body.append(root);
    ui = u;
    stand(u, false);
    u.letGo = window.DialogFocus ? window.DialogFocus.hold(root, { start: u.sprite, onEsc }) : null;
    if (!u.letGo) u.sprite.focus({ preventScroll: true });
    hush(u, true);
    tell();
    return true;
  }

  // No Bit and no AI: the stage closes and they are switched off; Settings → Bit turns them on again.
  function decline(u) {
    if (ui !== u || u.phase !== 'egg') return;
    window.BitAiSwitch?.decline();   // first: what opens next already knows there is no Bit
    dismiss(u);
  }

  function close() {
    const u = ui;
    if (!u) return;
    ui = null;
    u.stop.abort();
    u.fx?.stop();
    hush(u, false);
    u.root.remove();
    u.letGo?.();
    window.BitApp?.sweep();
    tell();
  }

  if (window.XenonInterrupts) window.XenonInterrupts.registerOverlay('.bbirth');
  window.BitBirth = Object.freeze({
    open, close, lineFor, readMs, BEATS, LINES,
    /** True while the stage keeps every other Bit of the page away. */
    showing: () => !!ui && !ui.free,
  });
  // This file comes only for a Bit still to be born (companion.js): its look comes with it, so a stage that
  // opens inside the melt of the first question is drawn whole from its first frame.
  styles();
})();

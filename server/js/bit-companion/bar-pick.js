'use strict';
// Where the person's own Bit stands on the dashboard, as pictures: the full top bar and the minimal one
// (tools/bit-bar-shots, server/assets/bit/bar-<bar>-<language>.webp, in the app's language), each with this
// Bit drawn live in its place by the clock, and Hidden. The dashboard has no corner Bit any more (27 Nov 2026): it lives in the bar or nowhere.
// A picture is the place AND the bar: picking it puts Bit there (prefs.place 'topbar') and switches the
// dashboard to that bar (updateTopbarStyle, js/settings/topbar-clock.js), which also brings a hidden bar
// back. Used by a new Bit's talk (birth-talk.js) and its room's drawer (room-panels.js).
(() => {
  const CSS_HREF = 'components/BitCompanion/BitBars.css';
  const PICTURES = 'assets/bit/';
  const BARS = ['full', 'minimal'];
  // The bars are shot in every language of the app; any other language sees the English ones.
  const LANGS = ['en', 'it', 'de', 'es', 'fr', 'nl', 'pt', 'ru', 'ja', 'ko', 'zh'];
  // Where Bit's place falls in each picture, by bar and language (the date's width moves it): its centre and
  // its width, as fractions of the picture. tools/bit-bar-shots/shoot.mjs measures them when it shoots the
  // pictures and says when they moved.
  const SPOTS = Object.freeze({
    'full-en': { x: 0.35, y: 0.385, w: 0.027 },
    'full-it': { x: 0.342, y: 0.385, w: 0.027 },
    'full-de': { x: 0.341, y: 0.385, w: 0.027 },
    'full-es': { x: 0.342, y: 0.385, w: 0.027 },
    'full-fr': { x: 0.339, y: 0.385, w: 0.027 },
    'full-nl': { x: 0.345, y: 0.385, w: 0.027 },
    'full-pt': { x: 0.338, y: 0.385, w: 0.027 },
    'full-ru': { x: 0.337, y: 0.385, w: 0.027 },
    'full-ja': { x: 0.337, y: 0.385, w: 0.027 },
    'full-ko': { x: 0.337, y: 0.385, w: 0.027 },
    'full-zh': { x: 0.334, y: 0.385, w: 0.027 },
    'minimal-en': { x: 0.302, y: 0.344, w: 0.027 },
    'minimal-it': { x: 0.308, y: 0.344, w: 0.027 },
    'minimal-de': { x: 0.307, y: 0.344, w: 0.027 },
    'minimal-es': { x: 0.308, y: 0.344, w: 0.027 },
    'minimal-fr': { x: 0.306, y: 0.344, w: 0.027 },
    'minimal-nl': { x: 0.312, y: 0.344, w: 0.027 },
    'minimal-pt': { x: 0.305, y: 0.344, w: 0.027 },
    'minimal-ru': { x: 0.304, y: 0.344, w: 0.027 },
    'minimal-ja': { x: 0.303, y: 0.344, w: 0.027 },
    'minimal-ko': { x: 0.303, y: 0.344, w: 0.027 },
    'minimal-zh': { x: 0.3, y: 0.344, w: 0.027 },
  });
  let styled = false;

  function styles() {
    if (styled || typeof document === 'undefined') return;
    styled = true;
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: CSS_HREF }));
  }

  /** The dashboard's bar now: 'full', 'minimal', or 'none' when it is hidden. */
  function barNow() {
    const s = typeof hubSettings !== 'undefined' && hubSettings ? hubSettings : {};
    if (s.dashboardLayout?.topbarHidden === true) return 'none';
    return s.topbarStyle === 'full' ? 'full' : 'minimal';
  }

  /** What is pressed: the bar Bit stands in, or 'off'; nothing while it is in a bar that is hidden. */
  function pickedOf(p) {
    if (p.place === 'off') return 'off';
    const bar = barNow();
    return bar === 'none' ? '' : bar;
  }

  /** The picture of `style` in the page's language: its name, and the key of its spot. */
  function shotOf(style) {
    const code = typeof lang === 'string' && LANGS.includes(lang) ? lang : 'en';
    return `${style}-${code}`;
  }

  // The picture with this Bit in its place, live and at the picture's scale.
  function picture(style) {
    const pic = makeEl('span', 'bitc-bar-pic');
    const img = makeEl('img', 'bitc-bar-img');
    const shot = shotOf(style);
    img.src = `${PICTURES}bar-${shot}.webp`;
    img.alt = '';
    img.decoding = 'async';
    const spot = SPOTS[shot];
    const bit = makeEl('span', 'bitc-bar-bit');
    for (const [k, v] of Object.entries(spot)) bit.style.setProperty(`--bitc-bar-${k}`, String(v));
    pic.append(img, bit);
    const hold = window.BitApp ? window.BitApp.TILE_HOLD.filter((name) => name !== 'overlay-frozen') : [];
    window.BitApp?.mount(bit, { mood: 'idle', fidgets: true, look: () => window.BitApp.personal(), hold });
    return pic;
  }

  function card(style, h) {
    const b = makeEl('button', 'bitc-bar-card');
    b.type = 'button';
    b.dataset.value = style;
    b.append(picture(style), makeEl('span', 'bitc-bar-name', h.say(`mybit_bar_${style}`)));
    return b;
  }

  function paint(box, p) {
    const picked = pickedOf(p);
    for (const b of box.querySelectorAll('[data-value]')) b.setAttribute('aria-pressed', String(b.dataset.value === picked));
    const hidden = box.querySelector('.bitc-bars-note');
    if (hidden) hidden.hidden = !(barNow() === 'none' && p.place !== 'off');
  }

  /**
   * The pictures and Hidden, under `title`.
   * @param {object} p the Bit's prefs (GET /api/bit)
   * @param {{ say: Function, signal: AbortSignal }} h the hands of the room or of the stage
   * @param {{ title: string, setPref: (patch: object, h: object) => Promise<void>, picked?: (value: string) => void }} ui
   *   setPref saves the place (room-panels.js); picked hears every pick after it is saved
   * @returns {HTMLElement}
   */
  function build(p, h, ui) {
    styles();
    const box = makeEl('div', 'bitc-bars');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', ui.title);
    box.append(makeEl('span', 'bitc-choice-title', ui.title));
    const row = makeEl('div', 'bitc-bars-row');
    row.append(...BARS.map((style) => card(style, h)));
    const off = makeEl('button', 'bitc-seg-btn bitc-bars-off', h.say('mybit_place_off'));
    off.type = 'button';
    off.dataset.value = 'off';
    const note = makeEl('p', 'bitc-line bitc-bars-note', h.say('mybit_bar_hidden'));
    box.append(row, off, note);
    let now = { ...p };
    paint(box, now);
    // The bar first: a room drawn again on the saved place (room.js) shows the bar already switched.
    async function pick(value) {
      const place = value === 'off' ? 'off' : 'topbar';
      if (value !== 'off' && barNow() !== value && typeof updateTopbarStyle === 'function') updateTopbarStyle(value);
      if (place !== now.place) await ui.setPref({ place }, h);
      now = { ...now, ...(window.BitApp?.state()?.prefs || {}) };
      paint(box, now);
      if (now.place === place) ui.picked?.(value); // not saved: the note says why (setPref), and it stays
    }
    for (const b of box.querySelectorAll('[data-value]')) b.addEventListener('click', () => pick(b.dataset.value), { signal: h.signal });
    return box;
  }

  window.BitBarPick = Object.freeze({ build, barNow, SPOTS, BARS, LANGS });
})();

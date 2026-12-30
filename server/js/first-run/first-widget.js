'use strict';

// A new install's first widget, with Bit beside the real buttons: Edit dashboard, Add widget, then Done.
// People left without having understood what the dashboard is or how to change it (hub, Dec 2026:
// 198 of 407 new installs placed a widget in their first week). Nobody reads a tour, so there is
// none: one short line at a time, next to the thing to press, and it moves on when they press it.
//
// By itself once in an install's life (the hint `edit`, js/xenon-hints.js), after the first
// questions and Bit's birth. "Not now" closes it; the button stays lit and pressing it starts the
// guide again from there (js/dashboard-layout/edit-dashboard.js, which loads this file while the
// guide is on). It never covers a window somebody opened: it steps aside and comes back.
(() => {
  const CSS_HREF = 'components/FirstWidget/FirstWidget.css';
  const MAKE = 'js/first-run/first-make.js';
  const LOOK_MS = 300;          // how often it looks at what the person did, only while it is up
  const UNHEEDED_MS = 120000;   // nobody at the screen: it goes, as with "Not now"
  const END_MS = 8000;
  const PRIORITY = 45;          // before the notes of the version and every message: it is their own setup
  const GAP = 14;               // px between it and the button it speaks of
  const EDGE = 12;              // px kept from the edges of the window
  const BUTTON = '#layout-edit-toggle';
  const DONE = '.layout-dock-bar .layout-chip.primary';
  const BARS = '.layout-dock, .edge-rail, .topbar';   // what those buttons are on
  const CALM = 'is-first-edit';   // on the body: the editor's other tools wait until it is gone (FirstWidget.css)

  // Each step: the button it stands by, its two lines, and the word that closes it.
  const STEPS = Object.freeze({
    start: { at: BUTTON, title: 'first_widget_start', line: 'first_widget_start_line', close: 'bm_not_now' },
    add: { at: '.layout-dock-add', title: 'first_widget_add', line: 'first_widget_add_line', close: 'bm_not_now' },
    done: { at: DONE, title: 'first_widget_done', line: 'first_widget_done_line', close: 'rn_ok' },
    placed: { at: DONE, title: 'first_widget_done', line: 'first_widget_placed_line', close: 'rn_ok' },   // a stacked page: its tiles cannot be dragged
    page: { at: DONE, title: 'first_widget_done', line: 'first_widget_page_line', close: 'rn_ok' },   // the page was full: it is on a new one
    end: { at: BUTTON, title: 'first_widget_end', line: 'first_widget_end_line', close: 'rn_ok' },
  });

  let ui = null;   // { root, title, line, close, step, lang, had, pages, edited, since, timer, stop }
  let styled = false;

  // The names of the buttons, as the buttons have them.
  const NAMES = Object.freeze({ '{edit}': 'layout_customize', '{add}': 'palette_title', '{done}': 'layout_exit' });

  const editing = () => document.body.classList.contains('layout-editing');
  const tiles = () => [...document.querySelectorAll('.pager-page .grid-stack-item:not(.grid-stack-placeholder)')];
  const idOf = (tile) => tile.getAttribute('gs-id') || tile;
  const added = () => tiles().filter((tile) => !ui.had.has(idOf(tile)));
  const locked = (tile) => tile.closest('.grid-stack')?.classList.contains('grid-stack-static') === true;
  const pages = () => document.querySelectorAll('.pager-page').length;
  const onScreen = (node) => { const r = node.getBoundingClientRect(); return r.width > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight; };
  const anchorOf = (step) => [...document.querySelectorAll(STEPS[step].at)].find(onScreen) || null;

  function styles() {
    if (styled) return;
    styled = true;
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: CSS_HREF }));
  }

  // Where the person is, read from the page: it follows them whichever way they went.
  function stepNow() {
    if (!editing()) return ui.edited ? 'end' : 'start';
    if (!ui.edited) Object.assign(ui, { edited: true, had: new Set(tiles().map(idOf)), pages: pages() });
    // A tile hidden or moved into a tab meanwhile is no longer one of theirs: added again, it counts.
    const now = new Set(tiles().map(idOf));
    if (now.size) for (const id of ui.had) if (!now.has(id)) ui.had.delete(id);
    const [tile] = added();
    if (!tile) return 'add';
    if (pages() > ui.pages) return 'page';
    return locked(tile) ? 'placed' : 'done';
  }

  // A window over the dashboard (the list of widgets, Settings, the Store). `data-up` is what the others
  // wait for (alerts/interrupt-queue.js), so it is taken off before asking about them; the look stays on.
  // A screen nobody has touched for a while (`away`) is not a window: there it goes by itself (UNHEEDED_MS).
  function covered() {
    ui.root.removeAttribute('data-up');
    const settings = document.getElementById('settings-overlay');
    return window.XenonInterrupts?.busy({ away: true }) === true || settings?.hidden === false;
  }

  const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

  /**
   * The first side of the button with room for the bubble, or over the button's own middle.
   * Pure, in layout px: `r` is the button, `bar` what it is on (never covered: it has other buttons),
   * `tile` the widget just placed, to leave in sight. `tip` is where along the bubble's side the button's centre falls.
   */
  function placeBy(r, w, h, W, H, bar = r, tile = null) {
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const clamp = (v, size, room) => Math.max(EDGE, Math.min(v, room - size - EDGE));
    const left = clamp(cx - w / 2, w, W);
    const top = clamp(cy - h / 2, h, H);
    // Over or under a bar: centred on the button, or pushed to one side of it to leave the new widget in sight.
    const along = (y) => [left, clamp(r.left - EDGE, w, W), clamp(r.right + EDGE - w, w, W)]
      .map((x) => ({ x, hides: tile ? overlap({ left: x, top: y, right: x + w, bottom: y + h }, tile) : 0 }))
      .reduce((best, one) => (one.hides < best.hides ? one : best)).x;
    const [under, over] = [bar.bottom + GAP, bar.top - GAP - h];
    const upright = [['below', along(under), under], ['above', along(over), over]];
    const aside = [['left', bar.left - GAP - w, top], ['right', bar.right + GAP, top]];
    // In a bar along the top or the bottom it goes over or under the bar; in a rail, beside it: never on the other buttons.
    const sides = cy < H / 4 || cy > H * 3 / 4 ? [...upright, ...aside] : [...aside, ...upright];
    const fits = ([, x, y]) => x >= EDGE && y >= EDGE && x + w <= W - EDGE && y + h <= H - EDGE;
    const [side, x, y] = sides.find(fits) || ['over', left, top];
    return { side, x: Math.round(x), y: Math.round(y), tip: Math.round(side === 'left' || side === 'right' ? cy - y : cx - x) };
  }

  function place(anchor) {
    const { root } = ui;
    // Rects read in screen px under the interface scale, left/top are written in layout px (grid/page-zoom.js).
    const z = window.XenonPageZoom ? window.XenonPageZoom.screenPerLayoutPx() : 1;
    const rect = (node) => {
      const s = node.getBoundingClientRect();
      return { left: s.left / z, top: s.top / z, right: s.right / z, bottom: s.bottom / z, width: s.width / z, height: s.height / z };
    };
    const tile = ui.edited && editing() ? added().find(onScreen) : null;
    const at = placeBy(rect(anchor), root.offsetWidth, root.offsetHeight, innerWidth / z, innerHeight / z, rect(anchor.closest(BARS) || anchor), tile ? rect(tile) : null);
    root.dataset.side = at.side;
    root.style.left = at.x + 'px';
    root.style.top = at.y + 'px';
    root.style.setProperty('--tip', at.tip + 'px');
  }

  // The dock and the "+" are built again as the layout changes: the ring follows the one on screen.
  function ring(anchor) {
    for (const node of document.querySelectorAll('.is-coached')) if (node !== anchor) node.classList.remove('is-coached');
    anchor?.classList.add('is-coached');
  }

  // A line with the buttons it names set apart: run into the sentence they read as broken words.
  function write(node, key) {
    node.replaceChildren(...t(key).split(/(\{\w+\})/).filter(Boolean).map((part) => (NAMES[part] ? makeEl('strong', 'fw-name', t(NAMES[part])) : part)));
  }

  function say(step) {
    Object.assign(ui, { step, lang: document.documentElement.lang, since: Date.now() });
    write(ui.title, STEPS[step].title);
    write(ui.line, STEPS[step].line);
    ui.root.setAttribute('aria-label', ui.title.textContent);
    ui.close.textContent = t(STEPS[step].close);
    window.BitApp?.playerFor(ui.root.querySelector('.bm-bit'))?.play(step === 'start' || step === 'add' ? 'hop' : 'happy');
  }

  function look() {
    if (!ui) return;
    const step = stepNow();
    // The way in was found, or put away with the rail it is on: nothing left to say.
    if (step === 'start' && !window.EditDashboard.guiding()) { close(); return; }
    if (step !== ui.step || document.documentElement.lang !== ui.lang) say(step);
    document.body.classList.toggle(CALM, editing());
    const over = covered();
    const anchor = over ? null : anchorOf(step);
    ui.root.classList.toggle('is-up', !!anchor);
    ui.root.toggleAttribute('data-up', !!anchor);
    ring(anchor);
    if (anchor) place(anchor);
    if (over) ui.since = Date.now();
    else if (Date.now() - ui.since > (step === 'end' ? END_MS : UNHEEDED_MS)) close();
  }

  function close() {
    if (!ui) return;
    clearInterval(ui.timer);
    ui.stop.abort();
    ui.root.remove();
    ui = null;
    document.body.classList.remove(CALM);
    ring(null);
    window.BitApp?.sweep();
  }

  // Closed by the person: a keyboard that was on it goes to the button it spoke of.
  function dismiss() {
    const back = ui.root.contains(document.activeElement) ? anchorOf(ui.step) : null;
    close();
    back?.focus({ preventScroll: true });
  }

  function build() {
    const root = makeEl('section', 'bm-card fw-coach');
    const head = makeEl('div', 'bm-head');
    const text = makeEl('div', 'bm-words');
    text.setAttribute('aria-live', 'polite');
    const title = makeEl('div', 'bm-title');
    const line = makeEl('div', 'bm-line');
    text.append(title, line);
    // Their own Bit, the one just born. With Bit switched off the words are enough.
    if (window.BitAiSwitch?.isOn() !== false && window.BitApp) {
      const face = makeEl('div', 'bm-bit');
      head.append(face);
      window.BitApp.mount(face, { mood: 'idle', fidgets: true, look: () => window.BitApp.personal() });
    }
    head.append(text);
    const foot = makeEl('div', 'bm-foot');
    const button = makeEl('button', 'bm-quiet');
    button.type = 'button';
    foot.append(button);
    root.append(head, foot);
    return { root, title, line, close: button };
  }

  /** Starts it from where the person is. False when there is no dashboard to edit here. */
  function show() {
    if (ui) return true;
    if (!window.EditDashboard?.available()) return false;
    styles();
    const stop = new AbortController();
    ui = { ...build(), step: '', lang: '', had: null, pages: 0, edited: false, since: Date.now(), timer: 0, stop };
    ui.close.addEventListener('click', dismiss, { signal: stop.signal });
    ui.root.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();   // or it would end edit mode too (js/main.js)
      dismiss();
    }, { signal: stop.signal });
    document.body.append(ui.root);
    // Right after a tap, not up to a look later; and the page may still be moving then, so the looks go on.
    document.addEventListener('click', () => requestAnimationFrame(look), { signal: stop.signal, capture: true });
    addEventListener('resize', look, { signal: stop.signal });
    ui.timer = setInterval(look, LOOK_MS);
    look();
    return true;
  }

  // The script of the widget step, once: settles when it is here, or could not come.
  let coming = null;
  function loadMake() {
    coming ||= window.XenonFirstMake ? Promise.resolve() : new Promise((resolve) => {
      const tag = Object.assign(document.createElement('script'), { src: MAKE });
      tag.addEventListener('load', resolve);
      tag.addEventListener('error', resolve);
      document.head.append(tag);
    });
    return coming;
  }

  // A widget of their own first (js/first-run/first-make.js), then where to add the others. `then` runs when
  // it is over, or at once where it was shown already or cannot be. Left halfway, the guide waits for the
  // next start: two things in a row to say no to would be one too many.
  async function makeFirst(then) {
    if (!window.XenonFirstMake) await loadMake();
    const opening = window.XenonHints?.once('make', () => window.XenonFirstMake?.open({ preset: window.UsageAskSteps?.preset?.(), onClose: (finished) => { if (finished) then(); } }) ?? false);
    window.XenonFirstMake?.expect(opening);   // said before anything is awaited: Bit's stage asks at once
    if (!await opening) then();
  }

  // By itself, once, as soon as nothing else is on the screen: the questions and Bit's birth come first. Right
  // after the birth it takes the stage's place, so its script is fetched before.
  function offer() {
    window.XenonInterrupts?.registerOverlay('.fw-coach[data-up]');
    const guide = () => { if (window.EditDashboard?.guiding() && !editing()) window.XenonHints?.once('edit', show); };
    let asked = false;
    const first = () => {
      if (asked || !window.EditDashboard?.guiding() || editing()) return;
      asked = true;
      makeFirst(guide);
    };
    addEventListener('xenon-bit-birth', () => {
      if (window.BitCompanion?.meeting?.() === true) loadMake(); else first();
    });
    window.XenonInterrupts?.whenIdle(first, { priority: PRIORITY, maxTries: Infinity });
  }

  window.FirstWidget = Object.freeze({ show, offer, close, placeBy, isUp: () => !!ui });
  offer();
})();

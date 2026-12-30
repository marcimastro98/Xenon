'use strict';

// The first widget of one's own, in the first minutes of a new install: three to pick from, Bit puts the
// real one together on a stage, the person writes their words or picks a color, and it goes on the
// dashboard or, where there is none, on the desktop. Then the three ways to make any other: Bit, Xenon
// Maker, code. No AI is asked and nothing leaves the PC. Once in an install's life (the hint `make`),
// after the first questions and Bit's birth; every part of it can be left with one press.
//
// On a dashboard js/first-run/first-widget.js asks for it, before its own guide. In "widgets only" the
// page leaves for the small driver page as soon as the first run ends: `hold` keeps it here until this is
// over (js/layers-shell/layers-shell.js asks `holds`), as Bit's birth does.
(() => {
  const STYLE = 'components/FirstMake/FirstMake.css';   // over the first run's own, which the page has
  const PARTS = [['js/first-run/first-make-kit.js', 'FirstMakeKit'], ['js/first-run/first-make-fields.js', 'FirstMakeFields'], ['js/first-run/first-make-stage.js', 'FirstMakeStage'], ['js/first-run/first-make-keep.js', 'FirstMakeKeep']];
  const PICTURES = 'assets/first-run/make-';
  const MAKER_URL = 'https://xenon-app.com/maker/';
  const GUIDE_URL = 'https://xenon-app.com/create/#mcp';
  const ART_PARTS = 6;
  const UNHEEDED_MS = 180000;    // nobody at the screen: it goes, as with "Not now"
  const HOLD_MS = 300000;        // the most the page waits for it to come, once Bit is born

  let ui = null;     // { root, box, preset, desk, dash, kind, values, stage, timer, release, onClose }
  let held = 0;      // the timer that lets the page go, 0 when nothing holds it
  let ready = null;

  const button = (className, words, press) => {
    const b = Object.assign(makeEl('button', className, words), { type: 'button' });
    b.addEventListener('click', press);
    return b;
  };
  const mark = (id) => window.XenonUsageMarks?.mark('start.' + id);
  const bitHere = () => window.BitAiSwitch?.isOn() !== false && !!window.BitApp;
  const play = (act) => { if (ui) window.BitApp?.playerFor?.(ui.root.querySelector('.sp-bit'))?.play(act); };

  function script([src, name]) {
    if (window[name]) return Promise.resolve();
    return new Promise((resolve) => {
      const tag = Object.assign(document.createElement('script'), { src });
      tag.addEventListener('load', resolve);
      tag.addEventListener('error', resolve);
      document.head.append(tag);
    });
  }

  // Its parts, once. False when one did not come: it is then not shown, and asked again another day.
  function parts() {
    ready ||= Promise.all(PARTS.map(script)).then(() => {
      const all = PARTS.every(([, name]) => window[name]);
      if (!all) { ready = null; return false; }
      document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: STYLE }));
      return true;
    });
    return ready;
  }

  // ── The page that waits for it ─────────────────────────────────
  function hold() {
    clearTimeout(held);
    held = setTimeout(expire, HOLD_MS);
  }
  // Time runs only while nothing is on: Bit's birth and this window each end by themselves.
  function expire() {
    if (ui || window.BitCompanion?.meeting?.() === true) hold(); else letGo();
  }
  function letGo() {
    if (!held) return;
    clearTimeout(held);
    held = 0;
    dispatchEvent(new CustomEvent('xenon-first-make'));
  }

  // ── The window ─────────────────────────────────────────────────
  function heed() {
    clearTimeout(ui.timer);
    ui.timer = setTimeout(() => close(), UNHEEDED_MS);
  }

  // `finished`: they went through it to the end. Left halfway, nothing else is told right after.
  function close(finished = false) {
    if (!ui) return;
    const { root, stage, timer, release, onClose } = ui;
    stage?.stop();
    clearTimeout(timer);
    release();
    root.remove();
    ui = null;
    window.BitApp?.sweep();
    if (typeof window.ambientFreeze === 'function') window.ambientFreeze('first-make', false);
    letGo();
    onClose?.(finished);
  }

  // One screen of it: the title, a line, and what is under them. The title is read out as it changes.
  function show(name, title, line, ...parts) {
    ui.root.dataset.step = name;
    ui.title.textContent = title;
    ui.line.textContent = line;
    ui.body.replaceChildren(...parts);
    heed();
  }

  // ── 1. Pick one ────────────────────────────────────────────────
  function pick(from) {
    ui.stage?.stop();
    ui.stage = null;
    const cards = makeEl('div', 'fm-picks');
    for (const kind of window.FirstMakeKit.order(ui.preset)) {
      const card = button('fm-pick', '', () => make(kind));
      card.dataset.kind = kind;
      const img = Object.assign(makeEl('img'), { src: `${PICTURES}${kind}.webp`, alt: '', decoding: 'async', draggable: false });
      card.append(img, makeEl('b', '', t('fm_' + kind)), makeEl('span', '', t(`fm_${kind}_sub`)));
      cards.append(card);
    }
    show('pick', t('fm_title'), t('fm_sub'), cards, button('fm-quiet', t('bm_not_now'), () => close()));
    if (from) cards.querySelector(`[data-kind="${from}"]`).focus({ preventScroll: true });
    play('hop');
  }

  // ── 2. Make it yours ───────────────────────────────────────────
  // The widget's files are put with the installed ones first: the stage then shows the very page they keep.
  async function make(kind) {
    const about = window.FirstMakeKit.KINDS[kind];
    ui.body.inert = true;
    const got = await window.FirstMakeKeep.install(about.pkg);
    if (!ui) return;
    ui.body.inert = false;
    if (!got) { complain(t('fm_fail')); return; }
    ui.kind = kind;
    ui.values = about.start(ui.preset);
    ui.stage = window.FirstMakeStage.create(got.src, { reads: got.reads });
    ui.stage.set(ui.values);
    const form = makeEl('div', 'fm-form');
    form.append(...window.FirstMakeFields.build(about, ui.values, change));
    if (got.reads) form.append(makeEl('p', 'fm-note', t('fm_drink_note')));
    const keep = button('ua-go', t(ui.dash ? 'fm_keep_dash' : 'fm_keep_desk'), () => keepIt(keep));
    const acts = makeEl('div', 'ua-acts');
    const back = button('ua-back', '', () => pick(kind));
    back.setAttribute('aria-label', t('fm_other'));
    acts.append(back, keep);
    const side = makeEl('div', 'fm-side');
    side.append(form, acts);
    show('make', t('fm_' + kind), t(`fm_${kind}_sub`), ui.stage.node, side);
    (form.querySelector('.fm-input') || form.querySelector('input:checked')).focus({ preventScroll: true });
    play('happy');
  }

  function change(id, value) {
    ui.values = { ...ui.values, [id]: value };
    ui.stage.set(ui.values);
    heed();
  }

  // ── 3. Keep it ─────────────────────────────────────────────────
  function complain(words) {
    ui.body.querySelector('.fm-bad')?.remove();
    const bad = makeEl('p', 'fm-bad', words);
    bad.setAttribute('role', 'alert');
    // Beside what was pressed: under the fields, or over the cards.
    const form = ui.body.querySelector('.fm-form');
    if (form) form.append(bad); else ui.body.prepend(bad);
    bad.scrollIntoView?.({ block: 'nearest' });
  }

  async function keepIt(key) {
    if (key.getAttribute('aria-busy') === 'true') return;
    key.setAttribute('aria-busy', 'true');
    const { pkg } = window.FirstMakeKit.KINDS[ui.kind];
    const mine = ui;
    const placed = await window.FirstMakeKeep.keep(pkg, ui.values, ui.dash, () => ui === mine);
    if (ui !== mine) return;
    key.removeAttribute('aria-busy');
    if (placed === null) return;   // they did not allow it: still here, to change their mind
    if (!placed) { complain(t('fm_fail')); return; }
    mark('make.keep');
    if (!ui.dash) mark('make.desk');
    done(pkg);
  }

  // ── 4. And any other ───────────────────────────────────────────
  function door(name, words, line, go) {
    const node = typeof go === 'string'
      ? Object.assign(makeEl('a', 'fm-door'), { href: go, target: '_blank', rel: 'noopener noreferrer' })
      : button('fm-door', '', go);
    node.dataset.door = name;
    const art = makeEl('div', 'fm-art');   // a little scene of that way of making one (FirstMake.css)
    art.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < ART_PARTS; i++) art.append(makeEl('i'));
    node.append(art, makeEl('b', '', words), makeEl('span', '', line));
    if (typeof go === 'string') node.append(makeEl('span', 'fm-link', go.replace(/^https:\/\/|\/(#.*)?$/g, '')));   // where it leads
    return node;
  }

  function done(pkg) {
    ui.stage?.stop();
    ui.stage = null;
    const doors = makeEl('div', 'fm-doors');
    // With no dashboard here, Bit's chat opens over the main screen.
    const tell = ui.dash ? () => window.aiAsk('') : window.FirstMakeKeep.askBit;
    if (bitHere() && (!ui.dash || typeof window.aiAsk === 'function')) doors.append(door('bit', t('fm_bit'), t('fm_bit_line'), () => { close(); tell(); }));
    doors.append(door('maker', 'Xenon Maker', t('fm_maker_line'), MAKER_URL), door('code', t('fm_code'), t('fm_code_line'), GUIDE_URL));
    const acts = makeEl('div', 'ua-acts');
    const end = button('ua-go', t('gear_card_done'), () => close(true));
    if (ui.dash && ui.desk) acts.append(alsoOnDesk(pkg));
    acts.append(end);
    show('done', t('fm_done'), t(ui.dash ? 'fm_done_dash' : 'fm_done_desk'), makeEl('p', 'fm-more', t('fm_more')), doors, acts);
    end.focus({ preventScroll: true, focusVisible: false });
    play('happy');
  }

  // The same widget on the main screen too, behind the windows: that a widget can live there is the news.
  function alsoOnDesk(pkg) {
    const key = button('fm-also', t('fm_also_desk'), async () => {
      key.disabled = true;
      const mine = ui;
      const placed = await window.FirstMakeKeep.toDesk(pkg);
      if (placed) {
        mark('make.desk');
        // Whoever has done it needs no card about it in four days (js/first-run/desk-offer.js).
        hubSettings = normalizeSettings({ ...hubSettings, deskOfferSeen: true });
        if (hubSettings.usageMode === 'dashboard') await window.updateUsageMode?.('both'); else saveHubSettings();
      }
      if (ui !== mine) return;
      if (placed) { key.textContent = t('fm_done_desk'); key.classList.add('is-done'); }
      else { key.disabled = false; complain(t('fm_fail')); }
    });
    return key;
  }

  function build() {
    const root = makeEl('div', 'sp-overlay ua-overlay fm-overlay');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'fm-title');
    const box = makeEl('div', 'ua-right fm-box');
    const head = makeEl('div', 'ua-head');
    const face = makeEl('span', 'sp-bit');
    const words = makeEl('div', 'ua-titles');
    const title = Object.assign(makeEl('h2'), { id: 'fm-title' });
    title.setAttribute('aria-live', 'polite');
    const line = makeEl('p', 'fm-line');
    words.append(title, line);
    if (bitHere()) { head.append(face); window.BitApp.mount(face, { mood: 'idle', fidgets: true, look: () => window.BitApp.personal() }); }
    head.append(words, button('fm-quiet fm-leave', t('bm_not_now'), () => close()));   // on the second screen, where nothing else says it
    const body = makeEl('div', 'fm-body');
    box.append(head, body);
    root.append(box);
    return { root, title, line, body };
  }

  const native = () => window.__XENON_NATIVE_CAPS__?.layers === true && !window.__xenonRemote;

  /**
   * Opens it. False when it cannot run here: the hint is then not spent.
   * @param {{ preset?: string, dash?: boolean, onClose?: (finished: boolean) => void }} [how] the starter layout chosen, and
   *   whether this PC has a dashboard to put the widget on
   */
  async function open({ preset = '', dash = true, onClose } = {}) {
    const CW = window.CustomWidget;
    if (ui || window.__xenonRemote || hubSettings?.safeMode === true || !CW?.requestGrants || (!dash && !native()) || !await parts()) return false;
    ui = { ...build(), preset, dash, desk: native(), kind: '', values: {}, stage: null, timer: 0, release: () => {}, onClose };
    document.body.append(ui.root);
    if (typeof window.ambientFreeze === 'function') window.ambientFreeze('first-make', true);
    ui.root.addEventListener('pointerdown', heed);
    pick();
    ui.release = window.DialogFocus.hold(ui.root, { start: ui.root.querySelector('.fm-pick'), onEsc: () => close() });
    mark('make');
    return true;
  }

  window.XenonFirstMake = Object.freeze({ open, close: () => close(), hold, letGo, holds: () => held !== 0, isUp: () => !!ui });
})();

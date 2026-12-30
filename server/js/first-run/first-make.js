'use strict';

// How a widget is made, in the first minutes of a new install, on one screen: with Bit, with Xenon Maker,
// with code. Each way is played for a few seconds (first-make-ways.js) and builds a real widget beside it
// (first-make-stage.js); the person changes its words or its color, and can keep it, on the dashboard or, where
// there is none, on the desktop. No AI is asked and nothing leaves the PC. Once in an install's life (the hint
// `make`), after the first questions and Bit's birth; one press leaves it at any moment.
//
// On a dashboard js/first-run/first-widget.js asks for it, before its own guide. In "widgets only" the
// page leaves for the small driver page as soon as the first run ends: `hold` keeps it here until this is
// over (js/layers-shell/layers-shell.js asks `holds`), as Bit's birth does.
(() => {
  const STYLE = 'components/FirstMake/FirstMake.css';   // over the first run's own, which the page has
  const PARTS = [['js/first-run/first-make-kit.js', 'FirstMakeKit'], ['js/first-run/first-make-fields.js', 'FirstMakeFields'], ['js/first-run/first-make-stage.js', 'FirstMakeStage'], ['js/first-run/first-make-ways.js', 'FirstMakeWays'], ['js/first-run/first-make-keep.js', 'FirstMakeKeep']];
  const UNHEEDED_MS = 180000;    // nobody at the screen: it goes, as with "Not now"
  const SAVE_MS = 400;           // what they change on one already kept is saved once they pause
  const HOLD_MS = 300000;        // the most the page waits for it to come, once Bit is born

  // { root, body, note, said, acts, leave, first, preset, dash, desk, way, play, timer, release, onClose }, and by way: `values`,
  // `got` (its page, a promise), `kept` ('here' or 'both') and `busy` (being kept or put on the desktop). `unsaved` is the
  // way changed since it was kept, `saving` its timer, `saves` those under way, one after the other.
  let ui = null;
  let held = 0;      // the timer that lets the page go, 0 when nothing holds it
  let ready = null;

  const button = (className, words, press) => {
    const b = Object.assign(makeEl('button', className, words), { type: 'button' });
    b.addEventListener('click', press);
    return b;
  };
  const mark = (id) => window.XenonUsageMarks?.mark('start.' + id);
  const bitHere = () => window.BitAiSwitch?.isOn() !== false && !!window.BitApp;
  const cheer = () => window.BitApp?.playerFor?.(ui.root.querySelector('.sp-bit'))?.play('happy');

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

  // `finished`: they kept something. Left with nothing, nothing else is told right after.
  function close(finished = !!ui && Object.keys(ui.kept).length > 0) {
    if (!ui) return;
    save();
    const { root, play, saves, timer, release, onClose } = ui;
    play?.stop();
    clearTimeout(timer);
    release();
    root.remove();
    ui = null;
    window.BitApp?.sweep();
    if (typeof window.ambientFreeze === 'function') window.ambientFreeze('first-make', false);
    if (saves) saves.then(letGo); else letGo();   // a page that leaves would cut the last one short
    onClose?.(finished);
  }

  // ── The three ways, one at a time ──────────────────────────────
  // Changing way starts that one from the beginning; what was written in another is kept for a second look.
  async function go(way) {
    const about = window.FirstMakeKit.WAYS[way];
    const mine = ui;
    save();
    ui.play?.stop();
    ui.way = way;
    ui.root.dataset.way = way;
    ui.values[way] ||= about.start(ui.preset);
    const form = makeEl('div', 'fm-form');
    form.append(...window.FirstMakeFields.build(about, ui.values[way], change));
    const face = way === 'bit' ? makeEl('span', 'sp-bit') : null;
    const play = window.FirstMakeWays.create(way, { stage: window.FirstMakeStage.create, form, values: ui.values[way], face });
    ui.play = play;
    play.stage.set(ui.values[way]);
    if (face) window.BitApp.mount(face, { mood: 'happy', look: () => window.BitApp.personal() });
    ui.body.replaceChildren(play.node, play.stage.node);
    window.BitApp?.sweep();
    ui.note.replaceChildren(...real(way, about));
    foot();
    heed();
    mine.got[way] ||= window.FirstMakeKeep.install(about.pkg);
    const got = await mine.got[way];
    if (!got) delete mine.got[way];   // asked again the next time
    if (ui !== mine || ui.play !== play) return;
    if (!got) { play.stop(); complain(t('fm_fail')); return; }
    play.stage.load(got);
    play.play();
  }

  // That it is a demonstration, what the real one needs, and the way to it.
  function real(way, { link }) {
    const line = makeEl('span', '', t(`fm_${way}_note`));
    if (!link) return [line, button('fm-link', t('fm_bit_open'), talk)];
    return [line, Object.assign(makeEl('a', 'fm-link', link.replace(/^https:\/\/|\/(#.*)?$/g, '')), { href: link, target: '_blank', rel: 'noopener noreferrer' })];
  }

  // With no dashboard here, Bit's chat opens over the main screen.
  function talk() {
    const tell = ui.dash ? () => window.aiAsk('') : window.FirstMakeKeep.askBit;
    close(false);
    tell();
  }

  function change(id, value) {
    const values = { ...ui.values[ui.way], [id]: value };
    ui.values[ui.way] = values;
    ui.play.stage.set(values);
    ui.play.heard(id, value);
    if (ui.kept[ui.way]) later();
    heed();
  }

  // ── Keep it ────────────────────────────────────────────────────
  function complain(words) {
    ui.said.textContent = words;
    ui.said.className = 'fm-said is-bad';
    ui.said.scrollIntoView?.({ block: 'nearest' });
  }

  function later() {
    clearTimeout(ui.saving);
    ui.unsaved = ui.way;
    ui.saving = setTimeout(save, SAVE_MS);
  }

  // What was changed on one already kept reaches it where it is.
  function save() {
    clearTimeout(ui.saving);
    const { unsaved: way } = ui;
    if (!way) return;
    ui.unsaved = '';
    const mine = ui;
    const values = ui.values[way];
    const saves = Promise.resolve(ui.saves).then(async () => {
      const saved = await window.FirstMakeKeep.save(window.FirstMakeKit.WAYS[way].pkg, values);
      if (!saved && ui === mine && ui.way === way) complain(t('fm_fail'));
      if (mine.saves === saves) mine.saves = null;
    });
    ui.saves = saves;
  }

  // The keys under it: keep this one; once kept, the desktop too, and the end.
  function foot() {
    const { way } = ui;
    const kept = ui.kept[way];
    ui.leave.hidden = !!kept;
    ui.said.className = 'fm-said';
    ui.said.textContent = kept ? t(ui.dash && kept !== 'both' ? 'fm_done_dash' : 'fm_done_desk') : '';
    const keys = [];
    if (!kept) keys.push(button('ua-go', t(ui.dash ? 'fm_keep_dash' : 'fm_keep_desk'), () => during(way, keepIt)));
    if (kept === 'here' && ui.dash && ui.desk) keys.push(button('fm-also', t('fm_also_desk'), () => during(way, alsoOnDesk)));
    if (ui.busy.has(way)) keys[0]?.setAttribute('aria-busy', 'true');
    if (kept) keys.push(button('ua-go', t('gear_card_done'), () => close(true)));
    ui.acts.replaceChildren(...keys);
  }

  // One thing at a time for each way, also when they look at another one meanwhile. `work` says true when it is
  // done, false when it could not be, null when they did not allow it: then it is all still there.
  async function during(way, work) {
    const mine = ui;
    if (ui.busy.has(way)) return;
    ui.busy.add(way);
    ui.acts.children[0].setAttribute('aria-busy', 'true');
    const done = await work(way, mine);
    if (ui !== mine) return;
    ui.busy.delete(way);
    if (ui.way !== way) return;
    foot();
    if (done === false) complain(t('fm_fail'));
    if (!done) return;
    ui.acts.lastElementChild.focus({ preventScroll: true, focusVisible: false });
    cheer();
  }

  async function keepIt(way, mine) {
    if (!mine.got[way]) await go(way);   // it could not be installed: once more
    if (!await mine.got[way]) return false;
    if (ui !== mine) return null;
    if (ui.way === way) ui.play.finish();
    const values = ui.values[way];
    const placed = await window.FirstMakeKeep.keep(window.FirstMakeKit.WAYS[way].pkg, values, ui.dash, () => ui === mine);
    if (!placed || ui !== mine) return placed;
    ui.kept[way] = 'here';
    if (ui.way === way && ui.values[way] !== values) later();
    mark('make.keep');
    if (!ui.dash) mark('make.desk');
    return true;
  }

  // The same widget on the main screen too, behind the windows: that a widget can live there is the news.
  async function alsoOnDesk(way, mine) {
    save();
    await mine.saves;
    if (!await window.FirstMakeKeep.toDesk(window.FirstMakeKit.WAYS[way].pkg)) return false;
    mark('make.desk');
    mine.kept[way] = 'both';
    // Whoever has done it needs no card about it in four days (js/first-run/desk-offer.js).
    hubSettings = normalizeSettings({ ...hubSettings, deskOfferSeen: true });
    if (hubSettings.usageMode === 'dashboard') await window.updateUsageMode?.('both'); else saveHubSettings();
    return true;
  }

  // ── What it is made of ─────────────────────────────────────────
  // One radio button for each way, drawn as a row of tabs: the arrows go through them by themselves.
  function tabs() {
    const row = makeEl('fieldset', 'fm-tabs');
    row.append(makeEl('legend', '', t('fm_title')));
    for (const [way, { name }] of Object.entries(window.FirstMakeKit.WAYS)) {
      if (way === 'bit' && !bitHere()) continue;
      const one = makeEl('label', 'fm-tab');
      const input = Object.assign(makeEl('input'), { type: 'radio', name: 'fm-way', value: way });
      input.addEventListener('change', () => go(way));
      one.append(input, makeEl('span', '', name || t('fm_code')));
      row.append(one);
    }
    return row;
  }

  function build() {
    const root = makeEl('div', 'sp-overlay ua-overlay fm-overlay');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'fm-title');
    const box = makeEl('div', 'ua-right fm-box');
    const head = makeEl('div', 'fm-head');
    const words = makeEl('div', 'ua-titles');
    words.append(Object.assign(makeEl('h2', '', t('fm_title')), { id: 'fm-title' }), makeEl('p', 'fm-line', t('fm_sub')));
    const leave = button('fm-leave', t('bm_not_now'), () => close());
    head.append(words, leave);
    const row = tabs();
    const body = makeEl('div', 'fm-body');
    const note = makeEl('p', 'fm-note');
    const said = makeEl('p', 'fm-said');
    said.setAttribute('role', 'status');
    const acts = makeEl('div', 'ua-acts');
    const end = makeEl('div', 'fm-foot');
    end.append(note, said, acts);
    box.append(head, row, body, end);
    root.append(box);
    return { root, body, note, said, acts, leave, first: row.querySelector('input') };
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
    ui = { ...build(), preset, dash, desk: native(), way: '', values: {}, got: {}, kept: {}, busy: new Set(), unsaved: '', saving: 0, saves: null, play: null, timer: 0, release: () => {}, onClose };
    document.body.append(ui.root);
    if (typeof window.ambientFreeze === 'function') window.ambientFreeze('first-make', true);
    ui.root.addEventListener('pointerdown', heed);
    ui.first.checked = true;
    ui.release = window.DialogFocus.hold(ui.root, { start: ui.first, onEsc: () => close() });
    go(ui.first.value);
    mark('make');
    return true;
  }

  window.XenonFirstMake = Object.freeze({ open, close: () => close(), hold, letGo, holds: () => held !== 0, isUp: () => !!ui });
})();

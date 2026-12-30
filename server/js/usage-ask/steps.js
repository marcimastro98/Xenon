// The steps between the first question and what it opens: "What do you use it for?"
// (js/usage-ask/preset-step.js), then what this PC's own hardware can do, where something was found
// (js/usage-ask/gear-step.js), then the key or, for the phone, the code to scan (js/usage-ask/phone-step.js). Bit is met afterwards, in its own room (js/bit-companion/companion.js).
// It comes with the question, not with every page: js/usage-ask/usage-ask.js asks for this file
// when the question opens, and `prepare` then fetches its table, code and styles with what this
// PC can do (/actions/catalog) and what its apps say (/api/starter/facts, signs only).
// A step that did not arrive is skipped: the first run never waits on a script. `kit` is the
// question's own `tr` and `el`, handed over so the step speaks and draws the same way.
'use strict';

(() => {
  const STYLES = ['components/UsageAsk/UsageAskPreset.css', 'components/UsageAsk/UsageAskPhone.css'];
  const SCRIPTS = ['shared/src/starter-presets.js', 'js/first-run/gear.js', 'js/usage-ask/gear-step.js', 'js/first-run/first-make.js', 'js/usage-ask/preset-step.js', 'js/usage-ask/phone-step.js'];
  const BACK = 'back';
  // The most a quick Continue waits for the layouts' own scripts. Long on purpose: the wait ends the
  // moment they load (or fail), and on a slow first start (the antivirus reading every new file) 2 s
  // was not enough, and the person lost the choice of a layout without knowing there was one.
  const ARRIVE_MS = 8000;
  let facts = null;
  let arrived = null;      // settles when the last of them has loaded, or failed to
  let chosen = '';   // the layout last picked, kept for a return through Back
  let gear = null;   // what this PC's hardware can do, once known and ready to draw (js/first-run/gear.js)
  let tried = [];    // the parts of it left on, kept for a return through Back

  function prepare() {
    if (facts) return;
    for (const href of STYLES) {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = href;
      document.head.append(css);
    }
    let last = null;
    for (const src of SCRIPTS) {
      last = document.createElement('script');
      last.src = src;
      last.async = false; // in this order
      document.head.append(last);
    }
    const tag = last;
    arrived = new Promise((resolve) => { tag.onload = resolve; tag.onerror = resolve; });
    const read = (path) => fetch(SERVER + path, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    facts = Promise.all([read('/actions/catalog'), read('/api/starter/facts')])
      .then(([catalog, apps]) => ({ can: catalog?.capabilities || {}, found: apps?.found || [] }));
    arrived.then(lookAtGear);
  }

  // The PC takes a second or two to say what it has, while the question is being read. One more dot
  // then (usage-ask.js listens); not in by the time the question is answered, the step does not come,
  // and Bit's card tells it another day (js/first-run/gear-offer.js).
  async function lookAtGear() {
    const Gear = window.XenonGear;
    const found = await Gear?.read();
    if (!found || !Gear.toShow(found).length || !await Gear.prepare()) return;
    gear = found;
    dispatchEvent(new CustomEvent('xenon-gear'));
  }
  const gearDue = () => !!(gear && window.UsageAskGear);

  // The question is answered: the picture now shows the answer, its screens are no longer there to tap.
  function settle(overlay) {
    const left = /** @type {HTMLElement} */ (overlay.querySelector('.ua-left'));
    left.inert = true;
    left.querySelector('.ua-hint').classList.remove('is-on');
    left.querySelector('.ua-place')?.classList.remove('is-on');
  }

  // The layout the person picks, as this PC gets it; null where the step cannot run (its code
  // did not arrive): the install then keeps the default page and widgets, which are Essentials.
  const presetReady = () => !!(facts && window.UsageAskPreset && window.Xenon?.starterPresets);

  async function preset(overlay, answer, picture, kit) {
    if (!presetReady()) return null;
    const known = await facts;
    settle(overlay);
    return window.UsageAskPreset.run(overlay.querySelector('.ua-right'), {
      ...kit, facts: known, widgetsOnly: answer.usage === 'widgets',
      picked: chosen,
      onPick: (picked) => { chosen = picked.id; },
      onLook: (seen) => picture.preset(seen.picture, window.UsageAskPlan.deskPick(answer, seen, window.UsageAskPlan.shownNow())),
    });
  }

  function gearStep(overlay, kit) {
    settle(overlay);
    window.XenonUsageMarks?.mark('start.gear');
    return window.UsageAskGear.run(overlay.querySelector('.ua-right'), { ...kit, gear, picks: tried, left: overlay.querySelector('.ua-left') });
  }

  // What the parts left on still need, once the first run is over: the page of the first one, after Bit's
  // birth and anything else on screen. Shown here, they are not told again. `over`: no dashboard stays.
  function finishGear(picks, over) {
    if (!picks) return;
    if (picks.length) window.XenonUsageMarks?.mark('start.gear.on');
    window.XenonHints?.once('gear', () => true);
    const page = window.XenonGear.pagesOf(gear, picks)[0];
    if (!page) return;
    const open = () => window.XenonGear.openPage(gear, page, over);
    const I = window.XenonInterrupts;
    // "Widgets only" leaves this page as the birth's stage closes (js/layers-shell/layers-shell.js): then, not over it.
    const born = () => window.BitCompanion?.meeting?.() !== true;
    if (over && !born()) {
      const closed = () => { if (born()) { removeEventListener('xenon-bit-birth', closed); open(); } };
      addEventListener('xenon-bit-birth', closed);
    } else if (over || !I) open(); else I.whenIdle(open, { priority: I.PRIORITY.message, maxTries: Infinity });
  }

  // "Widgets only": the first widget of one's own goes on the desktop, and this page waits for it before it
  // leaves (js/first-run/first-make.js). Null where it was shown already or cannot be; else what starts it once
  // Bit is born, and settles when it is over.
  async function deskMake() {
    const Make = window.XenonFirstMake;
    const seen = await window.XenonHints?.seen();
    if (!Make || !seen || seen.includes('make') || window.__XENON_NATIVE_CAPS__?.layers !== true) return null;
    Make.hold();
    return () => new Promise((over) => {
      const start = async () => {
        const opening = window.XenonHints.once('make', () => Make.open({ preset: chosen, dash: false, onClose: over }));
        Make.expect(opening);
        const up = await opening;
        if (!up) { Make.letGo(); over(); }
      };
      const born = () => window.BitCompanion?.meeting?.() !== true;
      if (born()) { start(); return; }
      const closed = () => { if (born()) { removeEventListener('xenon-bit-birth', closed); start(); } };
      addEventListener('xenon-bit-birth', closed);
    });
  }

  // The steps after the question, with Back: it returns to the step before, and from the first
  // to the question, which is `null`. The dots count the steps planned when the question was
  // answered, so they never shrink. kit: { tr, el, total, gearDue, keyDue, key(back), phoneDue, onPaired(preset),
  // backButton(), mark(n) }.
  async function walk(overlay, answer, picture, kit) {
    window.XenonUsageMarks?.mark('start.how');   // answered: where a first run stops (server/usage-marks/marks.js)
    const back = kit.backButton();
    const can = { preset: presetReady, gear: () => kit.gearDue === true, key: () => kit.keyDue, phone: () => kit.phoneDue === true && !!window.UsageAskPhone };
    const stop = { preset: () => window.UsageAskPreset?.cancel(), gear: () => window.UsageAskGear?.cancel(), key: () => window.UsageAskKey?.cancel(), phone: () => window.UsageAskPhone?.cancel() };
    const made = {};
    const run = {
      preset: () => preset(overlay, answer, picture, { ...kit, back }),
      gear: () => gearStep(overlay, { ...kit, back }).then((picks) => { tried = picks; return picks; }),
      key: () => kit.key(back),
      phone: () => window.UsageAskPhone.run(overlay.querySelector('.ua-right'), {
        tr: kit.tr, el: kit.el, back, keep: true, onPaired: () => kit.onPaired?.(made.preset || null),
      }),
    };
    // Asked for with the question: a person who answers at once on a slow first start waits for them a
    // moment, never longer; when they do not come, the step is skipped, as it always was.
    const late = () => !presetReady() || (kit.phoneDue === true && !window.UsageAskPhone);
    if (facts && late()) {
      const go = overlay.querySelector('.ua-go');
      go?.setAttribute('aria-busy', 'true');   // pressed, and working on it
      await Promise.race([arrived, new Promise((resolve) => setTimeout(resolve, ARRIVE_MS))]);
      go?.removeAttribute('aria-busy');
    }
    const planned = Object.keys(run).filter((name) => can[name]());
    let i = 0;
    while (i >= 0 && i < planned.length) {
      const name = planned[i];
      kit.mark(2 + i);
      overlay.dataset.step = name;   // the picture beside it may show the step (UsageAskPhone.css)
      let onBack = () => {};
      const pressed = new Promise((resolve) => { onBack = () => resolve(BACK); });
      back.addEventListener('click', onBack);
      const out = await Promise.race([run[name](), pressed]);
      back.removeEventListener('click', onBack);
      if (!overlay.isConnected) return null;
      if (out === BACK) await stop[name]();   // the phone's door shuts before anything else is asked of the engine
      else made[name] = out;
      if (name === 'preset' && out !== BACK) window.XenonUsageMarks?.mark('start.what');
      i += out === BACK ? -1 : 1;
    }
    back.remove();
    delete overlay.dataset.step;
    return i < 0 ? null : made;
  }

  // A first page without the chat (or no page at all): Bit says once where to write to it.
  function tellChat(picked, answer, tr) {
    const M = window.BitMessages;
    if (!M || (answer?.usage !== 'widgets' && (!picked || picked.tiles.includes('chat')))) return;
    const line = tr('usage_chat_note_line', 'Tap me and write: I answer, and I can change the dashboard for you.');
    M.file([{ id: 'start:chat', kind: 'bit', title: tr('usage_chat_note_title', 'Write to me whenever you like'), line: M.firstLine(line), body: line }]);
  }

  // The first page takes the layout. Essentials is the page a new install already has.
  function apply(picked, answer, tr) {
    tellChat(picked, answer, tr);
    if (!picked || picked.id === 'essentials') return;
    const layout = getDashboardLayout();
    if (!window.Xenon.starterPresets.firstPage(layout, picked.page)) return;
    saveDashboardLayout(layout, { status: false });
    if (typeof applyDashboardLayout === 'function') applyDashboardLayout();
    if (picked.deck) window.StarterPage?.seedDeck(picked.id, layout.pages[0].id).catch((err) => console.warn('[usage-ask] Deck keys not placed:', err));
  }

  window.UsageAskSteps = { prepare, walk, apply, gearDue, finishGear, deskMake, preset: () => chosen };
})();

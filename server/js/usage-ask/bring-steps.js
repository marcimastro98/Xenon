// The steps after "How do you want to use Xenon?" (js/usage-ask/steps.js) are fetched when a question
// opens, not with every page. This brings them, for the app's question (usage-ask.js) and for the
// browser's (js/paired/surface-picker.js), which hand it the pieces the question is drawn from. It also
// opens the phone's step by itself, long after the first run.
(function usageAskBringSteps() {
  'use strict';

  const STEPS_WAIT_MS = 8000;  // the most Continue waits for it, as that file waits for its own
  let stepsCame = Promise.resolve();

  /** Adds a script or a stylesheet to the page. Settles when it is in, or could not come. */
  const bring = (tag, from) => new Promise((resolve) => {
    document.head.append(Object.assign(document.createElement(tag), from, { onload: resolve, onerror: resolve }));
  });

  function bringSteps() {
    window.XenonUsageMarks?.mark('start.ask');   // the question is on screen (server/usage-marks/marks.js)
    if (window.UsageAskSteps) { window.UsageAskSteps.prepare(); return; }
    stepsCame = bring('script', { src: 'js/usage-ask/steps.js' }).then(() => window.UsageAskSteps?.prepare());
  }

  // Continue pressed the moment the question shows: steps.js may still be on its way, and without
  // it the layouts were skipped without a word. Undefined when it did not come.
  async function stepsHere() {
    if (!window.UsageAskSteps) await Promise.race([stepsCame, new Promise((resolve) => setTimeout(resolve, STEPS_WAIT_MS))]);
    return window.UsageAskSteps;
  }

  // "What do you use it for?" where the dashboard is all Xenon draws (js/paired/surface-picker.js):
  // no widgets on the desktop, no key to press; `phone`: then the code to scan. The answer says `paged`
  // when the page took the layout already, as the phone came in. Null: Back, or the question closed meanwhile.
  const DASH_ALONE = Object.freeze({ usage: 'dashboard' });
  async function walkUse(overlay, picture, { tr, el, backButton, stepMark, phone = false }) {
    const steps = await stepsHere();
    if (!steps) return {};
    const gearDue = steps.gearDue?.() === true;
    const total = 2 + (gearDue ? 1 : 0) + (phone ? 1 : 0);
    let paged = false;
    const made = await steps.walk(overlay, DASH_ALONE, picture, {
      tr, el, total, gearDue, keyDue: false, phoneDue: phone, backButton, mark: (n) => stepMark(overlay, n, total),
      onPaired: (layout) => { paged = true; steps.apply(layout, DASH_ALONE, tr); },
    });
    return made && { ...made, paged };
  }
  function applyUse(made, tr) {
    if (!made.paged) window.UsageAskSteps?.apply(made.preset || null, DASH_ALONE, tr);
    window.UsageAskSteps?.finishGear?.(made.gear, false);
  }

  // The phone's step (js/usage-ask/phone-step.js) in a window of its own, over whatever is on screen, any
  // time later: from Bit's card (js/usage-marks/usage-marks.js) and from Settings, Phone.
  async function phoneWindow() {
    if (!window.UsageAskPhone) {
      await Promise.all([bring('link', { rel: 'stylesheet', href: 'components/UsageAsk/UsageAskPhone.css' }), bring('script', { src: 'js/usage-ask/phone-step.js' })]);
    }
    const step = window.UsageAskPhone;
    if (!step || step.isOn()) return;
    const { tr, el, meetBit } = window.UsageAsk.pieces;
    const overlay = el('div', 'sp-overlay ua-overlay uaf-alone');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'uaf-title');
    const face = el('span', 'sp-bit');
    const title = el('h2');
    title.id = 'uaf-title';
    const head = el('div', 'ua-head');
    head.append(face, title);
    const box = el('div', 'ua-right');
    box.append(head);
    overlay.append(box);
    document.body.append(overlay);
    meetBit(face);
    const letGo = window.DialogFocus.hold(overlay, { onEsc: () => step.cancel() });
    await step.run(box, { tr, el, later: tr('close', 'Close') });
    letGo();
    overlay.remove();
    window.BitApp?.sweep();
    window.RemoteAccessPage?.refresh();
  }

  let phoneUp = null;   // one at a time: a second press while the first is on its way opens nothing
  const openPhone = () => { phoneUp ||= phoneWindow().finally(() => { phoneUp = null; }); return phoneUp; };

  window.UsageAskWalk = { bringSteps, stepsHere, walkUse, applyUse, openPhone };
})();

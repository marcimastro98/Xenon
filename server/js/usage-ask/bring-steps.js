// The steps after "How do you want to use Xenon?" (js/usage-ask/steps.js) are fetched when a question
// opens, not with every page. This brings them, for the app's question (usage-ask.js) and for the
// browser's (js/paired/surface-picker.js), which hand it the pieces the question is drawn from.
(function usageAskBringSteps() {
  'use strict';

  const STEPS_WAIT_MS = 8000;  // the most Continue waits for it, as that file waits for its own
  let stepsCame = Promise.resolve();

  function bringSteps() {
    if (window.UsageAskSteps) { window.UsageAskSteps.prepare(); return; }
    stepsCame = new Promise((resolve) => document.head.append(Object.assign(document.createElement('script'), {
      src: 'js/usage-ask/steps.js', onload: () => { window.UsageAskSteps?.prepare(); resolve(); }, onerror: resolve,
    })));
  }

  // Continue pressed the moment the question shows: steps.js may still be on its way, and without
  // it the layouts were skipped without a word. Undefined when it did not come.
  async function stepsHere() {
    if (!window.UsageAskSteps) await Promise.race([stepsCame, new Promise((resolve) => setTimeout(resolve, STEPS_WAIT_MS))]);
    return window.UsageAskSteps;
  }

  // "What do you use it for?" where the dashboard is all Xenon draws (js/paired/surface-picker.js):
  // no widgets on the desktop, no key to press. Null: Back, or the question closed meanwhile.
  const DASH_ALONE = Object.freeze({ usage: 'dashboard' });
  async function walkUse(overlay, picture, { tr, el, backButton, stepMark }) {
    const steps = await stepsHere();
    if (!steps) return {};
    const total = 2;
    return steps.walk(overlay, DASH_ALONE, picture, { tr, el, total, keyDue: false, backButton, mark: (n) => stepMark(overlay, n, total) });
  }
  const applyUse = (made, tr) => window.UsageAskSteps?.apply(made.preset || null, DASH_ALONE, tr);

  window.UsageAskWalk = { bringSteps, stepsHere, walkUse, applyUse };
})();

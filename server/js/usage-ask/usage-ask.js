'use strict';

// "How do you want to use Xenon?": the one question of a new install, in the app that draws widgets.
// It shows the real screens and what each will hold (js/first-run/usage-ask-picture.js, rules in
// usage-ask-plan.js); the answer also places the dashboard. The recommended row starts selected; an
// update is not asked ('both' moves nothing). The steps after it, with Back, are js/usage-ask/steps.js.
(function () {
  const {
    TITLE, plan, tr, el, current, displays, subLine, keyStep, leavesForDriver, placeSwitch,
    screenChoice, stepDots, backButton, stepMark, stepsAfter, gearDue, keyDue, otherWays, inBrowser,
    choiceRow, paintRows, meetBit, putBack,
  } = window.UsageAskPieces;
  const { bringSteps, stepsHere, walkUse, applyUse } = window.UsageAskWalk;
  const DRIVER_WAIT_MS = 4000; // a window that should have left for the driver page and did not

  let overlay = null;
  let picture = null;
  let bit = null;
  let list = [];
  let advised = '';
  let picked = '';
  const where = screenChoice();   // which screen takes the dashboard and which the widgets
  let touched = false;   // a row was chosen: a late list of screens must not change it
  let leaving = false;
  let question = [];   // the question's own nodes, put back by Back

  // Only in the app on this PC, where the widgets can be drawn, and only once.
  function shouldAsk() {
    const caps = window.__XENON_NATIVE_CAPS__ || {};
    if (window.__XENON_NATIVE__ !== true || caps.layers !== true) return false;
    if (current()) return false;
    if (window.__xenonRemote) return false;
    if (typeof isLayerPage === 'function' && isLayerPage()) return false;
    try { if (window.self !== window.top) return false; } catch (e) { return false; }
    return true;
  }

  // The shell pushes its screens a moment after the page loads, so this runs again then:
  // what was advised on no list at all may be wrong, unless the person already spoke.
  function read() {
    list = displays();
    advised = plan().advice(list);
    if (!touched || !plan().cards(list).includes(picked)) picked = advised;
    where.read(list);
  }

  function nameById(id) {
    const display = list.find((d) => d.id === id);
    return display ? plan().nameOf(display, list) : '';
  }

  function bodyOf(mode) {
    const many = plan().several(list);
    const fill = (key, fallback) => tr(key, fallback).replace('{dash}', nameById(where.dash)).replace('{desk}', nameById(where.deskOf(list, mode)));
    if (mode === 'both') return many ? fill('usage_ask_both_body', 'The dashboard on {dash}, the widgets on {desk}.') : tr('usage_ask_both_one_body', 'The dashboard in a window, widgets on the desktop.');
    if (mode === 'phone') return tr('usage_ask_phone_body', 'The dashboard on your phone or tablet, over your Wi-Fi. Then you choose whether to keep Xenon on this PC too.');
    if (mode === 'widgets') {
      return many ? fill('usage_ask_widgets_body', 'Widgets on {desk}, over the desktop. No window.')
        : tr('usage_ask_widgets_one_body', 'Widgets on the desktop, over the wallpaper.');
    }
    return many ? fill('usage_ask_dash_body', 'The whole dashboard on {dash}.')
      : tr('usage_ask_dash_one_body', 'The dashboard in a window, like an app.');
  }

  // As many dots as the picked answer has steps. Once it is given they are counted for good.
  const answerNow = (mode = picked) => plan().answer({ mode, list, dash: where.dash, desk: where.desk });

  function paint() {
    const movable = plan().choosable(picked, list);
    paintRows(overlay, picked, bodyOf);
    where.paint(overlay, picture, picked, list, movable);
    stepMark(overlay, 1, 1 + stepsAfter(answerNow()));
  }

  function focusChosen() {
    const on = overlay && overlay.querySelector('.ua-card.is-on');
    if (on) on.focus();
  }

  function choose(mode) {
    picked = mode;
    touched = true;
    paint();
    focusChosen();
  }

  const row = (mode) => choiceRow(mode, tr(TITLE[mode], mode), { advised: mode === advised, onPick: choose, onGo: () => confirm() });

  // Rows and picture depend on the list of screens, so both are redrawn with it.
  function fill() {
    overlay.querySelector('.ua-cards').replaceChildren(...plan().cards(list).map(row));
    picture.draw(list);
    overlay.querySelector('.ua-phone').classList.toggle('is-on', plan().several(list));
    paint();
  }

  function build() {
    overlay = el('div', 'sp-overlay ua-overlay');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'ua-title');
    picture = window.UsageAskPicture.create({
      nameOf: plan().nameOf,
      tapLabel: (name) => where.tapLabel(picked, name),
      onTap: (id) => { where.tap(picked, list, id); paint(); },
    });
    const left = el('div', 'ua-left');
    left.append(placeSwitch((next) => { where.what = next; paint(); }), picture.node, el('p', 'ua-hint'));
    const head = el('div', 'ua-head');
    const face = el('span', 'sp-bit');
    const title = el('h2', '', tr('usage_ask_title', 'How do you want to use Xenon?'));
    title.id = 'ua-title';
    const titles = el('div', 'ua-titles');
    titles.append(stepDots(), title);
    head.append(face, titles);
    const cards = el('div', 'ua-cards');
    cards.setAttribute('role', 'radiogroup');
    cards.setAttribute('aria-labelledby', 'ua-title');
    const go = el('button', 'ua-go', tr('usage_ask_go', 'Continue'));
    go.type = 'button';
    go.addEventListener('click', () => confirm());
    const right = el('div', 'ua-right');
    right.append(head, subLine(), cards, go, otherWays(() => confirm(plan().PHONE), () => confirm(plan().BROWSER)));
    question = [...right.children];
    const box = el('div', 'ua-box');
    box.append(left, right);
    overlay.append(box);
    document.body.appendChild(overlay);
    bit = meetBit(face);
  }

  function close() {
    if (!overlay) return;
    if (window.UsageAskKey?.isOn()) window.UsageAskKey.cancel();
    if (window.UsageAskPreset?.isOn()) window.UsageAskPreset.cancel();
    if (window.UsageAskGear?.isOn()) window.UsageAskGear.cancel();
    if (window.UsageAskPhone?.isOn()) window.UsageAskPhone.cancel();
    document.removeEventListener('keydown', onKey, true);
    removeEventListener('xenon-gear', onGear);
    overlay.letGo?.();
    overlay.remove();
    overlay = picture = null;
    if (bit && window.BitApp) window.BitApp.sweep();
    bit = null;
    document.body.classList.remove('first-run-asking');
    if (typeof window.ambientFreeze === 'function') window.ambientFreeze('usage-ask', false);
  }

  // Xenon over the screen on `section`, for "Choose another shortcut": the key itself may be
  // what does not work, so it is never the way there.
  function openMenu(section) {
    fetch(SERVER + '/screen-menu', {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ open: true, section }),
    }).catch((e) => console.warn('[usage-ask] Xenon did not open', e));
  }

  function placeDashboard(answer, phone) {
    if (answer.phone) { window.SurfacePicker.setUpPhone(phone); return; }
    if (typeof window.setSurfaceChoice === 'function') window.setSurfaceChoice({ ...answer.surface, asked: true });
    const native = window.XenonNative;
    if (answer.dash && native && typeof native.chooseScreen === 'function') {
      native.chooseScreen(answer.dash, native.displayState().fullscreen);
    }
  }

  // The guide to the first widget: where a dashboard stays on this PC, and nothing else opened over it
  // (the phone's page in Settings does when its step never came: `phone` is then '').
  const guided = (answer, phone) => (answer.phone ? phone === 'keep' || phone === 'later' : answer.usage !== 'widgets');

  // One at a time: each looks at the places the last one took.
  async function placeStarters(answer, preset) {
    for (const action of plan().starters(answer, list, preset, plan().shownNow())) {
      try {
        const res = await fetch(SERVER + '/actions/run', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action),
        });
        const done = await res.json();
        if (!done || done.ok !== true) console.warn('[usage-ask] not placed: ' + action.widget, done && done.error);
      } catch (e) {
        console.warn('[usage-ask] not placed: ' + action.widget, e);
      }
    }
  }

  async function confirm(mode = picked) {
    if (leaving) return;
    leaving = true;
    let answer = answerNow(mode);
    const total = 1 + stepsAfter(answer);   // counted once: the dots never change under the person
    let paged = false;   // the page took the layout already: the phone that came in opens on it
    const kit = {
      tr, el, total, gearDue: gearDue(), keyDue: keyDue(answer), backButton,
      key: (back) => keyStep(overlay, answer, back),
      phoneDue: answer.phone,
      onPaired: (layout) => { paged = true; steps.apply(layout, answer, tr); },
      mark: (n) => stepMark(overlay, n, total),
    };
    const steps = await stepsHere();   // did not come: only the key
    if (!overlay) return;   // closed while it waited
    if (answer.phone) where.paint(overlay, picture, mode, list, false);   // chosen from the line under the rows, the phone is not in the picture yet
    const made = steps ? await steps.walk(overlay, answer, picture, kit) : { key: await kit.key() };
    if (!overlay) return;   // closed under a step: nothing was answered
    if (!made) { reopen(); return; }   // Back from the first step
    const { preset = null, key = '', phone = '', gear = null } = made;
    let toDriver = leavesForDriver(answer);
    // The dialog melts into what the person just chose, or into Bit's birth where one is due
    // (companion.js). "Widgets only" has no dashboard to melt into: the dialog stays until the
    // window goes, so the dashboard never shows; with a birth due it melts into that stage, and the
    // window goes when the stage does (layers-shell.js).
    const making = toDriver && !answer.browser ? await steps?.deskMake?.() : null;
    const melt = !toDriver || !!making || window.BitCompanion?.meeting?.() === true;
    if (melt) await window.XenonMelt(() => { close(); window.dispatchEvent(new CustomEvent('xenon-first-run-done')); });
    placeDashboard(answer, phone);
    if (!paged) steps?.apply(preset, answer, tr);
    // Before the mode: 'widgets' trades this page for the small driver page.
    await placeStarters(answer, preset);
    if (answer.browser) ({ answer, toDriver } = await inBrowser(answer, close));
    if (guided(answer, phone)) window.EditDashboard?.startGuide();
    const saved = typeof updateUsageMode === 'function' ? updateUsageMode(answer.usage) : null;
    window.XenonUsageMarks?.mark('start.mode.' + answer.usage);   // first week (usage-marks)
    if (preset) window.XenonUsageMarks?.mark('start.preset.' + preset.id);
    if (key === 'other') openMenu('keys');
    await saved;
    await making?.();
    steps?.finishGear?.(gear, toDriver);
    if (toDriver && !melt) setTimeout(close, DRIVER_WAIT_MS);
    leaving = false;
  }

  // Back from the first step: the question again, as the person left it.
  function reopen() {
    leaving = false;
    putBack(overlay, question);
    fill();
    focusChosen();
  }

  // Arrows move the choice like any radio group; Enter confirms, unless what has the focus has its own click.
  function onKey(e) {
    overlay?.classList.add('is-keyed');   // in the steps too: the ring shows from the first key
    if (!overlay || leaving || window.UsageAskKey?.isOn()) return;
    const modes = plan().cards(list);
    const i = modes.indexOf(picked);
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') choose(modes[(i + 1) % modes.length]);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') choose(modes[(i + modes.length - 1) % modes.length]);
    else if (e.key === 'Enter' && !e.repeat) {
      if (e.target && e.target.closest && e.target.closest('.ua-screen, .ua-phone-go')) return;
      e.preventDefault();
      confirm();
      return;
    } else return;
    e.preventDefault();
  }

  function open() {
    touched = false;
    leaving = false;
    where.reset();
    read();
    build();
    fill();
    bringSteps();
    // Tab stays in the dialog, its steps too. Esc is left alone: the question has no "later".
    overlay.letGo = window.DialogFocus?.hold(overlay, { onEsc() {}, leavesEsc: () => true });
    document.addEventListener('keydown', onKey, true);
    addEventListener('xenon-gear', onGear);
    document.body.classList.add('first-run-asking');
    if (window.XenonToast) window.XenonToast.dismissAll();
    if (typeof window.ambientFreeze === 'function') window.ambientFreeze('usage-ask', true);
    focusChosen();
  }

  // This PC's hardware answered while the question is up: one step more, so one dot more.
  function onGear() { if (overlay && !leaving) paint(); }

  // `returning`: this is an update, not a new install. Asked at each round of settings from the engine
  // (js/settings/hydrate-apply.js), one of which may come while an answer is still being kept.
  function maybeStart({ returning = false } = {}) {
    if (overlay || leaving) return true;
    if (!shouldAsk()) return false;
    if (returning) {
      if (typeof updateUsageMode === 'function') updateUsageMode('both');
      return false;
    }
    open();
    return true;
  }

  function onDisplays() {
    if (!overlay || leaving) return;
    read();
    fill();
    focusChosen();
  }

  // The rows and elements it is drawn from, for the browser's own question (js/paired/surface-picker.js).
  const pieces = Object.freeze({ tr, el, subLine, choiceRow, paintRows, meetBit, stepDots, stepMark, putBack, bringSteps,
    walkUse: (box, shown, phone) => walkUse(box, shown, { tr, el, backButton, stepMark, phone }), applyUse: (made) => applyUse(made, tr) });
  window.UsageAsk = { maybeStart, shouldAsk, onDisplays, isOpen: () => !!overlay, close, pieces };
})();

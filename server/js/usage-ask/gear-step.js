'use strict';

// The first run's step about this PC's own hardware: the pump's screen, the lights and the fans it
// was found to have (js/first-run/gear.js), with a picture of them alive and a switch each. It comes
// only where something was found in time, so most laptops and every Mac never see it. Nothing is on
// until it is tapped, and Continue is always there. Resolves the parts left on.
(() => {
  let step = null;   // { rows, picture, resolve }

  function finish() {
    if (!step) return;
    const { rows, picture, resolve } = step;
    step = null;
    document.removeEventListener('keydown', onKey, true);
    picture.stop();
    resolve(rows.picks());
  }

  // Enter goes on, unless it is on a switch or Back, which have their own press.
  function onKey(e) {
    if (e.key !== 'Enter' || e.repeat || e.target?.closest?.('.fg-row, .fg-choose, .ua-back, .ua-go')) return;
    e.preventDefault();
    finish();
  }

  // host: the dialog's column (its .ua-head stays); ctx: { tr, el, back, gear, picks, left }, `left` the
  // picture's side of the dialog, `picks` what was on before the person came back with Back.
  function run(host, ctx) {
    if (step) finish();
    const { tr, el, gear } = ctx;
    host.querySelector('.ua-head h2').textContent = tr('gear_title', 'Look what your PC can do');
    const sub = el('p', 'ua-sub', tr('gear_sub', 'I found these in your PC. Try them: a second tap puts everything back.'));
    const picture = window.XenonGearPicture.create(gear);
    const rows = window.XenonGearRows.create(gear, { tr, el, picks: ctx.picks, onPick: (ids) => picture.pick(ids) });
    const go = el('button', 'ua-go', tr('usage_ask_go', 'Continue'));
    go.type = 'button';
    go.addEventListener('click', finish);
    [...host.children].forEach((n) => { if (!n.classList.contains('ua-head')) n.remove(); });
    const acts = el('div', 'ua-acts');
    acts.append(...(ctx.back ? [ctx.back] : []), go);
    host.append(sub, rows.node, acts);
    ctx.left.append(picture.node);
    picture.pick(rows.picks());
    return new Promise((resolve) => {
      step = { rows, picture, resolve };
      document.addEventListener('keydown', onKey, true);
      go.focus({ preventScroll: true });   // on a narrow window the picture stays in sight
      if (host.closest('.ua-overlay')) host.closest('.ua-overlay').scrollTop = 0;
    });
  }

  window.UsageAskGear = { run, isOn: () => !!step, cancel: finish };
})();

'use strict';

// The first run's second question: "What do you use it for?". Five starter layouts
// (packages/core/src/starter-presets.js) as rows, the one this PC suggests first and already
// chosen. A row names the tiles it puts on THIS PC: a tile the PC cannot show is not promised.
// The person always chooses; nothing is applied here, the answer goes back to
// js/usage-ask/usage-ask.js, which applies it with everything else. Resolves the layout as
// this PC gets it (starterPresets.resolve).
(() => {
  let step = null;   // { ctx, rows, picked, resolve }

  const table = () => window.Xenon.starterPresets;
  const resolved = () => table().resolve(step.picked, step.ctx.facts);

  // What the row puts on screen: the page's tiles, or the desktop widgets where there is no page.
  function tilesLine(ctx, id) {
    const made = table().resolve(id, ctx.facts);
    return (ctx.widgetsOnly ? made.desk : made.tiles).map((tile) => ctx.tr('layout_widget_' + tile, tile)).join(', ');
  }

  function paint() {
    step.rows.forEach((b) => {
      const on = b.dataset.preset === step.picked;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    step.ctx.onPick(resolved());
  }

  function choose(id) {
    step.picked = id;
    paint();
    step.rows.find((b) => b.dataset.preset === id).focus();
  }

  function finish() {
    if (!step) return;
    const { resolve } = step;
    const answer = resolved();
    document.removeEventListener('keydown', onKey, true);
    step = null;
    resolve(answer);
  }

  // Arrows move the choice like any radio group, Enter confirms. A held Enter is the one that
  // answered the question before: it must not answer this one too.
  function onKey(e) {
    if (!step || e.target?.closest?.('.ua-back')) return;
    const ids = step.rows.map((b) => b.dataset.preset);
    const i = ids.indexOf(step.picked);
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') choose(ids[(i + 1) % ids.length]);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') choose(ids[(i + ids.length - 1) % ids.length]);
    else if (e.key === 'Enter' && !e.repeat) finish();
    else return;
    e.preventDefault();
  }

  function row(id, advised, ctx) {
    const b = ctx.el('button', 'ua-card');
    b.type = 'button';
    b.dataset.preset = id;
    b.setAttribute('role', 'radio');
    const title = ctx.el('span', 'ua-row-title');
    title.append(ctx.el('b', '', table().NAMES[id]));
    if (id === advised) title.append(ctx.el('span', 'ua-rec', ctx.tr('usage_ask_recommended', 'Recommended')));
    const words = ctx.el('span', 'ua-words');
    words.append(title, ctx.el('span', 'ua-body', tilesLine(ctx, id)));
    b.append(ctx.el('span', 'ua-ring'), words);
    b.addEventListener('click', () => choose(id));
    b.addEventListener('dblclick', finish);
    return b;
  }

  // host: the dialog's column (its .ua-head stays, its title changes); ctx: { tr, el, facts:
  // { can, found }, widgetsOnly, onPick(resolved), picked, back }, `picked` the row chosen before
  // the person came back with Back; `back` sits beside Continue. Everything under the head is replaced.
  function run(host, ctx) {
    if (step) finish();
    const advised = table().advise(ctx.facts);
    const ids = [advised, ...table().IDS.filter((id) => id !== advised)];
    host.querySelector('.ua-head h2').textContent = ctx.tr('usage_preset_title', 'What do you use it for?');
    const sub = ctx.el('p', 'ua-sub', ctx.tr('usage_preset_sub', 'It sets what Xenon starts with. You can change everything later.'));
    const cards = ctx.el('div', 'ua-cards uap-cards');
    cards.setAttribute('role', 'radiogroup');
    cards.setAttribute('aria-labelledby', 'ua-title');
    const rows = ids.map((id) => row(id, advised, ctx));
    cards.append(...rows);
    const go = ctx.el('button', 'ua-go', ctx.tr('usage_ask_go', 'Continue'));
    go.type = 'button';
    go.addEventListener('click', finish);
    [...host.children].forEach((n) => { if (!n.classList.contains('ua-head')) n.remove(); });
    const acts = ctx.el('div', 'ua-acts');
    acts.append(...(ctx.back ? [ctx.back] : []), go);
    host.append(sub, cards, acts);
    return new Promise((resolve) => {
      step = { ctx, rows, picked: ids.includes(ctx.picked) ? ctx.picked : advised, resolve };
      document.addEventListener('keydown', onKey, true);
      paint();
      rows.find((b) => b.dataset.preset === step.picked).focus();
    });
  }

  window.UsageAskPreset = { run, isOn: () => !!step, cancel: finish };
})();

'use strict';

// The first run's second question: "What do you use it for?". The starter layouts this PC can have
// (packages/core/src/starter-presets.js offered), the ones that suit it most first: four rows, the
// advised one already chosen, and the others one tap away as pictures of what each looks like. The
// mouse over one shows it on the big picture beside; leaving it brings back the chosen one. The names
// of the tiles are those it puts on THIS PC: a tile the PC cannot show is not promised.
// The person always chooses; nothing is applied here, the answer goes back to
// js/usage-ask/usage-ask.js, which applies it with everything else. Resolves the layout as
// this PC gets it (starterPresets.resolve).
(() => {
  const FIRST_ROWS = 4;
  let step = null;   // { ctx, ids, cards, items, line, more, picked, all, resolve }

  const table = () => window.Xenon.starterPresets;
  const made = (id) => table().resolve(id, step.ctx.facts);
  const nameOf = (ctx, id) => ctx.tr('starter_name_' + id, table().NAMES[id]);

  // What the layout puts on screen: the page's tiles, or the desktop widgets where there is no page.
  function tilesLine(ctx, id) {
    const got = table().resolve(id, ctx.facts);
    return (ctx.widgetsOnly ? got.desk : got.tiles).map((tile) => ctx.tr('layout_widget_' + tile, tile)).join(', ');
  }

  // With no dashboard two layouts can bring the very same widgets: the first of them stands for both.
  function offered(ctx) {
    const ids = table().offered(ctx.facts);
    if (!ctx.widgetsOnly) return ids;
    const brings = (id) => { const got = table().resolve(id, ctx.facts); return [...got.desk].sort().join() + got.hud; };
    return ids.filter((id, i) => ids.findIndex((other) => brings(other) === brings(id)) === i);
  }

  function paint() {
    step.items.forEach((b) => {
      const on = b.dataset.preset === step.picked;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    look(step.picked);
    step.ctx.onPick(made(step.picked));
  }

  // The big picture and, under the pictures, the words of the one being looked at.
  function look(id) {
    step.line.textContent = tilesLine(step.ctx, id);
    step.ctx.onLook?.(made(id));
  }

  const itemOf = (id) => step.items.find((b) => b.dataset.preset === id);

  function choose(id) {
    step.picked = id;
    paint();
    itemOf(id).focus();
  }

  function finish() {
    if (!step) return;
    const { resolve } = step;
    const answer = made(step.picked);
    document.removeEventListener('keydown', onKey, true);
    step = null;
    resolve(answer);
  }

  // How many pictures stand on a row: up and down move by it.
  function across() {
    if (!step.all) return 1;
    const top = step.items[0].offsetTop;
    const n = step.items.findIndex((b) => b.offsetTop !== top);
    return n > 0 ? n : step.items.length;
  }

  // Arrows move the choice like any radio group, Enter confirms. A held Enter is the one that
  // answered the question before: it must not answer this one too.
  function onKey(e) {
    if (!step || e.target?.closest?.('.ua-back, .uap-more')) return;
    const ids = step.items.map((b) => b.dataset.preset);
    const move = (by) => {
      const to = ids.indexOf(step.picked) + by;
      choose(ids[Math.abs(by) > 1 && (to < 0 || to >= ids.length) ? ids.indexOf(step.picked) : (to + ids.length) % ids.length]);
    };
    if (e.key === 'ArrowRight') move(1);
    else if (e.key === 'ArrowLeft') move(-1);
    else if (e.key === 'ArrowDown') move(across());
    else if (e.key === 'ArrowUp') move(-across());
    else if (e.key === 'Enter' && !e.repeat) finish();
    else return;
    e.preventDefault();
  }

  // Row or picture, it is one answer of the group: a tap chooses it, two take it.
  function item(id, className, ...kids) {
    const b = step.ctx.el('button', className);
    b.type = 'button';
    b.dataset.preset = id;
    b.setAttribute('role', 'radio');
    b.append(...kids);
    b.addEventListener('click', () => choose(id));
    b.addEventListener('dblclick', finish);
    b.addEventListener('pointerenter', (e) => { if (step && e.pointerType === 'mouse') look(id); });
    b.addEventListener('pointerleave', (e) => { if (step && e.pointerType === 'mouse') look(step.picked); });
    return b;
  }

  const advised = (id) => (id === step.ids[0] ? [step.ctx.el('span', 'ua-rec', step.ctx.tr('usage_ask_recommended', 'Recommended'))] : []);

  function row(id) {
    const { ctx } = step;
    const title = ctx.el('span', 'ua-row-title');
    title.append(ctx.el('b', '', nameOf(ctx, id)), ...advised(id));
    const words = ctx.el('span', 'ua-words');
    words.append(title, ctx.el('span', 'ua-body', tilesLine(ctx, id)));
    return item(id, 'ua-card', ctx.el('span', 'ua-ring'), words);
  }

  function picture(id) {
    const { ctx } = step;
    const name = ctx.el('span', 'uap-name');
    name.append(ctx.el('b', '', nameOf(ctx, id)), ...advised(id));
    const b = item(id, 'uap-pic', window.UsageAskPicture.thumb(made(id), ctx.widgetsOnly), ctx.el('span', 'ua-ring'), name);
    b.setAttribute('aria-label', `${nameOf(ctx, id)}: ${tilesLine(ctx, id)}`);
    return b;
  }

  // The four rows, or every layout as a picture.
  function show(all) {
    step.all = all;
    step.items = all ? step.ids.map(picture) : step.ids.slice(0, FIRST_ROWS).map(row);
    step.cards.classList.toggle('is-all', all);
    step.cards.replaceChildren(...step.items);
    step.line.hidden = !all;
    const { tr } = step.ctx;
    step.more.textContent = all ? tr('usage_preset_less', 'Show fewer') : tr('usage_preset_all', 'See all {n}').replace('{n}', String(step.ids.length));
    step.more.setAttribute('aria-expanded', all ? 'true' : 'false');
    step.more.hidden = step.ids.length <= FIRST_ROWS;
    // Fewer rows again, and the chosen one is not among them: the advised one is.
    if (!itemOf(step.picked)) step.picked = step.ids[0];
    paint();
  }

  // host: the dialog's column (its .ua-head stays, its title changes); ctx: { tr, el, facts:
  // { can, found }, widgetsOnly, onPick(resolved), onLook(resolved), picked, back }, `picked` the one chosen
  // before the person came back with Back; `back` sits beside Continue. Everything under the head is replaced.
  function run(host, ctx) {
    if (step) finish();
    const ids = offered(ctx);
    host.querySelector('.ua-head h2').textContent = ctx.tr('usage_preset_title', 'What do you use it for?');
    const sub = ctx.el('p', 'ua-sub', ctx.tr('usage_preset_sub', 'Sample widgets to start from. Then add as many as you like, customize them or create your own.'));
    const cards = ctx.el('div', 'ua-cards uap-cards');
    cards.setAttribute('role', 'radiogroup');
    cards.setAttribute('aria-labelledby', 'ua-title');
    const line = ctx.el('p', 'uap-line');
    const more = ctx.el('button', 'uap-more');
    more.type = 'button';
    more.addEventListener('click', () => { show(!step.all); if (step.all) itemOf(step.picked).focus(); });
    const go = ctx.el('button', 'ua-go', ctx.tr('usage_ask_go', 'Continue'));
    go.type = 'button';
    go.addEventListener('click', finish);
    [...host.children].forEach((n) => { if (!n.classList.contains('ua-head')) n.remove(); });
    const acts = ctx.el('div', 'ua-acts');
    acts.append(...(ctx.back ? [ctx.back] : []), go);
    host.append(sub, cards, line, more, acts);
    return new Promise((resolve) => {
      step = { ctx, ids, cards, line, more, items: [], all: false, picked: ids.includes(ctx.picked) ? ctx.picked : ids[0], resolve };
      document.addEventListener('keydown', onKey, true);
      show(ids.indexOf(step.picked) >= FIRST_ROWS);
      itemOf(step.picked).focus();
    });
  }

  window.UsageAskPreset = { run, isOn: () => !!step, cancel: finish };
})();

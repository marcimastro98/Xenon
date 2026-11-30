'use strict';
// What the supporter pass gives, said in the Supporters tab of the Bit's room (bit-companion/wardrobe.js,
// wardrobe-tabs.js intro, which says one a month): the earlier months' items too while the pass runs,
// the Sparks and packs of the Store's plan (store-supporters/sparks-store.js), and its price or "included".
// Then this month's item big, the Bit wearing it, before the earlier ones; next month's comes last, blurred.
// Only facts the hub keeps (server/bit/keep.js). Every word is textContent. Loaded with the companion.
(() => {
  const WHOLE = [-3, -5, 18, 16]; // the Bit from its hat to the floor

  // The month of an item ('YYYY-MM') by its name in the app's language.
  function monthName(month) {
    const [y, m] = String(month).split('-').map(Number);
    try {
      return new Intl.DateTimeFormat(typeof lang === 'string' ? lang : 'en', { month: 'long', timeZone: 'UTC' }).format(Date.UTC(y, m - 1, 1));
    } catch { return String(month); }
  }

  /**
   * Under the Supporters tab's heading: what the pass gives, one line each, then its price and the way to it,
   * or that this PC has it. A paired phone shows the facts only: the pass is used on the PC.
   * @param {HTMLElement} note the tab's intro (wardrobe-tabs.js)
   * @param {{ say: Function, num: Function, signal: AbortSignal }} ctx
   */
  function facts(note, ctx) {
    const plan = window.SparksStore;
    const lines = [ctx.say('mybit_pass_earlier')]; // the tab's line already says one a month
    if (plan?.MONTHLY) lines.push(ctx.say('sparks_plan_sparks', { n: ctx.num(plan.MONTHLY) }), ctx.say('sparks_plan_packs'));
    note.append(...lines.map((text) => makeEl('span', 'broom-pass-fact', text)));
    if (window.RemoteSurface?.isRemote?.()) return;
    const join = window.BitKeep?.join?.(ctx);
    Promise.resolve(window.XenonCredits?.supporterSaved?.() ?? false).then((saved) => {
      if (ctx.signal.aborted) return;
      if (saved) { note.append(makeEl('span', 'broom-pass-mine', ctx.say('sparks_plan_mine'))); return; }
      if (plan?.MEMBER_USD) note.append(makeEl('span', 'broom-pass-price', ctx.say('sparks_plan_price', { usd: ctx.num(plan.MEMBER_USD) })));
      if (join) note.append(join);
    }, () => {});
  }

  /** Pure: the supporters' items in the order they show: this month's first, then back in time, then the one to come. */
  function order(items, soon) {
    return [...items].sort((a, b) => Number(soon(a)) - Number(soon(b)) || String(b.month).localeCompare(String(a.month)));
  }

  /**
   * The Supporters tab's cards in that order, the first one big: the Bit wearing it whole, and its month.
   * @param {HTMLElement[]} cards the tab's cards (wardrobe.js card), one per entry
   * @param {{ it: object }[]} shown their entries, in the same order
   * @param {{ figure: Function }} kit the rail's hands
   * @param {{ say: Function }} ctx
   */
  function arrange(cards, shown, kit, ctx) {
    const soon = (it) => window.BitKeep?.soon(it) === true;
    const byItem = new Map(shown.map((e, i) => [e.it, cards[i]]));
    const items = order(shown.map((e) => e.it).filter((it) => it.source === 'supporter'), soon);
    const rest = shown.filter((e) => e.it.source !== 'supporter').map((e) => byItem.get(e.it));
    const top = items[0];
    const big = top && byItem.get(top);
    if (big) {
      big.classList.add('is-feature');
      big.querySelector('.broom-card-art')?.replaceChildren(kit.figure(window.BitApp?.dressed([top.id]) || null, WHOLE));
      big.querySelector('.broom-card-name')?.after(makeEl('span', 'broom-pass-month', ctx.say('mybit_pass_month', { month: monthName(top.month) })));
    }
    return [...items.map((it) => byItem.get(it)), ...rest];
  }

  window.BitPass = { facts, arrange, order };
})();

'use strict';
// The packs of the Store's Sparks tab (sparks-store.js), a card each: its Sparks on the stage of the
// supporters' ticket, the amount and its gift, what Bit makes with it at each of its levels, and the key
// with the price. The whole card is the link; a tap on it starts the wait for the purchase
// (xenon-credits.js hears [data-xc-pack]).
(() => {
  // The heap of each pack, one more spark and then a pile: [px from the middle, px up from the floor, px of one of its cells].
  const HEAPS = [
    [[0, 0, 5]],
    [[-32, 0, 5], [34, 0, 4], [3, 50, 2]],
    [[-56, 0, 4], [56, 0, 4], [-30, 44, 3], [30, 44, 3], [0, 66, 2], [0, 0, 5]],
  ];
  // The one of the Store's band: they lie low and wide, as in a hoard.
  const PILE = [
    [-146, 0, 3], [-104, 0, 4], [-60, 0, 3], [58, 0, 4], [102, 0, 3], [146, 0, 3], [-20, 0, 4], [20, 0, 3],
    [-80, 30, 3], [-38, 32, 3], [2, 30, 3], [42, 33, 3], [82, 30, 3], [-58, 56, 2], [-16, 57, 2], [24, 56, 2],
  ];
  const el = makeEl; // shared DOM factory from utils.js
  const C = () => window.XenonCredits;

  /** Pure: the pack that gives the most Sparks per dollar: a fact the prices show. */
  const bestOf = (packs) => packs.reduce((best, p) => (!best || p.credits / p.usd > best.credits / best.usd ? p : best), null);

  function heapOf(sparks) {
    const scene = el('span', 'sparks-pack-scene');
    scene.setAttribute('aria-hidden', 'true');
    for (const [x, up, cell] of sparks) {
      const spark = C().spark({ still: true });
      for (const [name, px] of [['--x', x], ['--up', up], ['--cell', cell]]) spark.style.setProperty(name, `${px}px`);
      scene.appendChild(spark);
    }
    return scene;
  }

  // The best value stands on gold, and its floor says so: no word lies over the picture or the amount.
  function stage(heap, best) {
    const box = el('span', 'sparks-pack-stage');
    box.append(heapOf(heap), el('span', 'sparks-pack-floor', best ? t('sparks_shop_best') : ''));
    return box;
  }

  /** A hoard of Sparks, cut like the supporters' ticket: the picture of the Store's band. */
  function pile() {
    const root = el('div', 'spass is-sparks');
    const ticket = root.appendChild(el('div', 'spass-ticket'));
    ticket.append(heapOf(PILE), el('span', 'sparks-pack-floor'));
    return root;
  }

  // "2200 Sparks": the number large and its word beside it, in the order of the language, then the part that is a gift.
  function amount(pack) {
    const box = el('span', 'sparks-pack-amount');
    const [before, after] = t('xai_pack_credits').split('{n}');
    if (before) box.appendChild(el('span', '', before.trim()));
    box.appendChild(el('b', '', C().format(pack.credits)));
    if (after) box.appendChild(el('span', '', after.trim()));
    const gift = C().packBonus(pack);
    if (gift > 0) box.appendChild(el('span', 'sparks-pack-gift', t('xai_pack_bonus').replace('{n}', C().format(gift))));
    return box;
  }

  // Every level, not only the one picked: a buyer may switch, and the counts differ by fifty times.
  function levels(pack) {
    const list = el('ul', 'sparks-pack-levels');
    for (const model of Object.keys(C().WIDGET_COST)) {
      const row = list.appendChild(el('li'));
      row.appendChild(el('b', '', C().format(C().widgetsFor(pack.credits, model))));
      row.appendChild(el('span', '', t(`xai_model_${model}`)));
    }
    return list;
  }

  function card(pack, i, best) {
    const a = el('a', 'sparks-pack' + (best ? ' is-best' : ''));
    a.href = C().TOPUP_URL;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.setAttribute('data-xc-pack', String(pack.credits));
    const price = window.Xenon.format.formatMoney(pack.usd, 'USD', typeof lang === 'string' ? lang : 'en');
    a.append(
      stage(HEAPS[i], best),
      amount(pack),
      el('span', 'sparks-pack-makes', t('sparks_pack_models_head')),
      levels(pack),
      window.SupporterPass.key(el('span', 'sparks-pack-buy', t('sparks_pack_buy')), price),
    );
    return a;
  }

  /** The three packs, a card each. */
  function list() {
    const packs = C().PACKS;
    const best = bestOf(packs);
    const box = el('div', 'sparks-pack-list');
    packs.forEach((pack, i) => { box.appendChild(card(pack, i, pack === best)); });
    return box;
  }

  window.SparksPacks = Object.freeze({ list, pile });
})();

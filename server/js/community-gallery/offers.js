// The ways to the supporter pass and to Sparks in the Store: the two keys of a locked entry, and the
// bands among the posters. The pass is always its ticket (js/store-supporters/supporter-pass.js).
'use strict';

// Of the Store: isSaved() a code is kept here, weekIsOpen() the free week can still be had,
// lookingAt() the id of the entry on its page.
window.CommunityGalleryOffers = (wrapper) => {
  const { goView, supportHref, isSaved, weekIsOpen, lookingAt } = wrapper;

  const { t, el } = window.CommunityGalleryWords;

  // "Become a supporter": the way to the membership page for someone without a code. The ticket where
  // it is the main key (`cst-key`), a quiet key beside the free week.
  function becomeSupporterButton(cls, source) {
    const a = el('a', cls, t('gallery_supporters_join', 'Become a supporter'));
    a.href = supportHref(source || 'store-locked'); a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.dataset.supportSource = source || 'store-locked';
    if (lookingAt()) a.dataset.supportEntry = lookingAt();
    const P = window.SupporterPass;
    return cls.startsWith('cst-key') ? P.ticket(a, { terms: P.price(), small: true }) : P.key(a, P.price());
  }

  function tryTrialButton(cls) {
    const b = el('button', cls, t('trial_try_btn', 'Try 7 days free'));
    b.type = 'button';
    b.addEventListener('click', () => { if (window.TrialPass) window.TrialPass.openTry('store', { entry: lookingAt() }); });
    return window.SupporterPass.ticket(b, { kind: 'week', terms: t('trial_try_terms', 'No card, it ends by itself'), small: true });
  }

  // An offer among the posters: its picture, what it brings in one line, its keys.
  function offerBand(picture, title, line, keys) {
    const band = el('div', 'cst-offer has-pass');
    const words = el('div', 'cst-offer-words');
    const row = el('div', 'cst-band-keys');
    row.append(...keys);
    if (title) words.append(el('b', null, title));
    words.append(typeof line === 'string' ? el('p', null, line) : line, row);
    band.append(picture, words);
    return band;
  }

  // The offer over the posters: the free week leads where it can still be had. A PC that keeps
  // a code has the membership: it is told so in one line, with nothing to buy.
  function supporterBand() {
    if (isSaved()) {
      const band = el('div', 'cst-offer');
      band.appendChild(el('p', null, t('gallery_supporters_lead_saved', 'Themes and packs reserved for Xenon supporters. Your saved code unlocks them.')));
      return band;
    }
    const free = weekIsOpen();
    const join = becomeSupporterButton(free ? 'cst-plain' : 'cst-key', 'store-section');
    return offerBand(window.PassShow.card(), '', window.SupporterPass.facts(free ? 'week' : 'offer'), free ? [tryTrialButton('cst-key'), join] : [join]);
  }

  // Sparks beside the membership: a heap of them, what Bit makes with them, and the way to the
  // Sparks view, the one place they are sold.
  function sparksBand() {
    const C = window.XenonCredits;
    if (!window.SparksStore || !window.SparksPacks || !C) return null;
    const go = el('button', 'cst-plain', t('sparks_shop_open', 'See the packs'));
    go.type = 'button';
    go.addEventListener('click', () => goView('__sparks'));
    const least = window.Xenon.format.formatMoney(Math.min(...C.PACKS.map((p) => p.usd)), 'USD', typeof lang === 'string' ? lang : 'en');
    window.SupporterPass.key(go, t('sparks_shop_from', 'from {price}').replace('{price}', least));
    return offerBand(window.SparksPacks.pile(), t('xai_balance_unit', 'Sparks'), t('sparks_shop_line'), [go]);
  }

  return { becomeSupporterButton, tryTrialButton, supporterBand, sparksBand };
};

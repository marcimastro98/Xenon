'use strict';
// The Store's Sparks tab: where Sparks are bought, and what they are for.
// Every "Buy Sparks" in the app lands here (XenonCredits.openShop), so the
// packs, the email a purchase must use and the wait for a purchase live in one
// place. Catalog entries arrive through the Store (ctx.catalog) and are drawn
// with the Store's own card (ctx.renderCard): catalog text never reaches
// innerHTML here; only the engine's own Bit and spark markup does.
(function () {
  const t = (k, fb) => {
    const v = (typeof window.t === 'function') ? window.t(k) : k;
    return (v === k && fb != null) ? fb : v;
  };
  const el = makeEl; // shared DOM factory from utils.js
  const MAKER_URL = 'https://xenon-app.com/maker/';
  // Sparks each supporter month includes (the hub's AI_INCLUDED_CREDITS), as
  // the offer lines say it.
  const MONTHLY = 300;
  // The monthly membership on Buy Me a Coffee, in US dollars.
  const MEMBER_USD = 5;
  // Where a refund is asked for: the seller's address, as the privacy page gives it.
  const SALES_MAIL = 'support@xenon-app.com';
  // A Store entry Sparks open: priced, and not a limited edition (never sold).
  const soldForSparks = (e) => !!e && !e.limited && Number.isInteger(e.sparks) && e.sparks > 0;

  function C() { return window.XenonCredits; }
  function fmt(n) { return C() ? C().format(n) : String(n); }

  // The line under the name says what Sparks do here: Bit always, the Store
  // only while it sells something for them.
  function hero(state, sellsItems) {
    const head = el('div', 'sparks-hero');
    const mark = el('span', 'sparks-hero-mark');
    mark.setAttribute('aria-hidden', 'true');
    if (C()) mark.appendChild(C().spark());
    const words = el('div', 'sparks-hero-words');
    words.appendChild(el('h3', 'sparks-hero-title', t('xai_balance_unit', 'Sparks')));
    words.appendChild(el('p', 'sparks-hero-sub', t(sellsItems ? 'sparks_shop_sub' : 'sparks_shop_sub_bit')));
    head.append(mark, words);
    if (state && state.status === 'ok') {
      const bal = el('p', 'sparks-hero-balance');
      bal.setAttribute('role', 'status');
      if (C()) bal.appendChild(C().spark({ dim: C().level() === 'empty' }));
      bal.appendChild(el('b', null, fmt(state.balance)));
      bal.appendChild(el('span', null, t('sparks_shop_yours')));
      head.appendChild(bal);
      const back = refillLine(state);
      if (back) words.appendChild(back);
    }
    return head;
  }

  // A pass whose month is spent hears when the next one comes: the hub gives it on the 1st, UTC (ai-credits.js).
  function refillLine(s, now = new Date()) {
    if (s.open !== true || s.included > 0 || !(s.monthly > 0)) return null;
    const day = new Intl.DateTimeFormat(typeof lang === 'string' ? lang : 'en', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    return el('p', 'sparks-hero-refill', t('sparks_shop_refill').replace('{n}', fmt(s.monthly)).replace('{date}', day));
  }

  // The packs (sparks-packs.js), the line that says which email pays and what the last purchase made
  // from here is doing. Who sells and how a refund works are one tap away, under what they come to.
  function packs(state, owner) {
    const box = el('section', 'sparks-block sparks-packs');
    const head = el('div', 'sparks-block-head');
    head.appendChild(el('h4', 'sparks-block-title', t('sparks_shop_packs')));
    head.appendChild(el('span', 'sparks-block-hint', t('xai_packs_hint')));
    box.appendChild(head);
    if (C()) box.appendChild(window.SparksPacks.list());
    box.appendChild(el('p', 'sparks-note', payNote(state, owner)));
    const terms = el('details', 'sparks-terms');
    terms.appendChild(el('summary', null, t('sparks_pack_terms')));
    terms.appendChild(el('p', 'sparks-note', t('sparks_pack_note').replace('{mail}', SALES_MAIL)));
    box.appendChild(terms);
    const status = el('p', 'sparks-note sparks-status');
    status.setAttribute('role', 'status');
    paintStatus(status);
    box.appendChild(status);
    return box;
  }

  // The hub matches a pack by the payer's email. With the balance read, the answer
  // says whether it can; out of reach, what this PC keeps is all there is to go by.
  function payNote(state, owner) {
    if (state && state.email) return t('xai_packs_email').replace('{email}', state.email);
    const read = state && state.status === 'ok';
    const lands = read ? state.wallet === true && !state.welcomeUntil : owner.any;
    return t(lands ? 'xai_packs_note' : 'sparks_shop_code_note');
  }

  function paintStatus(node) {
    const p = C() && C().purchase();
    node.hidden = !p;
    if (!p) return;
    node.classList.toggle('is-warn', p.key === 'xai_buy_late');
    node.textContent = t(p.key).replace('{n}', fmt(p.got));
  }

  // The supporter membership: the pass (supporter-pass.js), what a month brings and one key with
  // its price. A PC that keeps a supporter code reads that it is included, with no key to join again.
  function plan(mine, ctx) {
    const box = el('section', 'sparks-block sparks-member');
    box.appendChild(el('div', 'sparks-block-head')).appendChild(el('h4', 'sparks-block-title', t(mine ? 'sparks_plan_mine' : 'sparks_plan_name')));
    const facts = el('ul', 'sparks-plan-facts');
    const fact = (mark, text) => {
      const li = facts.appendChild(el('li'));
      if (mark) { mark.setAttribute('aria-hidden', 'true'); li.appendChild(mark); }
      li.appendChild(el('span', null, text));
    };
    fact(C() ? C().spark({ still: true }) : null, t('sparks_plan_sparks').replace('{n}', fmt(MONTHLY)));
    fact(ctx.icon('supporters'), t('sparks_plan_packs'));
    fact(ctx.icon('check'), t('sparks_plan_keep'));
    const card = box.appendChild(el('div', 'sparks-plan'));
    card.append(window.SupporterPass.pass('offer'), facts);
    if (mine) return box;
    const go = el('a', 'sparks-plan-btn', t('gallery_supporters_join'));
    go.href = ctx.supportHref('sparks-shop');
    go.target = '_blank';
    go.rel = 'noopener noreferrer';
    Object.assign(go.dataset, { supportSource: 'sparks-shop', supportPlan: 'monthly' });   // the support sheet opens first (support-sheet.js), on the price the key names
    card.appendChild(window.SupporterPass.key(go, window.SupporterPass.monthly()));
    return box;
  }

  function useCard(opts) {
    const card = el('article', 'sparks-use');
    const art = el('span', 'sparks-use-art');
    art.setAttribute('aria-hidden', 'true');
    if (opts.art) art.appendChild(opts.art);
    card.appendChild(art);
    card.appendChild(el('h5', 'sparks-use-title', opts.title));
    card.appendChild(el('p', 'sparks-use-text', opts.text));
    if (opts.action) card.appendChild(opts.action);
    return card;
  }

  function button(label, onClick) {
    const b = el('button', 'cgal-btn sparks-use-btn', label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  // The person's own Bit in its colours, drawn by the engine.
  function bitIcon(cls) {
    const host = el('span', cls);
    const markup = typeof window.BitApp?.icon === 'function' ? window.BitApp.icon('idle') : '';
    if (markup) host.innerHTML = markup; // the engine's own SVG, no catalog text
    return host;
  }

  // The person's own Bit in a top hat from its shop, or Bit's icon before it hatches.
  function wardrobeArt() {
    const look = window.BitApp?.dressed(['topHat']);
    if (!look || !window.BitWardrobe) return bitIcon('sparks-bit');
    const host = el('span', 'sparks-bit');
    host.appendChild(window.BitWardrobe.figure(look));
    return host;
  }

  // Bit answers on Sparks only with Bit as the provider: the button turns that
  // on first, then opens the chat. A draft waits in the box, unsent: an answer
  // spends Sparks, so sending it stays the person's own tap.
  function openBit(close, draft) {
    if (C() && !C().active()) C().useXenon();
    close();
    if (typeof window.openMediaChat === 'function') window.openMediaChat();
    else if (typeof window.openAiPanel === 'function') window.openAiPanel();
    const box = draft ? document.getElementById('ai-text-input') : null;
    if (!box) return;
    box.value = String(draft).slice(0, box.maxLength > 0 ? box.maxLength : undefined);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function uses(ctx, items) {
    const box = el('section', 'sparks-block');
    box.appendChild(el('div', 'sparks-block-head')).appendChild(el('h4', 'sparks-block-title', t('sparks_shop_uses')));
    const grid = el('div', 'sparks-uses');
    grid.appendChild(useCard({
      art: bitIcon('sparks-bit'),
      title: t('sparks_use_bit_t'),
      text: t('sparks_use_bit_d'),
      action: button(t('sparks_use_bit_cta'), () => openBit(ctx.close)),
    }));
    if (window.BitRoom && ctx.goView) {
      grid.appendChild(useCard({
        art: wardrobeArt(),
        title: t('sparks_use_wardrobe_t'),
        text: t('sparks_use_wardrobe_d'),
        action: button(t('sparks_use_wardrobe_cta'), () => ctx.goView('__bit')),
      }));
    }
    if (items.length) {
      grid.appendChild(useCard({
        art: ctx.icon('store'),
        title: t('sparks_use_store_t'),
        text: t('sparks_use_store_d'),
        action: button(t('sparks_use_store_cta'), () => box.querySelector('.sparks-items')?.scrollIntoView({ block: 'start', behavior: 'smooth' })),
      }));
    }
    const maker = document.createElement('a');
    maker.className = 'cgal-btn sparks-use-btn';
    maker.href = MAKER_URL;
    maker.target = '_blank';
    maker.rel = 'noopener noreferrer';
    maker.textContent = t('sparks_use_maker_cta');
    grid.appendChild(useCard({ art: ctx.icon('page'), title: t('sparks_use_maker_t'), text: t('sparks_use_maker_d'), action: maker }));
    box.appendChild(grid);
    if (items.length) {
      const shelf = el('div', 'sparks-items');
      shelf.appendChild(el('h4', 'sparks-block-title', t('sparks_shop_items')));
      const rail = el('div', 'cgal-hrail');
      items.forEach((e) => rail.appendChild(ctx.renderCard(e, true)));
      shelf.appendChild(rail);
      box.appendChild(shelf);
    }
    return box;
  }

  // ctx: { catalog(): Promise<entries>, renderCard(entry, noId), icon(name), supportHref(src), close(), goView(id) }
  async function render(body, ctx) {
    const root = el('div', 'sparks-shop');
    body.replaceChildren(root);
    const credits = C();
    if (credits) credits.refresh(false);
    const [supporter, wallet, entries] = await Promise.all([
      credits ? credits.supporterSaved() : false,
      credits ? credits.sparksCodeSaved() : false,
      ctx.catalog().catch(() => []),
    ]);
    if (!root.isConnected) return;
    const owner = { supporter, any: supporter || wallet };
    const items = (Array.isArray(entries) ? entries : []).filter(soldForSparks);
    const state = credits ? credits.state : null;
    root.replaceChildren(hero(state, items.length > 0), packs(state, owner), plan(owner.supporter, ctx), uses(ctx, items));
    // A purchase landing or a new balance repaints the tab while it is open.
    if (credits) {
      const off = credits.onChange(() => {
        if (!root.isConnected) { off(); return; }
        const status = root.querySelector('.sparks-status');
        if (status) paintStatus(status);
        // The number and the line on when the month's Sparks come back, drawn again from the new balance.
        if (credits.state.status === 'ok') root.querySelector('.sparks-hero').replaceWith(hero(credits.state, items.length > 0));
      });
    }
  }

  window.SparksStore = { render, soldForSparks, openBit, MAKER_URL, MONTHLY, MEMBER_USD };
})();

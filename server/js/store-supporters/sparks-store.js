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
  function models() { return C() && C().WIDGET_COST ? Object.keys(C().WIDGET_COST) : []; }
  function modelName(m) { return t('xai_model_' + m); }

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

  // The pack that gives the most Sparks per dollar: a fact the prices show.
  function bestPack(packs) {
    return packs.reduce((best, p) => (!best || p.credits / p.usd > best.credits / best.usd ? p : best), null);
  }

  // Each pack says what it makes with every model, not only the one picked:
  // a buyer may switch, and the counts differ by fifty times.
  function dressPack(a, pack, best) {
    const reach = a.querySelector('.xai-pack-reach');
    if (reach) reach.remove();
    const list = el('ul', 'sparks-pack-models');
    // Fast, Smart and Smartest alone read like names of offers: the head says they are Bit's levels.
    list.appendChild(el('li', 'sparks-pack-models-head', t('sparks_pack_models_head', 'Widgets Bit makes with them, at each of its levels')));
    models().forEach((m) => {
      const row = el('li');
      row.appendChild(el('span', null, modelName(m)));
      row.appendChild(el('b', null, t('xai_pack_reach').replace('{n}', fmt(C().widgetsFor(pack.credits, m)))));
      list.appendChild(row);
    });
    a.appendChild(list);
    // The whole card buys; the verb sits where the eye ends, so nobody has to guess it is a button.
    a.appendChild(el('span', 'sparks-pack-buy', t('sparks_pack_buy')));
    if (pack === best) {
      a.classList.add('is-best');
      a.insertBefore(el('span', 'sparks-pack-best', t('sparks_shop_best')), a.firstChild);
    }
  }

  // The packs, big, with the line that says which email pays and what the last
  // purchase made from here is doing.
  function packs(state, owner) {
    const box = el('section', 'sparks-block sparks-packs');
    const head = el('div', 'sparks-block-head');
    head.appendChild(el('h4', 'sparks-block-title', t('sparks_shop_packs')));
    head.appendChild(el('span', 'sparks-block-hint', t('xai_packs_hint')));
    box.appendChild(head);
    if (C()) {
      const list = C().packList('cgal-btn sparks-pack');
      const best = bestPack(C().PACKS);
      Array.from(list.children).forEach((a, i) => dressPack(a, C().PACKS[i], best));
      box.appendChild(list);
    }
    box.appendChild(el('p', 'sparks-note', payNote(state, owner)));
    // Who sells and the way back, next to the price. The refund is made on Buy Me a Coffee.
    box.appendChild(el('p', 'sparks-note', t('sparks_pack_note').replace('{mail}', SALES_MAIL)));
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

  // The supporter membership as one plan: what it costs, what a month brings,
  // one action. The Store's Supporters shelf and this tab draw the same card,
  // so the offer reads the same wherever it is met. A PC that keeps a supporter
  // code reads that it is included, with no button to join again.
  // opts: { supporter, href, icon(name), primary }
  // and source, the label the support sheet counts.
  function plan(opts) {
    const mine = !!opts.supporter;
    const box = el('section', 'sparks-plan' + (mine ? ' is-mine' : ''));
    const lead = el('div', 'sparks-plan-lead');
    lead.appendChild(el('h4', 'sparks-plan-name', t('sparks_plan_name')));
    lead.appendChild(el('p', 'sparks-plan-price', mine ? t('sparks_plan_mine') : t('sparks_plan_price').replace('{usd}', String(MEMBER_USD))));
    const facts = el('ul', 'sparks-plan-facts');
    const fact = (mark, text) => {
      const li = el('li');
      if (mark) { mark.setAttribute('aria-hidden', 'true'); li.appendChild(mark); }
      li.appendChild(el('span', null, text));
      facts.appendChild(li);
    };
    fact(C() ? C().spark({ still: true }) : null, t('sparks_plan_sparks').replace('{n}', fmt(MONTHLY)));
    fact(opts.icon('supporters'), t('sparks_plan_packs'));
    fact(bitIcon('sparks-plan-bit'), t('sparks_plan_bit')); // in its colours, as the Spark beside it
    fact(opts.icon('check'), t('sparks_plan_keep'));
    box.append(lead, facts);
    if (mine) return box;
    const go = document.createElement('a');
    go.className = 'cgal-btn sparks-plan-btn' + (opts.primary ? ' primary' : '');
    go.href = opts.href;
    go.dataset.supportSource = opts.source;   // the support sheet opens first (support-sheet.js)
    go.target = '_blank';
    go.rel = 'noopener noreferrer';
    go.textContent = t('gallery_supporters_join');
    box.appendChild(go);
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
    if (opts.value) card.appendChild(el('p', 'sparks-use-value', opts.value));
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

  // What one widget costs with each model, in one sentence.
  function costLine() {
    let line = t('sparks_use_bit_v');
    models().forEach((m) => { line = line.replace('{' + m + '}', fmt(C().widgetCost(m))); });
    return line;
  }

  function uses(ctx, items) {
    const box = el('section', 'sparks-block');
    box.appendChild(el('div', 'sparks-block-head')).appendChild(el('h4', 'sparks-block-title', t('sparks_shop_uses')));
    const grid = el('div', 'sparks-uses');
    grid.appendChild(useCard({
      art: bitIcon('sparks-bit'),
      title: t('sparks_use_bit_t'),
      text: t('sparks_use_bit_d'),
      value: C() ? costLine() : '',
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
    root.replaceChildren(hero(state, items.length > 0), packs(state, owner), plan({ supporter: owner.supporter, href: ctx.supportHref('sparks-shop'), source: 'sparks-shop', icon: ctx.icon, primary: true }), uses(ctx, items));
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

  window.SparksStore = { render, plan, soldForSparks, openBit, MAKER_URL, MONTHLY, MEMBER_USD };
})();

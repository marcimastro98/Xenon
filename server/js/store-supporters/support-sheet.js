'use strict';
// The sheet every "become a supporter" key opens first: what a supporter gets, the
// two ways to pay (yearly first, it costs less), and what happens after paying.
// Its main key then goes on to Buy Me a Coffee through the hub's counter, with the
// caller's label (supportUrl in shared/src/constants.js), so each ask still counts.
//
// A caller is either a link that carries data-support-source (and data-support-plan
// to preselect one) and keeps its own href, or code that calls
// SupportSheet.open(source, { plan }). On a page without this file the link simply
// goes to the hub as before. Prices come from SUPPORT_PRICES, nowhere else.
// Everything shown is built with textContent.
(() => {
  const BMC = 'https://www.buymeacoffee.com/marcimastro98';

  // Pure: the plan to preselect. The yearly one unless the caller asked for monthly.
  function planOf(plan) { return plan === 'monthly' ? 'monthly' : 'yearly'; }

  // Pure: where a plan's key goes. Monthly is the hub's plain link (BMC opens the
  // membership on monthly by itself); 'once' is the one-time tip.
  function linkFor(source, plan, consts) {
    const p = plan === 'once' ? 'once' : planOf(plan);
    if (consts && typeof consts.supportUrl === 'function') return consts.supportUrl(source, p);
    return p === 'once' ? BMC : BMC + '/membership';
  }

  // Pure: every price the sheet writes, from the one constant, with a year paid at once spread
  // over twelve months.
  function priceTexts(prices, code) {
    const { format } = (typeof window === 'undefined' ? globalThis : window).Xenon;
    const fmt = (n) => format.formatMoney(n, prices.currency, code);
    return { year: fmt(prices.yearly), month: fmt(prices.monthly), yearMonth: fmt(Math.round((prices.yearly / 12) * 100) / 100) };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { planOf, linkFor, priceTexts };
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const t = (k, fb) => { const v = (typeof window.t === 'function') ? window.t(k) : k; return (v === k && fb != null) ? fb : v; };
  const fill = (text, values) => String(text).replace(/\{(\w+)\}/g, (m, k) => (k in values ? values[k] : m));
  const consts = () => window.Xenon?.constants;
  const langCode = () => (typeof lang === 'string' && lang ? lang : 'en');
  const SVG = 'http://www.w3.org/2000/svg';

  let current = null;   // { overlay, sheet, letGo, source, from, hasCode }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function mark(d, cls) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', cls);
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
    return svg;
  }
  const CROSS = 'M6 6l12 12M18 6L6 18';

  // What joining brings: the pass with the person's own Bit, then each thing beside its picture
  // (supporter-pass.js), the one they came from first.
  function offer(source) {
    const box = el('div', 'support-sheet-offer');
    const P = window.SupporterPass;
    box.append(P.pass('offer'), el('p', 'support-sheet-lead', t('support_sheet_lead')), P.gets(source), P.also());
    return box;
  }

  function planCard(id, name, price, notes, checked) {
    const card = el('label', 'support-sheet-plan');
    const input = el('input');
    input.type = 'radio';
    input.name = 'support-sheet-plan';
    input.value = id;
    input.checked = checked;
    const words = el('span', 'support-sheet-plan-words');
    words.append(el('span', 'support-sheet-plan-name', name), el('span', 'support-sheet-plan-price', price),
      ...notes.map((note) => el('span', 'support-sheet-plan-note', note)));
    card.append(input, words);
    card.dataset.plan = id;
    return { card, input };
  }

  // "I have a code": the field under this sheet when the window that opened it has
  // one (the unlock dialog), otherwise the supporter code in Settings, with the
  // Store set aside so Settings is not hidden behind it.
  function unlockField(from) {
    const field = from?.closest?.('.preset-modal-overlay')?.querySelector('.preset-unlock-field');
    return field?.offsetParent ? field : null;
  }
  function haveCode(from) {
    const field = unlockField(from);
    close();
    if (field) { field.focus(); return; }
    if (document.querySelector('.cgal-overlay') && window.CommunityGallery) window.CommunityGallery.close();
    if (window.TrialPass) window.TrialPass.openCodeField();
    else if (typeof window.openSettings === 'function') window.openSettings('sdk');
  }

  function build(source, plan, from) {
    const p = priceTexts(consts().SUPPORT_PRICES, langCode());
    const overlay = el('div', 'support-sheet-overlay');
    const sheet = el('section', 'support-sheet');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', 'support-sheet-title');
    sheet.tabIndex = -1;

    const head = el('div', 'support-sheet-head');
    const title = el('h2', 'support-sheet-title', t('support_sheet_title'));
    title.id = 'support-sheet-title';
    const shut = el('button', 'support-sheet-close');
    shut.type = 'button';
    shut.setAttribute('aria-label', t('close', 'Close'));
    shut.appendChild(mark(CROSS, 'support-sheet-x'));
    shut.addEventListener('click', close);
    head.append(title, shut);

    const plans = el('fieldset', 'support-sheet-plans');
    plans.setAttribute('aria-label', t('support_sheet_plans'));
    const perYear = fill(t('support_sheet_per_year'), { price: p.year });
    const perMonth = fill(t('support_sheet_per_month'), { price: p.month });
    const yearly = planCard('yearly', t('support_sheet_yearly'), perYear,
      [fill(t('support_sheet_yearly_note'), { price: p.yearMonth }), t('support_sheet_yearly_theme')], plan === 'yearly');
    const monthly = planCard('monthly', t('support_sheet_monthly'), perMonth, [t('support_sheet_monthly_note')], plan === 'monthly');
    plans.append(yearly.card, monthly.card);

    const hint = el('p', 'support-sheet-hint', t('support_sheet_annual_hint'));
    hint.setAttribute('aria-live', 'polite');
    const { key } = window.SupporterPass;
    const go = key(el('a', 'support-sheet-go', t('support_sheet_go')), ' ');
    go.target = '_blank';
    go.rel = 'noopener noreferrer';
    const pick = (id) => {
      go.href = linkFor(source, id, consts());
      go.lastChild.textContent = id === 'yearly' ? perYear : perMonth;
      hint.hidden = id !== 'yearly';
      yearly.card.classList.toggle('is-picked', id === 'yearly');
      monthly.card.classList.toggle('is-picked', id === 'monthly');
    };
    plans.addEventListener('change', (e) => { if (e.target?.value) pick(e.target.value); });
    pick(plan);

    const alts = el('div', 'support-sheet-alts');
    const code = key(el('button', 'support-sheet-alt', t('gallery_have_code', 'I have a code')));
    code.type = 'button';
    code.addEventListener('click', () => haveCode(from));
    const trial = key(el('button', 'support-sheet-alt', t('trial_try_btn', 'Try 7 days free')), t('trial_try_terms', 'No card, it ends by itself'));
    trial.type = 'button';
    trial.hidden = true;
    trial.addEventListener('click', () => { close(); window.TrialPass.openTry(); });
    alts.append(code, trial);
    // The free week does not open Developer cleanup (the hub refuses it): who came for that is not sent there.
    if (!/^devclean/.test(source) && typeof window.TrialPass?.available === 'function') {
      window.TrialPass.available().then((yes) => { if (yes && trial.isConnected) trial.hidden = false; }, () => {});
    }
    const once = el('a', 'support-sheet-once', t('support_sheet_once'));
    once.href = linkFor(source, 'once', consts());
    once.target = '_blank';
    once.rel = 'noopener noreferrer';

    const foot = el('div', 'support-sheet-foot');
    foot.append(go);
    const pay = el('div', 'support-sheet-pay');
    // What the next page asks for and where the code arrives, right under the key that goes there.
    pay.append(plans, foot, hint, el('p', 'support-sheet-note', t('support_sheet_code_note')), alts, once);
    sheet.append(head, offer(source), pay);
    overlay.appendChild(sheet);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    return { overlay, sheet, go };
  }

  // Opens the sheet. `opts.plan` preselects 'monthly' or 'yearly' (the default);
  // `opts.from` is the element that asked, for "I have a code".
  function open(source, opts) {
    const o = opts || {};
    const label = String(source || 'other');
    const c = consts();
    // Without the shared constants there are no prices to show: straight to the hub.
    if (!c?.SUPPORT_PRICES || typeof c.supportUrl !== 'function') {
      try { window.open(linkFor(label, o.plan, c), '_blank', 'noopener,noreferrer'); } catch { /* popup blocked */ }
      return false;
    }
    if (current) close();
    const from = o.from || document.activeElement;
    const built = build(label, planOf(o.plan), from);
    document.body.appendChild(built.overlay);
    const letGo = window.DialogFocus ? window.DialogFocus.hold(built.sheet, { start: built.go, onEsc: close }) : null;
    built.sheet.scrollTop = 0;   // on a phone the key in focus is below the fold: the pass comes first
    current = { overlay: built.overlay, sheet: built.sheet, letGo, source: label, from, hasCode: false };
    const opened = current;
    keepsCode().then((yes) => { opened.hasCode = yes; });   // a renewal gets no new code to paste
    // Anonymous counts (usage-marks): opened here, and went on below. The hub's /go/support
    // counts only the second, so without these the sheet's drop-offs were invisible.
    window.XenonUsageMarks?.mark('support.sheet');
    return true;
  }

  // Does this PC keep a supporter code? false too when nobody answers: the field for one is
  // offered then, and it can be closed.
  async function keepsCode() {
    try { return (await (await fetch('/api/community/supporter', { cache: 'no-store' })).json()).saved === true; }
    catch { return false; }
  }

  // The payment page is opening: the sheet stays, with the field for the code.
  function afterLeaving(href) {
    if (!current) return;
    if (current.hasCode || !window.SupportPaid) { close(); return; }
    window.SupportPaid.open({ sheet: current.sheet, close, field: unlockField(current.from), href });
  }

  function close() {
    if (!current) return;
    const { overlay, letGo } = current;
    current = null;
    if (letGo) letGo();
    overlay.remove();
  }

  // Every link that names its source opens the sheet instead of the page. On the
  // window, in the capture phase: the native shell takes outside links on the
  // document in that same phase and would leave for the page first (and the
  // sheet's own links would never hear their click: they move it on from here).
  window.addEventListener('click', (e) => {
    const leaving = e.target?.closest?.('a.support-sheet-go, a.support-sheet-once');
    if (leaving) {
      // The field already there means the page is being opened again: counted once.
      if (current?.sheet.querySelector('#support-sheet-code')) return;
      window.XenonUsageMarks?.mark('support.go');
      setTimeout(() => afterLeaving(leaving.href), 0);
      return;
    }
    const link = e.target?.closest?.('[data-support-source]');
    if (!link || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    open(link.dataset.supportSource, { plan: link.dataset.supportPlan, from: link });
  }, true);

  // Every price as the sheet writes it, for a card that names them; null without the constants.
  function prices() {
    const c = consts();
    return c?.SUPPORT_PRICES ? priceTexts(c.SUPPORT_PRICES, langCode()) : null;
  }

  // Settings > Support: the prices from the same constant (data-support-price), the pass and what it
  // opens. A PC that keeps a code is thanked, not told again that Xenon is free.
  async function paintSettings() {
    const p = prices();
    if (p) document.querySelectorAll('[data-support-price]').forEach((b) => { b.textContent = b.dataset.supportPrice === 'yearly' ? p.year : p.month; });
    const host = document.getElementById('settings-support-offer');
    const P = window.SupporterPass;
    if (!host || !P) return;
    host.replaceChildren(P.pass('offer'), P.gets('settings'));
    const title = host.closest('.settings-section').querySelector('.settings-section-title');
    title.dataset.i18n = await keepsCode() ? 'trial_welcome_title' : 'support_ask_title';
    title.textContent = t(title.dataset.i18n);
  }

  window.SupportSheet = Object.freeze({ open, close, prices, paintSettings, isOpen: () => !!current });
})();

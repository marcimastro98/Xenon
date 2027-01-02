'use strict';
// The window every "become a supporter" key opens first (pass-window.js): what the pass
// opens, the two ways to pay (yearly first, it costs less), and what happens after paying.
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

  // Pure: every price the sheet writes, from the one constant.
  function priceTexts(prices, code) {
    const { format } = (typeof window === 'undefined' ? globalThis : window).Xenon;
    const fmt = (n) => format.formatMoney(n, prices.currency, code);
    return { year: fmt(prices.yearly), month: fmt(prices.monthly) };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { planOf, linkFor, priceTexts };
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const t = (k, fb) => { const v = (typeof window.t === 'function') ? window.t(k) : k; return (v === k && fb != null) ? fb : v; };
  const fill = (text, values) => String(text).replace(/\{(\w+)\}/g, (m, k) => (k in values ? values[k] : m));
  const consts = () => window.Xenon?.constants;
  const langCode = () => (typeof lang === 'string' && lang ? lang : 'en');

  let current = null;   // { win, from, hasCode }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  // One half of the switch between the two plans: its name, and the one thing to know about it.
  function planHalf(id, name, note, checked) {
    const half = el('label', 'support-sheet-plan');
    const input = el('input');
    input.type = 'radio';
    input.name = 'support-sheet-plan';
    input.value = id;
    input.checked = checked;
    half.dataset.plan = id;
    half.append(input, el('b', '', name), el('small', '', note));
    return half;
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

  // The switch between the plans, and the ticket that goes on to pay for the one picked.
  function paying(source, plan) {
    const p = priceTexts(consts().SUPPORT_PRICES, langCode());
    const plans = el('fieldset', 'support-sheet-plans');
    plans.setAttribute('aria-label', t('support_sheet_plans'));
    plans.append(
      planHalf('yearly', t('support_sheet_yearly'), t('pass_year_gift'), plan === 'yearly'),
      planHalf('monthly', t('support_sheet_monthly'), t('support_sheet_monthly_note'), plan === 'monthly'),
    );
    const hint = el('p', 'support-sheet-note', t('support_sheet_annual_hint'));
    const go = window.SupporterPass.ticket(outside(el('a', 'support-sheet-go', t('pass_pay'))));
    const pick = (id) => {
      const yearly = id === 'yearly';
      go.href = linkFor(source, id, consts());
      go.querySelector('small').textContent = fill(t(yearly ? 'support_sheet_per_year' : 'support_sheet_per_month'), { price: yearly ? p.year : p.month });
      hint.classList.toggle('is-away', !yearly); // the page opens on monthly by itself; its room stays, so nothing moves
    };
    plans.addEventListener('change', (e) => { if (e.target?.value) pick(e.target.value); });
    pick(plan);
    return { plans, hint, go };
  }

  const outside = (a) => Object.assign(a, { target: '_blank', rel: 'noopener noreferrer' });

  // The quiet ways on: a code they have, the free week when this PC never had it.
  function otherWays(source, from) {
    const { quiet } = window.PassWindow;
    const trial = quiet(t('trial_try_btn', 'Try 7 days free'), () => { close(); window.TrialPass.openTry(source); });
    trial.hidden = true;
    // The free week does not open Developer cleanup (the hub refuses it): who came for that is not sent there.
    if (!/^devclean/.test(source) && typeof window.TrialPass?.available === 'function') {
      window.TrialPass.available().then((yes) => { if (yes && trial.isConnected) trial.hidden = false; }, () => {});
    }
    return [quiet(t('gallery_have_code', 'I have a code'), () => haveCode(from)), trial];
  }

  // Opens the sheet. `opts.plan` preselects 'monthly' or 'yearly' (the default);
  // `opts.from` is the element that asked, for "I have a code"; `opts.entry` the Store's
  // pack they were looking at, shown first.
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
    const win = window.PassWindow.open({ cls: 'join-sheet', source: label, show: { entry: o.entry }, onClose: () => { current = null; } });
    const { plans, hint, go } = paying(label, planOf(o.plan));
    win.view({ title: t('support_sheet_title'), words: [window.SupporterPass.facts('offer')], ticket: go, pick: [plans, hint], more: otherWays(label, from) });
    go.focus({ focusVisible: false, preventScroll: true }); // on a low phone the packs stay in view
    current = { win, from, hasCode: false };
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
    window.SupportPaid.open({ win: current.win, field: unlockField(current.from), href });
  }

  const close = () => current?.win.close();

  // Every link that names its source opens the sheet instead of the page. On the
  // window, in the capture phase: the native shell takes outside links on the
  // document in that same phase and would leave for the page first (and the
  // sheet's own links would never hear their click: they move it on from here).
  window.addEventListener('click', (e) => {
    const leaving = e.target?.closest?.('a.support-sheet-go');
    if (leaving) {
      // The field already there means the page is being opened again: counted once.
      if (current?.win.sheet.querySelector('#support-sheet-code')) return;
      window.XenonUsageMarks?.mark('support.go');
      setTimeout(() => afterLeaving(leaving.href), 0);
      return;
    }
    const link = e.target?.closest?.('[data-support-source]');
    if (!link || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    open(link.dataset.supportSource, { plan: link.dataset.supportPlan, entry: link.dataset.supportEntry, from: link });
  }, true);

  // Settings > Support: a picture of what the pass opens, what it brings, the ticket, and a gift made once. A PC that keeps a code is thanked, not told again that Xenon is free.
  async function paintSettings() {
    const c = consts();
    const host = document.getElementById('settings-support-offer');
    const P = window.SupporterPass;
    if (!host || !P) return;
    const go = outside(el('a', '', t('support_sheet_title')));
    go.href = linkFor('settings', 'yearly', c);
    go.dataset.supportSource = 'settings';
    const words = el('div', 'support-offer-words');
    const once = outside(el('a', 'settings-btn', t('support_plan_once_cta')));
    once.href = linkFor('settings', 'once', c);
    words.append(P.facts('offer'), P.ticket(go, { terms: P.price(), small: true }), P.key(once, t('support_plan_once_price')));
    host.replaceChildren(window.PassShow.card('settings'), words);
    const title = host.closest('.settings-section').querySelector('.settings-section-title');
    title.dataset.i18n = await keepsCode() ? 'trial_welcome_title' : 'support_ask_title';
    title.textContent = t(title.dataset.i18n);
  }

  window.SupportSheet = Object.freeze({ open, close, paintSettings, isOpen: () => !!current });
})();

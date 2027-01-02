'use strict';
// What the trial sheet (trial-sheet.js) shows before the trial: one key that starts the 7
// days at once, and the form that asks for an email, which comes only when the hub says
// that today the tap has no room left here. Both are given the sheet's own hands:
//   { t, el, key, call, lang, step(view, title, nodes, focus), first(view), startWith(code), paste(), sent(out), web() }
(() => {
  // Pure: what a refused tap leads to. 'used' is the way on for a computer that had its week; 'mail' is the email's form with the reason said in it;
  // anything else is the words to show under the key. Too many taps from this network lead there
  // too: whoever shares it is not to blame. A hub older than the tap answers with an
  // error this list does not know, and the email still works there.
  const TAP_ERRORS = {
    trial_used: 'used', closed: 'trial_sheet_err_closed', network: 'preset_redeem_offline',
  };
  const tapRefusal = (error) => TAP_ERRORS[error] || 'mail';

  const REQUEST_ERRORS = {
    bad_email: 'trial_sheet_err_email', rate_limited: 'devclean_unlock_rate',
    closed: 'trial_sheet_err_closed', app_cap: 'trial_sheet_err_busy',
  };
  const requestErrorKey = (error) => REQUEST_ERRORS[error] || 'preset_redeem_offline';

  if (typeof module !== 'undefined' && module.exports) module.exports = { tapRefusal, requestErrorKey };
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  function errorLine(ui) {
    const error = ui.el('p', 'trial-sheet-error');
    error.setAttribute('aria-live', 'polite');
    return error;
  }

  // The facts of the week say what it holds and how it ends before it starts: nobody finds out on day 7.
  function tap(ui) {
    const error = errorLine(ui);
    const go = window.SupporterPass.ticket(ui.key('', ui.t('trial_sheet_tap_start'), async () => {
      go.disabled = true; error.textContent = '';
      window.XenonUsageMarks?.mark('trial.tap');
      const out = await ui.call('/api/community/trial/tap', {});
      if (out?.ok === true) { await ui.startWith(out.code, { error, go }); return; }
      go.disabled = false;
      const key = tapRefusal(out ? out.error : 'network');
      if (key === 'used') used(ui);
      else if (key === 'mail') mail(ui, ui.t('trial_sheet_tap_mail'));
      else error.textContent = ui.t(key);
    }), { kind: 'week', terms: ui.t('trial_sheet_tap_terms') });
    window.XenonUsageMarks?.mark('trial.sheet');
    ui.first({
      title: ui.t('trial_sheet_title'),
      words: [window.SupporterPass.facts('week'), error],
      ticket: go, more: [ui.paste(ui.t('gallery_have_code'))],
    }, go);
  }

  // The week is gone and this PC had forgotten it (Xenon installed again): say so, and offer the pass.
  function used(ui) {
    const P = window.SupporterPass;
    const join = ui.key('', ui.t('trial_support'), () => { window.TrialSheet.close(); window.TrialPass.openSupport('trial-used'); });
    ui.first({
      title: ui.t('trial_err_used'),
      words: [P.facts('offer')],
      ticket: P.ticket(join, { terms: P.price() }), more: [ui.paste(ui.t('gallery_have_code'))],
    }, join);
  }

  // `note`: why the email is asked for.
  function mail(ui, note = '') {
    const { t, el } = ui;
    const form = el('form', 'trial-sheet-form');
    form.noValidate = true;
    const label = el('label', 'trial-sheet-label', t('trial_sheet_email'));
    const email = el('input', 'trial-sheet-input spass-field');
    email.type = 'email'; email.autocomplete = 'email'; email.inputMode = 'email'; email.required = true;
    email.id = 'trial-sheet-email'; label.htmlFor = email.id;
    const news = el('label', 'trial-sheet-check');
    const box = el('input');
    box.type = 'checkbox';
    news.append(box, el('span', null, t('trial_sheet_news')));
    const error = errorLine(ui);
    const web = ui.key('support-sheet-alt spass-key', t('trial_sheet_web'), ui.web);
    web.hidden = true;
    const send = window.SupporterPass.key(el('button', 'support-sheet-go', t('trial_sheet_send')), t('trial_try_terms'));
    send.type = 'submit';
    form.append(label, email, news, error, send);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      send.disabled = true; error.textContent = ''; web.hidden = true;
      const out = await ui.call('/api/community/trial/request', { email: email.value, news: box.checked, lang: ui.lang() });
      send.disabled = false;
      if (out && out.ok === true && out.pending) { ui.sent(out); return; }
      if (out?.error === 'trial_used') { used(ui); return; }
      error.textContent = t(requestErrorKey(out?.error));
      web.hidden = !(out && out.error === 'app_cap');
      email.focus();
    });
    const lead = el('p', 'support-sheet-lead', (note ? note + ' ' : '') + t('trial_sheet_lead'));
    ui.step('form', t('trial_sheet_title'), [lead, window.SupporterPass.facts('week'), form, web, ui.paste()], email);
  }

  window.TrialFirstViews = Object.freeze({ tap, mail });
})();

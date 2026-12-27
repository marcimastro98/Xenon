'use strict';
// What the support sheet (support-sheet.js) becomes once its key has opened the payment
// page: where the code arrives, spam included, and the field to paste it in. It used to
// close there, so whoever came back after paying found nothing that asked for the code.
// Everything shown is built with textContent.
(() => {
  const DISCORD = 'https://discord.gg/MBVrw9kZyg';
  const MAIL = 'support@xenon-app.com';

  // Pure: a Sparks code (XC) has its own store, anything else is a supporter code.
  const isSparks = (code) => String(code).toUpperCase().replace(/[^A-Z0-9]/g, '').startsWith('XC');
  const savePath = (code) => (isSparks(code) ? '/api/community/sparks/save' : '/api/community/supporter/save');

  // Pure: the words for a code that was not saved.
  const ERRORS = { bad_code: 'settings_supporter_bad', refused: 'preset_redeem_saved_stale', remote_denied: 'settings_supporter_save_pc_only' };
  const errorKey = (error) => ERRORS[error] || 'settings_supporter_failed';

  if (typeof module !== 'undefined' && module.exports) module.exports = { isSparks, savePath, errorKey };
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const t = (k) => (typeof window.t === 'function' ? window.t(k) : k);
  const origin = () => (typeof SERVER === 'string' ? SERVER : '');

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function go(label, onClick) {
    const b = window.SupporterPass.key(el('button', 'support-sheet-go', label));
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  async function save(code) {
    try {
      const res = await fetch(origin() + savePath(code), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }),
      });
      return await res.json();
    } catch (e) { console.warn('support sheet: code not saved', e); return null; }
  }

  // The head (title and close key) and the pass stay where they are, the rest of the sheet is replaced.
  function show(sheet, title, nodes, focus) {
    sheet.querySelector('.support-sheet-title').textContent = title;
    sheet.classList.add('trial-sheet', 'is-step');   // the field and the keys look as in the trial sheet
    const body = el('div', 'support-sheet-pay');
    body.append(...nodes);
    sheet.querySelector('.support-sheet-pay').replaceWith(body);
    sheet.scrollTop = 0;
    focus.focus();
  }

  // `field`: the unlock dialog's own, under the sheet. It gets the code, so the
  // drop the person was after opens from there.
  function saved(ctx, code) {
    const sparks = isSparks(code);
    const store = !sparks && !ctx.field && window.CommunityGallery;
    if (ctx.field) {
      ctx.field.value = code;
      ctx.field.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const next = store
      ? go(t('support_sheet_saved_see'), () => { ctx.close(); store.openSupporters(); })
      : go(t('trial_sheet_done'), ctx.close);
    show(ctx.sheet, t('settings_supporter_stored'),
      [el('p', 'support-sheet-lead', t(sparks ? 'settings_sparks_code_saved' : 'support_sheet_saved')), next], next);
    if (window.TrialPass) window.TrialPass.refresh();
  }

  function link(href, text) {
    const a = el('a', '', text);
    a.href = href;
    if (href.startsWith('https:')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    return a;
  }
  // "Didn't get it? Reach us on Discord or at <mail>": the name of Discord in the sentence is its link.
  function help() {
    const line = el('p', 'support-sheet-note');
    const [before, after] = t('gallery_sup_register').split('Discord');
    line.append(before, link(DISCORD, 'Discord'), `${after || ''} `, link(`mailto:${MAIL}`, MAIL));
    return line;
  }

  function codeForm(ctx) {
    const form = el('form', 'trial-sheet-form');
    form.noValidate = true;
    const label = el('label', 'trial-sheet-label', t('trial_sheet_code'));
    const input = el('input', 'trial-sheet-input spass-field');
    input.type = 'text'; input.autocomplete = 'off'; input.spellcheck = false; input.setAttribute('autocapitalize', 'characters');
    input.placeholder = 'XS-XXXX-XXXX-XXXX';
    input.id = 'support-sheet-code'; label.htmlFor = input.id;
    const error = el('p', 'trial-sheet-error');
    error.setAttribute('aria-live', 'polite');
    const send = window.SupporterPass.key(el('button', 'support-sheet-go', t('settings_supporter_save')));
    send.type = 'submit';
    form.append(label, input, error, send);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = input.value.trim();
      if (!code) { input.focus(); return; }
      send.disabled = true; error.textContent = '';
      const out = await save(code);
      send.disabled = false;
      if (!form.isConnected) return;   // closed while the code was being saved
      if (out && out.ok === true) { saved(ctx, code); return; }
      error.textContent = t(errorKey(out?.error));
      input.focus();
    });
    return { form, input };
  }

  // `ctx`: { sheet, close, field, href }, `href` being the page just opened.
  function open(ctx) {
    const again = el('a', 'support-sheet-once', t('support_sheet_go'));
    again.href = ctx.href;
    again.target = '_blank';
    again.rel = 'noopener noreferrer';
    const lead = el('p', 'support-sheet-lead', t('support_sheet_paid_lead'));
    // A paired phone cannot save a code (the server refuses it): it says where to.
    if (window.__xenonRemote) {
      const done = go(t('trial_sheet_done'), ctx.close);
      show(ctx.sheet, t('trial_sheet_wait_title'), [lead, el('p', 'support-sheet-note', t('settings_supporter_save_pc_only')), done, again], done);
      return;
    }
    const { form, input } = codeForm(ctx);
    show(ctx.sheet, t('trial_sheet_wait_title'), [lead, form, help(), again], input);
  }

  window.SupportPaid = Object.freeze({ open });
})();

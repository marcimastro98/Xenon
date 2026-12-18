'use strict';
// A quick question to Bit from its pocket (pocket.js), answered in the pocket: one turn of POST /api/ai as the
// chat sends it (js/ai/send-message.js), with no dashboard to act on (surface 'screen') and this open pocket's
// earlier questions as its context. When nothing can answer (no Sparks and no key, _aiHasKey) or the Sparks run
// out on the way, it says so here with the way to get them, instead of opening the chat on a card saying the same.
(() => {
  const TURNS = 8; // the questions and answers a follow-up carries
  // The server's words for no Sparks to pay with: none left, or no code saved to hold them (providers-and-errors.js).
  const NO_SPARKS = new Set(['xenon_no_credits', 'xenon_no_code']);

  const ready = () => typeof _aiHasKey !== 'function' || _aiHasKey();
  const providerCfg = () => (typeof _aiProviderCfg === 'function' ? _aiProviderCfg() : {});
  const errorText = (e) => (typeof _aiFormatApiError === 'function' ? _aiFormatApiError(e) : t('mybit_pocket_failed'));

  // The person's own words stay above whatever Bit says, so the answer reads as an answer.
  function frame(box, q, ...nodes) {
    box.replaceChildren(...(q ? [makeEl('p', 'bitp-reply-q', q)] : []), ...nodes);
  }
  function line(box, q, text, state = '') {
    frame(box, q, makeEl('p', 'bitp-reply-text' + (state ? ' is-' + state : ''), text));
  }

  // Bit's answer as the chat draws it: markdown for the body, and the "[[Yes]]" lines it ends with as
  // buttons that send that answer (js/ai/ai-reply-choices.js). The markdown is the chat's own escaped output.
  function answer(box, q, text, pick) {
    const { text: body, choices, notes } = window.AiReplyChoices?.split(text) ?? { text, choices: [] };
    const md = makeEl('div', 'bitp-reply-text is-md');
    if (typeof _aiRenderMarkdown === 'function') md.innerHTML = _aiRenderMarkdown(body);
    else md.textContent = body;
    const row = makeEl('div', 'bitp-choices');
    choices.forEach((c, i) => {
      const b = makeEl('button', 'bitp-btn', c);
      if (notes?.[i]) b.append(makeEl('small', '', notes[i])); // what the answer means, under its name
      b.type = 'button';
      b.addEventListener('click', () => pick(c));
      row.append(b);
    });
    frame(box, q, md, ...(choices.length ? [row] : []));
  }

  // What Bit needs to answer, and the way to the shop; the price is the Store's first pack (xenon-credits.js).
  function noSparks(box, q, act) {
    const C = window.XenonCredits;
    const pack = C?.PACKS?.[0];
    const p = makeEl('p', 'bitp-reply-text');
    p.append(makeEl('strong', '', t('bit_nokey_title')));
    if (pack) p.append(makeEl('span', '', ' ' + t('bit_nokey_line').replace('{credits}', C.format(pack.credits)).replace('{usd}', String(pack.usd))));
    const buy = makeEl('button', 'bitp-btn is-main', t('bit_nokey_cta'));
    buy.type = 'button';
    buy.addEventListener('click', () => act({ open: 'sparks' }));
    frame(box, q, p, buy);
  }

  async function turn(history) {
    const key = (typeof hubSettings === 'object' && hubSettings && hubSettings.geminiApiKey) || ''; // blank: the server swaps its own in
    const res = await fetch(SERVER + '/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, messages: history.slice(-TURNS), voice: false, lang: typeof lang === 'string' ? lang : 'en', surface: 'screen', ...providerCfg() }),
    });
    const data = await res.json().catch(() => ({}));
    if (window.XenonCredits && Number.isFinite(data.credits)) window.XenonCredits.set(data.credits);
    if (res.ok) return data;
    const err = new Error(data.error || `${t('ai_http_error')} ${res.status}`);
    if (data.detail) err.detail = String(data.detail);
    throw err;
  }

  /** The answer's place in the card, and `ask(question, field)`; `act` opens a screen as the pocket's keys do. */
  function make(act) {
    const box = makeEl('div', 'bitp-reply');
    box.hidden = true;
    box.setAttribute('aria-live', 'polite');
    const history = [];
    let busy = false;

    async function ask(q, field) {
      if (busy) return;
      box.hidden = false;
      if (!ready()) { noSparks(box, q, act); return; }
      busy = true;
      field.value = '';
      line(box, q, t('ai_state_thinking'), 'wait');
      history.push({ role: 'user', parts: [{ text: q }] });
      try {
        const data = await turn(history);
        if (Array.isArray(data.clientActions) && data.clientActions.length && typeof _aiRunMadeActions === 'function') _aiRunMadeActions(data.clientActions);
        const text = String(data.text || '').trim() || t('ai_no_reply');
        history.push({ role: 'model', parts: [{ text }] });
        answer(box, q, text, (c) => ask(c, field));
      } catch (e) {
        history.pop();
        if (NO_SPARKS.has(e?.message)) {
          if (e.message === 'xenon_no_code') window.XenonCredits?.refresh?.(true); // the chips learn it too (bubbles.js)
          field.value = q;
          noSparks(box, q, act);
          return;
        }
        line(box, q, errorText(e), 'error');
        if (!field.value) field.value = q; // asked again with Enter
      } finally {
        busy = false;
      }
    }
    return { box, ask };
  }

  window.BitPocketAsk = Object.freeze({ make });
})();

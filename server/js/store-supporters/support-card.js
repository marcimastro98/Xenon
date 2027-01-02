'use strict';

// ── The one-time supporter ask ─────────────────────────────────────────────
//
// Xenon has had a donate button since the beginning, in the app, on the site, on
// GitHub and on Discord. It has never ASKED, so only people who went looking
// ever found it. This asks, once, and then never again.
//
// The rules it lives by are the whole design, and each one is a decision:
//
//   * ONCE in the life of an install. Not once a month, not once a version. The
//     flag lives in hub settings — on disk — and not in localStorage, because a
//     browser set to clear its site data would otherwise put this back every few
//     weeks, which is the difference between an ask and a nag.
//   * Only after 30 days AND 10 separate days of use. Someone who has opened
//     Xenon on ten different days over a month has decided it is useful; anyone
//     earlier is still deciding, and asking them is asking a stranger for money.
//     Unless they say so themselves: whoever answers Bit's day-3 question with
//     "Yes, I use it" gets this ask there, in the same card
//     (js/usage-marks/usage-marks.js), and then never here.
//   * Never to somebody who already supports the project. If a supporter pass is
//     saved on this machine, this never appears at all.
//   * Never over a voice session, the lock screen, a game or an Ambient scene.
//     It is one of Bit's messages (js/ai/bit-messages.js): a card in the corner that
//     covers nothing, one a day, and only when Xenon is not being USED for
//     something. busyRightNow() stays exported for the December appeal.
//
// The wording leads with the monthly option on purpose. The existing framing is
// "buy me a coffee", which is a one-off by its nature; recurring support is what
// makes a project sustainable, and nobody was being offered it.
//
// It also carries a third button, "I already support Xenon", which is not
// politeness: the supporter check below can only see a pass that was REDEEMED in
// the app, so a supporter who never claimed their perks would otherwise be asked
// for money they already give. That button silences the ask for good and sends
// them to the place where they can finally claim what they paid for.
(function () {
  const BMC = 'https://www.buymeacoffee.com/marcimastro98';
  // Buy Me a Coffee's own membership tab. The monthly option is the ask; the
  // one-off is offered underneath it, not instead of it. Counted through the hub
  // when the shared constants loaded, straight to the page otherwise, so the
  // button never goes dead.
  function supportLink(plan) {
    const c = window.Xenon && window.Xenon.constants;
    if (c && typeof c.supportUrl === 'function') return c.supportUrl('app-ask', plan);
    return plan === 'once' ? BMC : BMC + '/membership';
  }

  const DAYS_SINCE_FIRST_RUN = 30;
  const DISTINCT_DAYS_USED = 10;

  const CARDS = () => (window.XenonStartupCards || null);
  const t = (k, fb) => (typeof window.t === 'function' ? window.t(k) : (fb != null ? fb : k));

  const CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  function open(url) { try { window.open(url, '_blank', 'noopener'); } catch { /* ignore */ } }

  // Days between two YYYY-MM-DD days, counted on the dates themselves so a clock
  // change or a daylight-saving hour cannot move the answer.
  function daysSince(day) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
    if (!m) return -1;
    const then = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.floor((today - then) / 86400000);
  }

  // The moments Xenon is being used for something. Same body-class convention
  // the toast system's do-not-disturb already reads, plus the two states where a
  // card would be actively wrong.
  function busyRightNow() {
    try {
      const c = document.body.classList;
      return c.contains('lock-screen-active')
        || c.contains('ai-voice-mode') || c.contains('ai-listening')
        || c.contains('game-mode') || c.contains('ambient-scene-open')
        || c.contains('ambient-canvas-open');
    } catch { return true; }   // cannot tell → do not interrupt
  }

  // Does this machine already hold a supporter pass? A boolean, never the code.
  // Any failure answers "yes": not asking someone who might already give is the
  // recoverable error, asking someone who does is not.
  async function alreadySupporter() {
    try {
      const r = await fetch('/api/community/supporter', { cache: 'no-store' });
      const d = await r.json();
      return !(d && d.ok && d.saved === false);
    } catch { return true; }
  }

  // Whether this install may still be asked: the stored answer is known, it was
  // never asked, and no supporter code is kept here. When it cannot tell, no.
  async function mayAsk() {
    const c = CARDS();
    if (!c?.usageHistory?.() || c.supportAskDismissed()) return false;
    return !(await alreadySupporter());
  }

  // The ways on, one under the other, each with its price or its terms in small: [label, terms, run].
  // The first is the ticket, `kind` its pass. Bit's day-3 card (js/usage-marks/usage-marks.js) draws the same.
  function waysOn(ways, kind = 'offer') {
    const box = el('div', 'bm-answers is-fresh');   // none lights up under a pointer that was already there
    box.addEventListener('pointermove', () => box.classList.remove('is-fresh'), { once: true });
    ways.forEach(([label, terms, run], i) => {
      const P = window.SupporterPass;
      const key = i ? P.key(el('button', 'bm-answer', label), terms) : P.ticket(el('button', '', label), { kind, terms, small: true });
      key.type = 'button';
      key.addEventListener('click', run);
      box.appendChild(key);
    });
    return box;
  }

  const askText = () => t('support_letter_text', 'One person writes it, in their spare time. If it is useful to you, you can support it and get:');

  // What the opened card adds to the words: what the pass opens, in a line and a picture, the
  // two ways to give and the way out for a supporter.
  const asks = (kind) => [window.SupporterPass.facts(kind), window.PassShow.card()];
  function drawAsk(body, foot, close) {
    const P = window.SupporterPass;
    body.append(...asks('offer'));
    body.after(waysOn([
      // The support sheet (support-sheet.js) says what joining gets first; the page itself without it.
      [t('trial_support', 'Become a supporter'), P.price(), () => { close(); if (window.SupportSheet) window.SupportSheet.open('app-ask'); else open(supportLink('monthly')); }],
      [t('support_plan_once_cta', 'Give once'), t('support_plan_once_price', '5 or 25\u00a0USD'), () => { open(supportLink('once')); close(); }],
    ]));

    // Quieter: for the supporter this message should never have reached.
    const already = el('button', 'bm-off', t('support_ask_already', 'I already support Xenon'));
    already.type = 'button';
    already.addEventListener('click', () => {
      remember();
      // The thank-you promises they will not be asked again, so the December
      // appeal (js/store-supporters/support-appeal.js) is silenced for good as well.
      silenceAppeal();
      close();
      thankSupporter();
    });
    foot.append(already);
  }

  function el(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }

  function remember() {
    const c = CARDS();
    if (c && typeof c.rememberSupportAsk === 'function') c.rememberSupportAsk();
  }

  function silenceAppeal() {
    const c = CARDS();
    if (c && typeof c.silenceSupportAppeal === 'function') c.silenceSupportAppeal();
  }

  // The answer to "I already support Xenon", on this card and on the December
  // appeal. Straight to where a pass is entered: they are entitled to the perks
  // and evidently have not claimed them, which is the actual thing to fix here.
  //
  // And SAY so. Pressing this used to close the card and silently open a
  // settings page, which from the outside looks like nothing happened at all —
  // the first question asked about it was "what does that button even do?". The
  // thank-you is the answer, and it carries the one instruction that turns a
  // supporter into a supporter with their perks.
  function thankSupporter() {
    try {
      if (typeof openSettings === 'function') openSettings();
      if (typeof settingsSetCategory === 'function') settingsSetCategory('support');
    } catch { /* the card is gone either way, which is what they asked for */ }
    try {
      if (window.XenonToast) {
        window.XenonToast.show({
          type: 'success',
          duration: 9000,
          important: true,          // the reply to a press is never "quiet hours"
          title: t('support_thanks_title', 'Thank you, genuinely'),
          message: t('support_thanks_msg', 'If you have a supporter code, enter it here to unlock the exclusive themes and widgets. You will not be asked again either way.'),
        });
      }
    } catch { /* a missing toast never breaks the button */ }
  }

  // The December appeal is this card's yearly sibling, and Bit's day-3 card makes this
  // same ask: both borrow its parts rather than keeping a second copy of each.
  window.XenonSupportAsk = { CLOSE, daysSince, busyRightNow, alreadySupporter, thankSupporter, waysOn, asks, mayAsk, remember };
  if (window.BitMessages) window.BitMessages.kind('support', { extra: drawAsk, card: { quiet: 'bm_not_now' } });

  async function maybeShow() {
    const c = CARDS();
    // Nothing can be remembered without that module, so nothing may be shown:
    // an ask that cannot be silenced for good is the complaint this is designed
    // to avoid, not the feature.
    if (!c || typeof c.supportAskDismissed !== 'function') return;
    if (c.supportAskDismissed()) return;

    const use = typeof c.usageHistory === 'function' ? c.usageHistory() : null;
    if (!use) return;                                   // server copy not in yet
    if (daysSince(use.firstRunDay) < DAYS_SINCE_FIRST_RUN) return;
    if (use.usageDays < DISTINCT_DAYS_USED) return;
    if (await alreadySupporter()) return;
    const M = window.BitMessages;
    if (!M) return;

    // Filed once, and remembered the moment it is filed: the message waits for
    // its turn, so "once" does not depend on catching a good moment.
    const filed = await M.file([{
      id: 'support:ask',
      kind: 'support',
      surface: 'dashboard',
      title: t('support_ask_title', 'Xenon is free, and stays free'),
      line: M.firstLine(askText()),
      body: askText(),
    }]);
    if (filed) remember();
  }

  function init() {
    const c = CARDS();
    // Same rule as the Discord card: ask only once the stored answer is really
    // known, or a blind local mirror could put this up over a dismissal that is
    // sitting safely on disk.
    if (c && typeof c.whenReady === 'function') c.whenReady(() => { maybeShow(); });
    else maybeShow();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();

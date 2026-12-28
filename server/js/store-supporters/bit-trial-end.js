// The end of the welcome Sparks, in Bit's chat.
//
// The trial lasts a few days (the hub decides how many). In its last two days
// one reminder a day says when it ends and what keeps Bit on. The card shown
// while Bit cannot answer offers Sparks first and the supporter month under them,
// whose line is written here. When the trial is over the server says so
// (`trialEnded` on /api/ai/xenon/balance, kept by welcome-trial/trial-end.js),
// and the card leads with the supporter offer: what a month costs and buys, the
// way to join, and Sparks after it.
//
// The offer's numbers come from js/store-supporters/sparks-store.js, so they never drift from the
// Store. Both links go through the hub's counted redirect, under their own
// labels, so the hub can tell whether this ask works.
(function () {
  const DAY = 24 * 3600 * 1000;
  const REMIND_WITHIN_MS = 2 * DAY;
  const WORTH_SAYING = 3;      // answers: fewer say little about a week
  const DAYS_AFTER_ASK = 30;   // as the December appeal (support-appeal.js)
  const REMIND_KEY = 'xenon.bitTrialRemindDay';
  const CARD = '[data-chatf="nokey"]';
  const END = '[data-bit-trial-end]';

  const credits = () => window.XenonCredits;
  const state = () => (credits() && credits().state) || {};

  // Pure: is a reminder due? `untilSec` is the hub's end, in seconds; `lastDay`
  // the day a reminder was last shown here.
  function remindDue(untilSec, now, lastDay) {
    const left = untilSec * 1000 - now;
    return Number.isInteger(untilSec) && left > 0 && left <= REMIND_WITHIN_MS && lastDay !== new Date(now).toDateString();
  }

  // The free week of a new install: '' outside it, 'free' while its one creation waits, 'made' once Bit made it
  // (server/welcome-trial/free-week.js).
  function week() {
    const s = state();
    if (!(s.status === 'ok' ? s.welcomeUntil : s.welcome)) return '';
    return s.week?.made ? 'made' : 'free';
  }

  function el(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }

  function dateText(ms) {
    // `lang` is settings.js's shared-scope UI language.
    try { return new Date(ms).toLocaleDateString(typeof lang === 'string' ? lang : undefined, { day: 'numeric', month: 'long' }); }
    catch { return new Date(ms).toLocaleDateString(); }
  }

  // The support sheet (support-sheet.js) first; the hub's page when this page has none.
  function openSupport(source) {
    if (window.SupportSheet) { window.SupportSheet.open(source); return; }
    const c = window.Xenon && window.Xenon.constants;
    if (!c || typeof c.supportUrl !== 'function') return;
    try { window.open(c.supportUrl(source), '_blank', 'noopener,noreferrer'); } catch { /* popup blocked */ }
  }

  // "50 USD a year or 5 USD a month, with 300 Sparks...", the Sparks from the Store's own number; '' without the Store.
  function offerLine() {
    const plan = window.SparksStore;
    if (!plan || !plan.MONTHLY) return '';
    return t('bit_trial_end_line').replace('{price}', window.SupporterPass.price()).replace('{n}', String(plan.MONTHLY));
  }

  const trialOver = () => state().status === 'no_code' && state().trialEnded === true;

  /** What to offer where Bit could not answer (js/bit-companion/pocket-ask.js): the pass, to whoever used up the
   *  trial's Sparks or saw its days end; null for anybody else. */
  function offer() {
    if (!trialOver() && !week()) return null;
    return {
      title: t('bit_trial_end_title'), line: t('bit_trial_remind_body').replace('{n}', String(window.SparksStore?.MONTHLY || '')),
      join: t('trial_support'), price: window.SupporterPass.price(), open: () => openSupport('welcome-end'),
    };
  }

  // The ended trial, built once per chat copy beside the usual words, which stay in the page for
  // whoever gets Sparks some other way: the supporter pass (components/SupporterPass), then the
  // membership and Sparks, each with its price in its key.
  function endBlock() {
    const words = el('div', 'bit-nokey-words');
    words.dataset.bitTrialEnd = '';
    const p = el('p');
    p.append(el('strong', '', t('bit_trial_end_title')));
    const P = window.SupporterPass;
    const actions = el('div', 'bit-nokey-actions');
    const join = P.key(el('button', 'bit-main-btn', t('trial_support')), offerLine());
    join.type = 'button';
    join.addEventListener('click', () => openSupport('welcome-end'));
    const sparks = P.key(el('button', 'bit-second-btn', t('bit_nokey_cta')), ' ');
    sparks.type = 'button';
    sparks.lastChild.dataset.bitNokeyLine = ''; // js/ai/bit-chat-model.js writes the first pack's price here
    sparks.addEventListener('click', () => { if (credits()) credits().openShop(); });
    actions.append(join, sparks);
    words.append(P.pass('offer'), p, actions);
    return words;
  }

  function paintCard(card, ended) {
    let block = card.querySelector(END);
    if (ended && !block) {
      block = endBlock();
      card.appendChild(block);
      window.BitChatModel?.paint();   // the price of Sparks in the key just drawn
    }
    if (block) block.hidden = !ended;
    card.querySelectorAll('.bit-nokey-words').forEach((w) => { if (w !== block) w.hidden = ended; });
  }

  // Cheap and idempotent, called with the credits chips (renderChips), which a
  // language change repaints too: words built in another language are rebuilt.
  let builtLang = '';
  const drop = () => { for (const block of document.querySelectorAll(END)) block.remove(); };
  function paint() {
    const now = typeof lang === 'string' ? lang : '';
    if (now !== builtLang) { drop(); builtLang = now; }
    const ended = trialOver();
    document.querySelectorAll(CARD).forEach((card) => paintCard(card, ended));
    const offer = offerLine();
    document.querySelectorAll('[data-bit-nokey-offer]').forEach((n) => { n.textContent = offer; });
  }

  // The pass shows the person's own Bit, which can be read after the chat is drawn.
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('xenon-bit', () => { drop(); paint(); }, { once: true });
  }

  // The usual card's supporter button, in every chat copy (index.html, cloned by the chat's copies).
  if (typeof document.addEventListener === 'function') {
    document.addEventListener('click', (e) => {
      if (e.target?.closest?.('[data-bit-nokey-support]')) openSupport('bit-nokey');
    });
  }

  function readDay() { try { return localStorage.getItem(REMIND_KEY) || ''; } catch { return ''; } }
  function writeDay(day) { try { localStorage.setItem(REMIND_KEY, day); } catch { /* private window: may show again */ } }

  // Asked for support in the last month (Bit's day-3 card): this toast would be a second ask
  // a few days later. The chat says the end anyway.
  function askedLately() {
    const day = window.XenonStartupCards?.supportAskSeenDay?.();
    return !!day && !!window.XenonSupportAsk && window.XenonSupportAsk.daysSince(day) < DAYS_AFTER_ASK;
  }

  // On the last day Bit says what it did in the week, when that is worth saying.
  function remindLine(s, now) {
    const month = String(window.SparksStore?.MONTHLY || '');
    const { asked = 0, made = '' } = s.week || {};
    if (s.welcomeUntil * 1000 - now > DAY || asked < WORTH_SAYING) return t('bit_trial_remind_body').replace('{n}', month);
    return t(made ? 'bit_trial_last_made' : 'bit_trial_last').replace('{n}', String(asked)).replace('{m}', month).replace('{name}', () => made);
  }

  function remindIfClose() {
    const s = state();
    const now = Date.now();
    if (s.status !== 'ok' || !remindDue(s.welcomeUntil, now, readDay()) || askedLately() || !window.XenonToast) return;
    writeDay(new Date(now).toDateString());
    window.XenonToast.show({
      type: 'info',
      iconUrl: window.SupporterPass.icon(),
      title: t('bit_trial_remind_title').replace('{date}', dateText(s.welcomeUntil * 1000)),
      message: remindLine(s, now),
      duration: 10000,
      actions: [{ label: t('trial_support'), terms: window.SupporterPass.price(), primary: true, onClick: () => openSupport('welcome-remind') }],
    });
  }

  if (credits() && typeof credits().onChange === 'function') credits().onChange(remindIfClose);

  window.BitTrialEnd = { paint, remindDue, remindLine, week, offer };
})();

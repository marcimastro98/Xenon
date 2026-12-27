// A new install's first steps and Bit's day-3 question, from the page (server/usage-marks/).
//
//   XenonUsageMarks.mark('start.store')  one first step or support-sheet count. The server
//                                        decides whether it counts (first 7 days, once each,
//                                        only with the anonymous counts on), so a caller just
//                                        says what happened and never waits.
//   XenonUsageMarks.uses.phone()         one of the things to try below, or null when it is not
//                                        for this PC (js/first-run/tips.js offers them later).
//
// The question: once the server says it is due (installs 2 to 6 days old that have not been
// asked), it goes into Bit's inbox as a 'checkin' message with five answers, shown on any
// screen, the alerts window of a widgets-only install included. Pressing one sends that
// answer, with the OS, to the hub; closing the card sends nothing. On the PC's dashboard two
// answers go on in the same card (below): "Not sure what to do with it" with things to try on
// this PC, "Yes, I use it" with what supporting Xenon brings.
(() => {
  const REASONS = {
    useful: ['checkin_useful', 'Yes, I use it'],
    purpose: ['checkin_purpose', 'Not sure what to do with it'],
    setup: ['checkin_setup', 'Hard to set up'],
    heavy: ['checkin_heavy', 'Too heavy on my PC'],
    broken: ['checkin_broken', 'Something does not work'],
  };
  const ID = 'checkin:day3';

  const base = () => (typeof SERVER === 'string' ? SERVER : '');
  const t = (key, fb) => {
    const v = typeof window.t === 'function' ? window.t(key) : '';
    return v && v !== key ? v : fb;
  };

  async function post(path, body) {
    try {
      const res = await fetch(base() + path, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
      });
      return res.ok ? await res.json() : null;
    } catch { return null; }
  }

  // Said on the page too: Bit's tips (js/first-run/tips.js) skip what the person already found.
  function mark(id) {
    post('/api/usage/mark', { id });
    window.dispatchEvent(new CustomEvent('xenon-usage-mark', { detail: id }));
  }

  async function due() {
    try {
      const res = await fetch(base() + '/api/checkin', { cache: 'no-store' });
      const d = res.ok ? await res.json() : null;
      return d && d.due === true && Array.isArray(d.reasons) ? d.reasons.filter((r) => REASONS[r]) : [];
    } catch { return []; }
  }

  // Filed once, and remembered the moment it is filed: the inbox shows it when it may.
  async function fileIfDue() {
    const M = window.BitMessages;
    if (!M) return;
    const reasons = await due();
    if (reasons.length < 2) return;
    const body = t('checkin_body', 'You installed Xenon a couple of days ago. One tap tells us what to fix first. Only the answer and your system are sent, nothing else.');
    const filed = await M.file([{
      id: ID,
      kind: 'checkin',
      surface: 'any',
      title: t('checkin_title', 'Is Xenon working for you?'),
      line: M.firstLine(body),
      body,
      poll: { options: reasons.map((r) => ({ id: r, label: t(REASONS[r][0], REASONS[r][1]) })) },
    }]);
    if (filed) post('/api/checkin/filed');
  }

  // ── "Not sure what to do with it": things to try, in the same card ──────────────────
  // After that answer Bit offers what this PC can do at once, each one picked from what
  // Xenon sees here and set up with one tap: the FPS over games (a game was already read
  // here), the page with the music (something plays now and its tile is on another page),
  // the dashboard on a phone (none is paired). When none applies, the thank-you stays as it
  // was. Only on the PC's own dashboard, never on a phone or in the alerts window. Two plain
  // counts, never which: `checkin.uses` when offered, `checkin.use` when one is tried.
  const FPS_OVER_GAMES = Object.freeze({ type: 'layerPlace', widget: 'perf', surface: 'overlay', position: 'top-left', size: 'hud', show: 'gaming' });
  const USE_DONE_MS = 10000;
  // Drawn like the question, and kept like the thank-you: never folded into Bit's face,
  // which would bring the answered question back (bit-message-card.js `folds`).
  const LOOK = 'is-poll is-thanks';
  const onThisPc = () => !window.__xenonRemote && !!document.getElementById('settings-overlay')
    && !(typeof isLayerPage === 'function' && isLayerPage());

  async function getJson(path) {
    try {
      const res = await fetch(base() + path, { cache: 'no-store' });
      return res.ok ? await res.json() : null;
    } catch { return null; }
  }

  // Only where frames were really read on this PC, and not when the FPS already sit over games.
  async function fpsUse() {
    const caps = (await getJson('/actions/catalog'))?.capabilities;
    if (caps?.layers !== true || caps?.frameStats !== true) return null;
    const placed = typeof hubSettings === 'object' && hubSettings ? hubSettings.layers?.widgets : null;
    if (Array.isArray(placed) && placed.some((w) => w?.widget === 'perf' && w.surface === 'overlay')) return null;
    const played = (await getJson('/perf/sessions?limit=20'))?.sessions;
    if (!Array.isArray(played) || !played.some((g) => Number(g?.avgFps) > 0)) return null;
    return {
      label: t('checkin_use_fps', 'Show the FPS over my games'),
      async run() {
        const done = await post('/actions/run', FPS_OVER_GAMES);
        const id = done?.ok === true ? done.placed?.id : '';
        if (!id) return { failed: true };
        return { done: t('checkin_use_fps_done', 'While you play, you now see the FPS in the top left corner.'), undo: () => post('/actions/run', { type: 'layerRemove', target: id }) };
      },
    };
  }

  function musicUse() {
    const tile = document.querySelector('[data-dashboard-widget="media"]');
    const playing = typeof mediaData === 'object' && mediaData?.active && (mediaData.title || mediaData.app);
    const pager = window.DashboardPager;
    if (!tile || !playing || !pager || pager.isOnCurrentPage(tile)) return null;
    return {
      label: t('checkin_use_music', 'Go to my music'),
      run: async () => (pager.goToPageOf(tile)
        ? { done: t('checkin_use_music_done', 'This page shows what is playing, with its controls. Swipe to come back.') }
        : { failed: true }),
    };
  }

  async function phoneUse() {
    const guide = window.RemoteAccessGuide;
    if (typeof window.__surfaceHasPairedDevice !== 'function' || !guide) return null;
    let paired = true;
    try { paired = await window.__surfaceHasPairedDevice(); } catch { paired = true; }
    if (paired) return null;
    // The guide takes over the screen: the card has nothing more to say.
    return { label: t('checkin_use_phone', 'Put the dashboard on my phone'), run: async () => { guide.open(); return null; } };
  }

  // Bit's face and two lines at the top of the card, as the card draws its own.
  function headOf(card, title, line) {
    const { el } = card;
    const row = el('div', 'bm-head');
    card.face(row, 'happy');
    const words = el('div', 'bm-words');
    words.append(el('div', 'bm-title', title), el('div', 'bm-line', line));
    row.append(words);
    card.root.append(row);
    card.root.setAttribute('aria-label', title);
  }

  const closeCard = (card) => { card.remove(); card.done(); };

  // A redraw takes the focused button away: the keyboard lands on the new first one, unless
  // somebody is typing elsewhere meanwhile.
  function focusIn(card, node) {
    const at = document.activeElement;
    if (!at || at === document.body || card.root.contains(at)) node.focus?.({ preventScroll: true });
  }

  async function tryUse(card, use, list) {
    // One use, once: a second tap while the first sets up would place it twice.
    if (list.inert) return;
    list.inert = true;
    mark('checkin.use');
    const res = await use.run();
    if (!res) { closeCard(card); return; }
    const { el, button } = card;
    card.reset(LOOK);
    card.root.setAttribute('role', 'status');
    headOf(card, t(res.failed ? 'checkin_use_failed_title' : 'checkin_use_done_title', res.failed ? 'That did not work' : 'Done'),
      res.failed ? t('checkin_use_failed', 'Xenon could not set it up this time. Nothing was changed.') : res.done);
    const foot = el('div', 'bm-foot');
    if (res.undo) foot.append(button('bm-quiet', t('checkin_use_undo', 'Undo'), () => undo(card, res.undo, foot)));
    const ok = button('bm-go', card.tr('rn_ok'), () => closeCard(card));
    foot.append(ok);
    card.root.append(foot);
    focusIn(card, ok);
    setTimeout(() => { if (foot.isConnected) closeCard(card); }, USE_DONE_MS);
  }

  // Undo says so when it could not take the use back, instead of closing on nothing.
  async function undo(card, run, foot) {
    if (foot.inert) return;
    foot.inert = true;
    const done = await run();
    if (done?.ok === true) { closeCard(card); return; }
    card.reset(LOOK);
    card.root.setAttribute('role', 'status');
    headOf(card, t('checkin_use_failed_title', 'That did not work'), t('checkin_undo_failed', 'Xenon could not take it back. You can remove it from the screen yourself.'));
    const end = card.el('div', 'bm-foot');
    const ok = card.button('bm-go', card.tr('rn_ok'), () => closeCard(card));
    end.append(ok);
    card.root.append(end);
    focusIn(card, ok);
  }

  function drawUses(card, uses) {
    const { el, button } = card;
    card.reset(LOOK);
    card.root.setAttribute('role', 'dialog');
    headOf(card, t('checkin_uses_title', 'Things to try on this PC'), t('checkin_uses_line', 'Picked from what Xenon sees here. One tap sets it up.'));
    const list = el('div', 'bm-answers is-fresh');
    list.addEventListener('pointermove', () => list.classList.remove('is-fresh'), { once: true });
    for (const use of uses) list.append(button('bm-answer', use.label, () => tryUse(card, use, list)));
    const foot = el('div', 'bm-foot');
    foot.append(button('bm-quiet', card.tr('bm_not_now'), () => closeCard(card)));
    card.root.append(list, foot);
    focusIn(card, list.firstChild);
  }

  // ── "Yes, I use it": what supporting Xenon brings, in the same card ─────────────────
  // The one ask of an install's life (js/store-supporters/support-card.js), made to somebody
  // who has just said that Xenon is useful to them: what a supporter gets, the free week and
  // the price. Shown here it is remembered as that ask, so the one after a month never comes.
  // Never to a supporter, nor to who already had the free week: its end says the same.
  const OFFER = 'checkin';         // the label the support sheet is counted under
  const OFFER_STAYS_MS = 60000;
  // Left alone it goes by itself, never under a pointer or the keyboard.
  function leaveLater(card, foot) {
    setTimeout(() => {
      if (!foot.isConnected) return;
      if (card.root.matches(':hover, :has(:focus-visible)')) leaveLater(card, foot);
      else closeCard(card);
    }, OFFER_STAYS_MS);
  }

  function drawOffer(card, prices) {
    const { el, button } = card;
    card.reset(LOOK);
    card.root.setAttribute('role', 'dialog');
    headOf(card, card.tr('bm_thanks'), t('support_sheet_lead', 'Xenon stays free. Supporters get:'));
    const body = el('div', 'bm-body');
    body.append(window.SupporterPass.pass('offer'), window.SupporterPass.gets(OFFER));
    const price = t('checkin_offer_price', '{month} a month or {year} a year').replace(/\{(month|year)\}/g, (_m, k) => prices[k]);
    const go = (open) => () => { closeCard(card); open(); };
    const ways = window.XenonSupportAsk.waysOn([
      [t('trial_try_btn', 'Try 7 days free'), t('trial_try_terms', 'No card, it ends by itself'), go(() => window.TrialPass.openTry(OFFER))],
      [t('trial_support', 'Become a supporter'), price, go(() => window.SupportSheet.open(OFFER))],
    ]);
    const foot = el('div', 'bm-foot');
    foot.append(button('bm-quiet', card.tr('bm_not_now'), () => closeCard(card)));
    card.root.append(body, ways, foot);
    focusIn(card, ways.firstChild);
    leaveLater(card, foot);
  }

  async function offerSupport(card) {
    const ask = window.XenonSupportAsk;
    const prices = window.SupportSheet?.prices();
    if (!ask || !prices || !window.TrialPass || !window.SupporterPass) return;
    const [may, week] = await Promise.all([ask.mayAsk(), window.TrialPass.available()]);
    if (!may || !week || !card.root.isConnected) return;
    card.hold();
    ask.remember();
    drawOffer(card, prices);
  }

  async function offerUses(card) {
    const uses = (await Promise.all([fpsUse(), musicUse(), phoneUse()])).filter(Boolean);
    // The thank-you may have left meanwhile (its own timer): then nothing is offered.
    if (!uses.length || !card.root.isConnected) return;
    card.hold();
    mark('checkin.uses');
    drawUses(card, uses);
  }

  const FOLLOWED = { purpose: offerUses, useful: offerSupport };
  const after = (_msg, option, card) => (onThisPc() ? FOLLOWED[option.id]?.(card) : undefined);

  if (window.BitMessages) {
    window.BitMessages.kind('checkin', { answer: (_msg, option) => post('/api/checkin/answer', { reason: option.id }), after });
  }

  window.XenonUsageMarks = Object.freeze({ mark, uses: Object.freeze({ fps: fpsUse, phone: phoneUse }) });

  // `start.open`: the base the hub reads every first step against. Said at every load, the
  // server counts it once, in the first week of an install born on a build that counts it.
  function onLoad() {
    mark('start.open');
    fileIfDue();
  }

  if (document.readyState === 'complete') onLoad();
  else window.addEventListener('load', onLoad, { once: true });
})();

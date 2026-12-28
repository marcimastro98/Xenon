'use strict';
// The day's thing said beside Bit (day.js), once a day and on one screen only: the engine answers which screen comes
// first. It waits for a page in front with nothing else on it (alerts/interrupt-queue.js), stays a few seconds, longer
// under the pointer or the focus, and a tap opens the pocket, where it stays all day. It is the only text Bit opens by
// itself; its switch is in the room (prefs.daily).
(() => {
  const STAY_MS = 14000;
  const CSS_HREF = 'components/BitDay/BitDay.css';
  let asked = '';   // the day this page already waits for, or said
  let up = null;    // { node, day, timer }

  const inView = (el) => { const r = el?.getBoundingClientRect(); return !!r && r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const ownBit = () => [window.BitCompanion?.spots().chip, ...document.querySelectorAll('[data-own-bit]')].find(inView) || null;

  function close() {
    if (!up) return;
    clearTimeout(up.timer);
    removeEventListener('keydown', onKey);
    up.node.remove();
    up = null;
  }

  function onKey(e) { if (e.key === 'Escape') close(); }

  function linger() {
    clearTimeout(up.timer);
    up.timer = setTimeout(close, STAY_MS);
  }

  function build(line, anchor) {
    const node = makeEl('div', 'bitd');
    node.setAttribute('role', 'status');
    const say = makeEl('button', 'bitd-say', line);
    say.type = 'button';
    say.addEventListener('click', () => { close(); window.BitCompanion?.pocket({ anchor }); });
    const shut = makeEl('button', 'bitd-close', '✕');
    shut.type = 'button';
    shut.setAttribute('aria-label', t('close'));
    shut.addEventListener('click', close);
    node.append(say, shut);
    for (const name of ['pointerenter', 'focusin']) node.addEventListener(name, () => clearTimeout(up?.timer));
    for (const name of ['pointerleave', 'focusout']) node.addEventListener(name, () => up && linger());
    return node;
  }

  let files = null;
  function loaded() {
    files ??= Promise.all([
      window.BitCompanion?.pocketFiles(),
      new Promise((done) => { document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: CSS_HREF, onload: done, onerror: done })); }),
    ]);
    return files;
  }

  // The page in front, and out from under the loading screen, where the line would spend its seconds unseen.
  const inFront = () => new Promise((done) => {
    const look = () => {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', look);
      if (window.BootSplash) window.BootSplash.whenGone(done); else done();
    };
    document.addEventListener('visibilitychange', look);
    look();
  });

  // Where the page's cards come down: a message of Bit's, a release's fixes, a call. The line would cover their words.
  const CARD = '.bm-card, .rn-corner, .call-overlay';
  const CARD_LOOK_MS = 5000;

  // Nothing else open on the page. A screen nobody has touched for a while will do: a second monitor always is one.
  const free = () => new Promise((done) => {
    const I = window.XenonInterrupts;
    if (!I) { done(); return; }
    I.registerOverlay('.bitd');   // and nothing else opens over it
    I.whenIdle(() => {
      if (document.querySelector(CARD)) setTimeout(() => free().then(done), CARD_LOOK_MS); else done();
    }, { priority: I.PRIORITY.tip, maxTries: Infinity, away: true });
  });

  async function show() {
    const D = window.BitDay;
    const today = D.now();
    if (!today || today.open || up || window.BitPocket?.isOpen()) return;
    const anchor = ownBit();
    if (!anchor) { asked = ''; return; }   // its Bit went meanwhile: when one is back
    const said = await D.did('show');
    const line = D.words()?.line;
    if (!said.first || !line || window.BitPocket?.isOpen()) return;
    up = { node: build(line, anchor), day: today.day, timer: 0 };
    document.body.append(up.node);
    addEventListener('keydown', onKey);
    window.BitPocket?.placeBy(up.node, anchor);
    window.BitMoments?.react('dayNote');
    linger();
  }

  async function offer() {
    const today = window.BitDay?.now();
    if (up && (!today || today.open || today.day !== up.day)) close();   // read on another screen, or over
    if (!today || today.open || asked === today.day || !ownBit()) return;
    asked = today.day;
    await loaded();
    await inFront();
    await free();
    await show();
  }

  addEventListener('xenon-bit-day', offer);
  addEventListener('xenon-bit', offer);   // its Bit comes on the page after the day's thing, at load
  offer();
})();

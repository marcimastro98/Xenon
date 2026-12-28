// docs/bit-square/seek.js: finding one's own Bit: the field, and the portraits under it (the last Bits
// shown on the site, or who answers to what was written). The rest of the Bits is read from the hub only
// when somebody searches. Needs find.js, hub.js and card.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const P = S.sprites;
  const { say, num, date, itemName } = S.words;
  const { button, link, el } = S.card;
  const MOST = 12; // portraits at once
  const TALL = 32; // rows of a portrait
  const WAIT_MS = 250; // after the last letter, before the hub is asked
  const NUMBER_MAX = 1e9;
  const $ = (id) => document.getElementById(id);
  const field = $('sq-n');
  const found = $('sq-found');
  const shelf = $('sq-portraits');
  const on = { take: null, visit: null }; // what the page listens to: whose Bit it is and what to try, or who to show
  let born = 0;
  let wanted = ''; // the thing somebody wants to try before saying which Bit is theirs

  // ── portraits ──
  function portrait(bit, press) {
    const picture = P.make(P.W, TALL);
    const s = P.sprite(P.dress(bit, bit.worn), 'idle', 0, false, false);
    picture.getContext('2d').drawImage(s.img, s.x, s.y + P.H - TALL - 2, P.W, TALL, 0, 0, P.W, TALL);
    const li = el('li');
    const open = button('', '', () => press(bit));
    open.append(picture, el('span', '', bit.label));
    li.append(open);
    return li;
  }
  function show(list) {
    const answer = list.length > 0;
    const newest = S.crowd.bits.filter((b) => b.fresh).slice(0, MOST);
    $('sq-shown-title').textContent = say(wanted ? 'pickYours' : answer ? 'found' : 'newest');
    shelf.replaceChildren(...(answer ? list : newest).map((bit) => portrait(bit, answer || wanted ? take : on.visit)));
    shelf.scrollLeft = 0;
  }

  // ── the search ──
  const tell = (...parts) => found.replaceChildren(...parts);
  const wrong = (is) => {
    if (is) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  };
  /** This is the one: its card opens; it is the visitor's own only when a thing was to be tried on theirs. */
  function take(bit) {
    const item = wanted;
    wanted = '';
    wrong(false);
    field.value = bit.called;
    show([]);
    tell(say('here', { name: bit.called }));
    if (item) on.take(bit, item);
    else on.visit(bit);
  }
  /** Both the field and its answers on screen, over a phone's keyboard too. */
  function keepInView() {
    const at = $('sq-seek').getBoundingClientRect();
    const high = window.visualViewport?.height || innerHeight;
    if (at.top < 0 || at.bottom > high) window.scrollBy(0, Math.min(at.top, at.bottom - high));
  }
  function answer(all) {
    if (all.length === 1) return say('one');
    return say(all.length > MOST ? 'tooMany' : 'many', { n: num(all.length) });
  }
  /** Every Bit on the site, page after page; false when the hub stops answering. again: called as they come. */
  async function readAll(again) {
    while (!S.hub.isDone()) {
      const bits = await S.hub.more();
      if (!bits) return false;
      S.crowd.join(bits);
      again();
    }
    return true;
  }
  let turn = 0;
  async function byNumber(number, sure, mine) {
    if (number > born && born) return tell(say('notYet', { n: num(number) }));
    const { bit, missing } = number < NUMBER_MAX ? await S.hub.one(number) : { missing: true };
    if (mine !== turn) return null;
    if (!bit) return tell(missing ? say('missing', { n: num(number) }) : say('offline'));
    S.crowd.join([bit]);
    const known = S.crowd.bits.filter((b) => b.number === number);
    if (sure) return take(known[0]);
    show(known);
    return tell(say('one'));
  }
  /** sure: Enter or the button; otherwise the person is still writing. */
  async function search(sure) {
    const mine = ++turn;
    const text = field.value.trim();
    wrong(false);
    if (!text) {
      show([]);
      tell(say('help'));
      return;
    }
    const look = () => {
      const all = S.find.matches(text);
      show(all.slice(0, MOST));
      if (all.length) tell(answer(all));
      keepInView();
      return all;
    };
    let all = look();
    const number = S.find.numberIn(text);
    if (!all.length) tell(say('looking'));
    if (number) {
      if (!all.length) await byNumber(number, sure, mine);
      else if (sure) take(all[0]);
      if (mine === turn && sure && !S.crowd.bits.some((b) => b.number === number)) wrong(true);
      return;
    }
    const whole = await readAll(() => mine === turn && look());
    if (mine !== turn) return;
    all = look();
    if (sure && all.length === 1) take(all[0]);
    else if (!all.length) {
      wrong(sure);
      if (!whole) tell(say('offline'));
      else tell(...(sure ? [say('none'), ' ', say('show')] : [say('none')]));
    }
  }
  let timer = 0;
  field.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => search(false), WAIT_MS);
  });
  $('sq-find').addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(timer);
    search(true);
  });

  /** Somebody wants to try that thing, and has not said which Bit is theirs yet. */
  function askFor(id) {
    wanted = id;
    wrong(false);
    tell(say('tryFor', { item: itemName(id) }), ' ', link(say('noBit'), '', '/download.html'));
    field.focus({ preventScroll: true });
    show([]);
    keepInView();
  }
  S.seek = Object.freeze({
    on,
    show: () => show([]),
    tell,
    askFor,
    numbersUpTo: (n) => {
      born = n;
    },
  });
})();

// docs/bit-square/page.js: Bitville (in the code, the Bit square), the scene of bit.html, put together: it reads the first Bits, starts the
// square, opens the card of who is touched, and keeps whose Bit is the visitor's own. The address
// bit.html#<number> opens that Bit's card. Needs every other file of this folder first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const V = S.life;
  const { say, num } = S.words;
  const { hub, crowd, view, card, seek, now, director, shop, lab, tally } = S;
  const MINE = 'xenon.site.bit'; // the number of the visitor's own Bit, in this browser only
  const HASH = /^#([1-9]\d{0,8})$/;
  const LOW = 10; // so few still to come out: another page is read
  const WAIT_MS = 6000; // the square opens with who has come by then
  const SEEN_AFTER = { snowflakes: 0.5, balloon: 4 }; // seconds into the scene, for the still picture of reduced motion
  const $ = (id) => document.getElementById(id);
  const square = $('sq-square');
  const night = $('sq-night');

  let mine = null; // the visitor's own Bit, out on the square
  let shown = 0; // how many Bits the site shows
  const kept = {
    get: () => {
      try {
        return Number(localStorage.getItem(MINE)) || 0;
      } catch {
        return 0; // the browser keeps nothing: it is asked again next time
      }
    },
    set: (number) => {
      try {
        localStorage.setItem(MINE, String(number));
      } catch {
        /* the browser keeps nothing */
      }
    },
  };

  // ── the card of somebody ──
  /** The Bit and what its card says, both on screen: on a short one the page moves, and keeps nearly all of the square. */
  function together() {
    const at = square.getBoundingClientRect();
    const end = ($('sq-look').querySelector('.sq-meter') || $('sq-look').querySelector('.sq-big') || $('sq-sub')).getBoundingClientRect().bottom + 24;
    const by = Math.max(Math.min(0, at.top), Math.min(end - innerHeight, at.top + at.height * 0.3));
    window.scrollBy({ top: by, behavior: V.CALM ? 'auto' : 'smooth' });
  }
  function meet(a, { found = false, dressed = false } = {}) {
    const claim = () => own(a.bit);
    const acts =
      dressed || a.bit.guest
        ? card.fromShop()
        : a.me
          ? [card.closet(wish), card.button(say('notMine'), 'sq-play', notMine)]
          : a.bit.house
            ? []
            : [card.button(say('isMine'), 'sq-key', claim)];
    card.show(a, { acts, tryOn: a.me || a.bit.guest ? null : wish, found });
    view.choose(a);
    view.follow(a);
    if (!a.bit.house) history.replaceState(null, '', `#${a.bit.number}`);
  }
  function notMine() {
    const was = mine;
    mine = null;
    kept.set(0);
    crowd.disown();
    visit(was);
  }
  /** From a button: the keyboard goes on from the name. */
  function visit(a) {
    tally.did('meet');
    meet(a);
    $('sq-name').focus({ preventScroll: true });
    together();
  }
  view.on.touch = (what) => {
    const cave = what === 'cave';
    const a = cave ? director.openCave() : what;
    if (!a) return;
    tally.did('meet');
    if (!cave) crowd.greet(a);
    meet(a, { found: cave });
    if (cave) view.skip(0.8);
    together();
  };

  // ── one's own ──
  function claim(bit) {
    mine = crowd.claim(bit.number);
    if (mine) kept.set(bit.number);
    if (mine) shop.enter({ genes: bit.genes, called: bit.name || S.words.numbered(bit), mine: true }, bit.worn);
    return mine;
  }
  function own(bit) {
    tally.did('mine');
    if (claim(bit)) visit(mine);
  }
  /** That thing, tried on one's own Bit: it does its scene in the square, the card says what it costs. */
  function wish(id) {
    if (!mine) {
      seek.askFor(id);
      return;
    }
    if (!V.crowd.includes(mine)) mine = crowd.claim(mine.bit.number);
    director.tryOn(mine, id);
    card.trying(mine, id, () => visit(mine));
    view.choose(mine);
    view.follow(mine);
    $('sq-name').focus({ preventScroll: true });
    together();
    view.skip(90, () => V.doing(mine), SEEN_AFTER[id]);
  }
  /** Dressed in the shop, it goes out in the square and does its best act there. */
  shop.on.out = ({ genes, mine: own, worn }, star) => {
    tally.did('send');
    const a = own && mine ? crowd.out(mine.bit) : crowd.guest(genes, worn);
    if (star) director.tryOn(a, star, worn);
    meet(a, { dressed: true });
    $('sq-name').focus({ preventScroll: true });
    square.scrollIntoView({ block: 'start', behavior: V.CALM ? 'auto' : 'smooth' });
    view.skip(90, () => V.doing(a), SEEN_AFTER[star]);
  };
  lab.on.dress = (who) => {
    shop.enter(who);
    $('rm-shop-h').focus({ preventScroll: true });
    $('shop').scrollIntoView({ behavior: V.CALM ? 'auto' : 'smooth' });
  };
  seek.on.visit = (bit) => visit(crowd.out(bit));
  seek.on.take = (bit, item) => {
    own(bit);
    if (mine && item) wish(item);
    view.skip(4);
  };
  now.onVisit(visit);

  // ── day and night ──
  const nameNight = () => {
    night.textContent = say(view.isNight() ? 'toDay' : 'toNight');
  };
  night.addEventListener('click', () => {
    view.night(view.isNight() ? 0 : 1);
    nameNight();
  });
  view.on.sky = (top, dark) => {
    const page = document.body.style;
    page.setProperty('--sheet', top);
    page.setProperty('--sheet-ink', dark > 0.35 ? '#ffffff' : '#08243b');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', top);
  };

  // ── who comes ──
  /** The next Bits, when nearly everyone the page knows has been out. */
  function feed() {
    if (hub.isDone() || crowd.waiting() > LOW) return;
    hub.more().then((bits) => bits && crowd.join(bits));
  }
  let fed = 0;
  view.on.frame = () => {
    now.look(shown);
    if (V.t - fed < 5) return;
    fed = V.t;
    if (shown) feed();
  };
  /** Bit number n, from what the page knows or from the hub; the reason in words when it is not there. */
  async function fetchOne(number) {
    if (!crowd.bits.some((b) => b.number === number)) {
      const { bit, missing } = await hub.one(number);
      if (!bit) return { why: missing ? say('missing', { n: num(number) }) : say('offline') };
      crowd.join([bit]);
    }
    return { bit: crowd.bits.find((b) => b.number === number) };
  }
  async function readFirst() {
    const items = hub.items().then(shop.restock);
    const stats = await hub.stats();
    if (!stats) return false;
    shown = stats.shown;
    seek.numbersUpTo(stats.born);
    hub.from(Math.floor(Math.random() * stats.born));
    crowd.join(stats.recent, { fresh: true });
    await Promise.race([Promise.all([items, hub.more().then((bits) => bits && crowd.join(bits))]), new Promise((done) => setTimeout(done, WAIT_MS))]);
    hub.more().then((bits) => {
      if (!bits) return;
      crowd.join(bits);
      crowd.fill();
      view.still();
    });
    return true;
  }

  /** The Bit in the address, then the visitor's own; the card opens when somebody is touched. */
  async function firstCard() {
    const asked = Number(HASH.exec(location.hash)?.[1] || 0);
    const before = kept.get();
    if (before) {
      const { bit } = await fetchOne(before);
      if (bit) claim(bit);
      if (mine) seek.tell(say('back', { name: bit.called }));
    }
    if (asked) {
      const { bit, why } = await fetchOne(asked);
      if (bit) meet(crowd.out(bit));
      else seek.tell(why);
      return;
    }
    if (mine) view.follow(mine);
  }
  window.addEventListener('hashchange', async () => {
    const number = Number(HASH.exec(location.hash)?.[1] || 0);
    if (!number) return; // an anchor of the page: the browser goes there
    const { bit, why } = await fetchOne(number);
    if (bit) visit(crowd.out(bit));
    else seek.tell(why);
  });

  const offline = $('sq-offline');
  async function open() {
    offline.hidden = true;
    const here = await readFirst();
    crowd.join(S.house.bits());
    offline.hidden = here;
    if (!here) tally.did('down');
    $('sq-seek').hidden = $('sq-happening').hidden = !here;
    square.setAttribute('aria-busy', 'false');
    director.start();
    seek.show();
    await firstCard();
    view.still();
  }
  offline.firstElementChild.textContent = say('offline');
  $('sq-retry').textContent = say('retry');
  $('sq-retry').addEventListener('click', () => location.reload());

  seek.tell(say('help'));
  view.night(document.body.hasAttribute('data-night') ? 1 : 0); // the page's own head says it, before the first paint
  nameNight();
  crowd.open(S.painter.doors);
  view.start();
  open();
})();

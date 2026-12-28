// docs/bit-square/crowd.js: who is out on the square. Bits come in as the page reads them from the hub
// (join); the last ones shown on the site are always out, who owns a paid thing comes out more often, the
// others take turns through the doors of the houses. Needs life.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const V = S.life;
  const L = S.land;
  const wardrobe = globalThis.Xenon.bitWardrobe;
  const { crowd, ZONES, ROW, between, pick, put, free, play, boxOf, spot, onIce } = V;

  const CROWD = 88; // how many are out at once
  const STAY = 60; // seconds a Bit somebody asked for keeps off the train
  const STAR_WEIGHT = 4; // how much more often who owns a paid thing comes out
  const AT_LEAST = 40; // seconds one stays out before going home
  const GIFT_PRICE = 50; // a Bit hatches wearing one of the things at this price: that one was not bought

  const GUEST = -1000; // no Bit has a number like this

  const bits = []; // every Bit the page knows so far
  let doors = [];

  /** Bought in the shop, or a supporter's. */
  function isPaid(id) {
    const it = wardrobe.item(id);
    return !!it && (it.source === 'supporter' || (it.source === 'shop' && it.price > GIFT_PRICE));
  }

  // Many share a name: those carry their number too.
  function label() {
    const many = new Map();
    for (const b of bits) if (!b.house) many.set(b.name, (many.get(b.name) || 0) + 1);
    for (const b of bits) b.label = b.name && (b.house || many.get(b.name) === 1) ? b.name : S.words.numbered(b);
  }

  /** New Bits for the square. fresh: the last ones shown on the site, always out. */
  function join(list, { fresh = false } = {}) {
    const known = new Map(bits.map((b) => [b.number, b]));
    for (const bit of list) {
      const old = known.get(bit.number);
      if (old) {
        if (fresh) old.fresh = true;
        continue;
      }
      const joined = { ...bit, fresh, star: bit.worn.some(isPaid), called: bit.name || S.words.numbered(bit) };
      known.set(bit.number, joined);
      bits.push(joined);
    }
    label();
    retire();
  }
  /** A person's Bit wears it now: Xenon's own one with that thing goes home, for good. */
  function retire() {
    const real = new Set(bits.filter((b) => !b.house).flatMap((b) => b.worn));
    for (const b of bits.filter((h) => h.house && !h.guest && h.worn.some((id) => real.has(id)))) {
      bits.splice(bits.indexOf(b), 1);
      for (const a of crowd) if (a.bit === b) a.kept = false;
    }
  }

  /** Everyone in place: the last shown, who owns a paid thing, and others drawn by lot, until the square is full. */
  function fill() {
    const out = new Set(crowd.map((a) => a.bit));
    const some = bits.filter((b) => !out.has(b) && b !== V.cave).sort(() => Math.random() - 0.5);
    const first = some.filter((b) => b.fresh || b.star || b.house);
    const others = some.filter((b) => !first.includes(b));
    if (!V.cave && others.length > 1) V.cave = others.pop();
    const places = Object.entries(ZONES).flatMap(([id, z]) => Array(Math.ceil(z.share * CROWD)).fill(id));
    [...first, ...others].slice(0, Math.max(0, CROWD - crowd.length)).forEach((bit, i) => {
      const a = put(bit, 0, 0, bit.fresh ? ROW[i % ROW.length] : places[(i * 7) % places.length]);
      if (a.base) a.zone = a.base;
      Object.assign(a, a.zone === 'ice' ? onIce(a.turn) : spot(boxOf(a.zone)), { since: V.t - between(0, AT_LEAST) });
    });
  }

  // ── turns ──
  function doorNear(x) {
    const close = doors.filter(([dx]) => Math.abs(dx - x) < 420);
    return close.length ? pick(close) : [...doors].sort((p, q) => Math.abs(p[0] - x) - Math.abs(q[0] - x))[0];
  }
  function arrive(bit) {
    const out = new Set(crowd.map((a) => a.bit));
    const waiting = bits.filter((b) => !out.has(b) && b !== V.cave);
    const next = bit || pick(waiting.flatMap((b) => (b.star ? Array(STAR_WEIGHT).fill(b) : [b])));
    if (!next) return null;
    const zone = bit ? 'stage' : pick(ROW);
    const to = spot(boxOf(zone));
    const [x, y] = doorNear(to.x);
    const a = put(next, x, y, zone);
    a.since = V.t;
    a.fade = -1;
    if (!bit) a.legs = [to];
    return a;
  }
  /** Somebody goes home, somebody else comes out: in time everyone is seen. */
  function swap() {
    const waits = bits.length - crowd.length - (V.cave ? 1 : 0);
    const mayGo = (a) => free(a) && !a.me && !a.kept && V.t - a.since > AT_LEAST && (!a.bit.star || Math.random() < 1 / STAR_WEIGHT);
    const a = waits > 0 && crowd.filter(mayGo).sort((p, q) => p.since - q.since)[0];
    if (a) {
      a.task = 'home';
      const [x, y] = doorNear(a.x);
      a.legs = [{ x, y }];
    }
    if (crowd.length < CROWD) arrive();
  }
  /** How many known Bits have not been out yet: when few are left the page reads more. */
  const waiting = () => bits.filter((b) => !b.house && !b.been).length;

  // ── what the page asks ──
  /** Somebody wants to see this one: it gets off the train, and takes no other for a while. */
  function meets(a) {
    a.stay = V.t + STAY;
    if (a.aboard) S.train.off(a);
  }
  /** Where that Bit is; it comes out if it was in. */
  function out(bit) {
    const a = crowd.find((b) => b.bit === bit) || arrive(bit);
    if (a.task === 'home') Object.assign(a, { task: '', fade: 0, legs: [] });
    meets(a);
    return a;
  }
  /** That Bit, brought out if it was in; null when the page does not know it. */
  function find(number) {
    const bit = bits.find((b) => b.number === number);
    if (!bit) return null;
    if (bit === V.cave) V.cave = null;
    return out(bit);
  }
  let guests = 0;
  /** A Bit dressed in the shop comes out: nobody's, one at a time, the one before it goes home for good. */
  function guest(genes, worn) {
    const old = bits.findIndex((b) => b.guest);
    if (old >= 0) for (const a of crowd) if (a.bit === bits[old]) a.kept = false;
    if (old >= 0) bits.splice(old, 1);
    const number = GUEST - guests++;
    join([{ number, name: S.words.say('guest'), stage: 'adult', worn, founder: false, born: '', genes, traits: null, house: true, guest: true }]);
    return out(bits.find((b) => b.number === number));
  }
  /** The person's own Bit: always out, and in front of the others. */
  function claim(number) {
    const a = find(number);
    if (!a) return null;
    for (const b of crowd) b.me = b === a;
    a.kept = true;
    if (free(a)) a.legs = [spot([Math.max(460, a.x - 50), Math.min(2100, Math.max(520, a.x + 50)), 40, 70])];
    return a;
  }
  /** Nobody here is the person's own any more. */
  function disown() {
    for (const a of crowd) {
      if (a.me) a.kept = a.bit.fresh || !!a.bit.house;
      a.me = false;
    }
  }
  const covered = (a) => crowd.some((b) => b !== a && b.y > a.y && b.y - a.y < 24 && Math.abs(b.x - a.x) < 15);
  function front(a) {
    if (a.zone !== 'ice') return spot([a.x - 24, a.x + 24, 62, 73]);
    const edge = Math.sqrt(Math.max(0, 1 - ((a.x - L.POND.x) / L.POND.rx) ** 2));
    return { x: a.x, y: L.POND.y + L.POND.ry * 0.86 * edge, glide: true };
  }
  /** Somebody touched it: it stops and says hello, unless a scene keeps it busy; if others hide it, it comes forward. */
  function greet(a) {
    meets(a);
    if (a.task && a.task !== 'guest') return;
    if (!a.task) a.legs = covered(a) ? [front(a)] : [];
    play(a, pick(['hello', 'giggle', 'wave', 'twirl', 'cheer']));
    a.held = V.t + a.hold / 1000;
  }
  const shown = () => crowd.filter((a) => a.task !== 'home' && !a.bit.house).length;

  S.crowd = Object.freeze({
    CROWD,
    STAR_WEIGHT,
    bits,
    isPaid,
    join,
    fill,
    swap,
    waiting,
    find,
    guest,
    claim,
    disown,
    out,
    greet,
    shown,
    open: (list) => {
      doors = list;
    },
  });
})();

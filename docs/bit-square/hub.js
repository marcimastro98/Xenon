// docs/bit-square/hub.js: the Bits their owners show on the site, read from the hub's public answers and
// checked here: anything off and the Bit is left out. A page of Bits costs the hub's database, so only two
// are read for a visit, from a place drawn by lot; the rest only when somebody searches or stays long.
// Needs create/bit-kit.js first.
(() => {
  'use strict';
  const S = (window.BitSquare ||= {});
  const { bitGenome, bitWardrobe } = globalThis.Xenon;
  const HUB = 'https://xenon-supporter-hub.xenonedge.workers.dev';
  const STAGES = ['baby', 'young', 'adult', 'veteran', 'legend'];
  const NAME_MAX = 24;
  const WORN_MAX = 16;
  const TRAITS_MAX = 12;
  const TIMEOUT_MS = 10000;

  const ids = (list, max) => list.filter((id) => typeof id === 'string').slice(0, max);
  /** One Bit of an answer; null when it cannot be drawn. traits: null when its Xenon does not say. */
  function clean(b) {
    if (!b || typeof b !== 'object' || !Number.isSafeInteger(b.number) || b.number < 1) return null;
    if (!b.genes || typeof b.genes !== 'object' || !bitGenome.palette(b.genes.palette)) return null;
    const name = typeof b.name === 'string' ? [...b.name.replace(/[\p{C}]/gu, '').trim()].slice(0, NAME_MAX).join('') : '';
    return {
      number: b.number,
      name,
      stage: STAGES.includes(b.stage) ? b.stage : STAGES[0],
      worn: Array.isArray(b.worn) ? ids(b.worn, WORN_MAX) : [],
      founder: b.founder === true,
      born: typeof b.born === 'string' ? b.born : '',
      genes: b.genes,
      traits: Array.isArray(b.traits) ? ids(b.traits, TRAITS_MAX) : null,
    };
  }
  const cleanAll = (list) => (Array.isArray(list) ? list.map(clean).filter(Boolean) : []);

  /** { status, body }; status 0 when the hub cannot be reached. */
  async function ask(path) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(HUB + path, { credentials: 'omit', signal: ctl.signal });
      const body = await res.json().catch(() => null);
      // The drawings of the things made on the hub, each checked by the wardrobe.
      if (Array.isArray(body?.items)) bitWardrobe.addItems(body.items);
      return { status: res.status, body: body?.ok === true ? body : null };
    } catch {
      return { status: 0, body: null };
    } finally {
      clearTimeout(timer);
    }
  }

  /** { born, shown, recent } or null: how many Bits there are, and the last ones shown. */
  async function stats() {
    const { body } = await ask('/bit/stats');
    if (!Number.isSafeInteger(body?.born) || !Number.isSafeInteger(body?.shown)) return null;
    return { born: body.born, shown: body.shown, recent: cleanAll(body.recent) };
  }
  /** { bit } or { missing: true } when nobody shows it; {} when the hub does not answer. */
  async function one(number) {
    const { status, body } = await ask(`/bit/${number}`);
    const bit = body && clean(body.bit);
    if (bit?.number === number) return { bit };
    return status === 404 ? { missing: true } : {};
  }
  const items = () => ask('/bit/items');

  // ── all of them, a page at a time: from a number drawn by lot to the last, then from the first ──
  let start = 0;
  let cursor = 0;
  let round = false; // past the last one, begun again from the first
  let done = false;
  let going = null;
  const from = (number) => {
    start = cursor = number;
  };
  async function read() {
    const { body } = await ask(`/bit/wall?after=${cursor}`);
    if (!body) return null;
    const bits = cleanAll(body.bits);
    if (body.more === true && bits.length) cursor = bits.at(-1).number;
    else {
      done = round || !start;
      round = true;
      cursor = 0;
    }
    if (round && cursor >= start) done = true;
    return bits;
  }
  /** The next page of Bits, [] when there are no more, null when the hub does not answer. */
  function more() {
    if (done) return Promise.resolve([]);
    going ||= read().finally(() => {
      going = null;
    });
    return going;
  }

  S.hub = Object.freeze({ STAGES, stats, one, items, from, more, isDone: () => done });
})();

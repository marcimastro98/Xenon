// docs/bit-square/nest.js: the nest under the square. A press on the egg and a made-up Bit hatches, drawn by lot
// with Xenon's own odds: how rare it looks, who came before it, and a way to dress it in the shop. Nobody's Bits:
// one's own hatches once, with Xenon. Needs rarity.js, card.js and shop.js's page first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const { bitGenome, bitPlayer } = globalThis.Xenon;
  const { say, num } = S.words;
  const { button, el } = S.card;
  const { R, disc } = S.pixels;
  const { CALM } = S.life;
  const KEPT = 8; // the last ones hatched, beside each other
  const WALL = '#17414a';
  const OPEN_MS = 760;
  const EGG = [2, 4, 5, 6, 7, 8, 8, 9, 9, 10, 10, 10, 10, 10, 9, 9, 8, 6]; // half its width, row by row
  const SPOTS = [[-5, 5, 3], [3, 3, 2], [4, 9, 3], [-7, 11, 2], [-2, 13, 3], [6, 14, 2], [-1, 8, 1]]; // prettier-ignore
  const CRACKS = [[[-3, 0], [-2, 1], [-1, 0], [0, 1]], [[1, 2], [2, 1], [3, 2], [4, 1], [-4, 1], [-5, 0]]]; // prettier-ignore
  const W = 64;
  const H = 40;
  const NEST = { x: 32, y: 32 };
  const $ = (id) => document.getElementById(id);
  const canvas = $('sq-nest');
  const egg = $('sq-egg');
  const on = { dress: null }; // what the page listens to: this one goes to the fitting room

  const seed = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
  let next = bitGenome.decode(seed()); // who is in the egg: its spots tell the colour
  let here = null; // who is out: the last one, or the one pressed in the row
  let closed = true; // an egg is in the nest
  let player = null;
  let busy = false;
  const born = []; // [{ genes, rarer }], the last one first

  // ── the nest and its egg ──
  function straw(g) {
    disc(g, NEST.x, NEST.y, 23, '#8a5a24', 6);
    disc(g, NEST.x, NEST.y - 1, 21, '#c98f3c', 5);
    disc(g, NEST.x, NEST.y - 2, 16, '#a8702c', 3);
    for (let i = 0; i < 34; i++) R(g, NEST.x - 23 + ((i * 17) % 45), NEST.y - 3 + ((i * 7) % 9), 4, 1, i % 3 ? '#e6b45a' : '#f3cf7f');
  }
  function shell(g, x, y, crack) {
    const { body } = bitGenome.palette(next.palette);
    EGG.forEach((half, i) => {
      R(g, x - half - 1, y + i, half * 2 + 2, 1, '#3a2a1c');
      R(g, x - half, y + i, half * 2, 1, '#fff6e4');
      R(g, x + Math.round(half * 0.45), y + i, half - Math.round(half * 0.45), 1, '#e8d6bb');
    });
    R(g, x - 2, y - 1, 4, 1, '#3a2a1c');
    R(g, x - 6, y + EGG.length, 12, 1, '#3a2a1c');
    for (const [dx, dy, r] of SPOTS) {
      for (let i = 0; i < r; i++) {
        const wide = Math.min(r + 1, EGG[dy + i] - Math.abs(dx));
        if (wide > 0) R(g, x + dx, y + dy + i, wide, 1, body);
      }
    }
    for (const line of CRACKS.slice(0, crack)) for (const [dx, dy] of line) R(g, x + dx, y + 8 + dy, 1, 2, '#3a2a1c');
  }
  /** What is left once it is open: two halves in the straw. */
  function halves(g) {
    for (const [x, turn] of [
      [NEST.x - 19, 1],
      [NEST.x + 13, -1],
    ]) {
      // prettier-ignore
      for (const [i, w] of [7, 7, 6, 4].entries()) {
        R(g, x - 1, NEST.y - 4 + i, w + 2, 1, '#3a2a1c');
        R(g, x, NEST.y - 4 + i, w, 1, i ? '#fff6e4' : '#cdb894');
      }
      R(g, x + (turn > 0 ? 2 : 4), NEST.y - 5, 2, 1, '#fff6e4');
    }
  }
  function draw(crack = 0) {
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d');
    straw(g);
    if (closed) shell(g, NEST.x, NEST.y - 20, crack);
    else halves(g);
  }

  // ── who came out ──
  function small({ genes }, press) {
    const open = button('', 'rm-born', press);
    open.append(S.sprites.still({ key: `nest:${bitGenome.fingerprint(genes)}`, drawn: S.sprites.look(genes, [], WALL) }, 26));
    return open;
  }
  /** A place still empty in the row: the shape of an egg. */
  function slot() {
    const box = el('span', 'rm-slot');
    const pic = S.sprites.make(S.sprites.W, 26);
    const g = pic.getContext('2d');
    EGG.forEach((half, i) => R(g, S.sprites.W / 2 - half, 6 + i, half * 2, 1, '#2d6069'));
    box.append(pic);
    return box;
  }
  function family() {
    const best = Math.max(0, ...born.map((b) => b.rarer));
    const row = el('div', 'rm-born-row');
    row.append(
      ...born.slice(0, KEPT).map((b) => {
        const open = small(b, () => {
          meet(b);
          $('sq-born').querySelector('[aria-current]').focus({ preventScroll: true });
        });
        open.setAttribute('aria-label', b.rarer > 0 ? say('rarer', { n: num(b.rarer) }) : say('common'));
        if (b === here) open.setAttribute('aria-current', 'true');
        return open;
      }),
      ...Array.from({ length: Math.max(0, KEPT - born.length) }, slot),
    );
    const box = el('section', 'rm-family');
    box.append(el('h3', '', best > 0 ? say('bestSoFar', { n: num(best) }) : say('bornHere')), row);
    return box;
  }
  function meet(one) {
    here = one;
    closed = false;
    draw();
    player ||= bitPlayer.mount($('sq-hatched'), { look: () => S.sprites.look(here.genes, [], WALL), fidgets: true });
    player.refresh();
    if (!CALM) player.play(one.genes.quirk);
    egg.hidden = true;
    $('sq-hatched').hidden = false;
    $('sq-born').replaceChildren(S.rarity.block({ genes: one.genes }, WALL), family());
    $('sq-nest-acts').replaceChildren(
      button(say('anotherEgg'), 'sq-key is-gold', another),
      button(say('dressIt'), 'sq-key', () => on.dress?.({ genes: one.genes })),
    );
  }

  // ── the egg opens ──
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  async function shake() {
    const turns = [0, -7, 7, -9, 9, -5, 5, 0].map((deg) => ({ transform: `rotate(${deg}deg)` }));
    canvas.animate(turns, { duration: OPEN_MS, easing: 'steps(8)' });
    await wait(OPEN_MS * 0.35);
    draw(1);
    await wait(OPEN_MS * 0.35);
    draw(2);
    await wait(OPEN_MS * 0.3);
  }
  async function hatch() {
    if (busy) return;
    busy = true;
    if (!CALM) await shake();
    const genes = next;
    next = bitGenome.decode(seed());
    born.unshift({ genes, rarer: S.rarity.rarer(genes) });
    meet(born[0]);
    $('sq-nest-acts').firstElementChild.focus({ preventScroll: true });
    busy = false;
  }
  /** A new egg in the nest, that opens by itself: the press was already given. */
  function another() {
    if (busy) return;
    closed = true;
    $('sq-hatched').hidden = true;
    egg.hidden = false;
    draw();
    hatch();
  }
  egg.addEventListener('click', hatch);
  $('sq-hatch').addEventListener('click', hatch);
  $('sq-hatched').addEventListener('click', () => player.poke());
  draw();
  $('sq-born').append(family());
  S.nest = Object.freeze({ on, seed });
})();

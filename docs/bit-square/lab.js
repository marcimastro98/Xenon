// docs/bit-square/lab.js: the workshop under the square. Bits are born here as in Xenon, out of a little old
// computer: a press switches it on and a made-up Bit comes out, drawn by lot with Xenon's own odds. The page says
// how rare it looks, keeps the last ones beside each other, and sends one to be dressed in the shop. Nobody's
// Bits: one's own is born once, with Xenon. Needs rarity.js, card.js, pixels.js and life.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const { bit: B, bitGenome, bitPlayer } = globalThis.Xenon;
  const { say, num } = S.words;
  const { button, el } = S.card;
  const { R, disc } = S.pixels;
  const { CALM } = S.life;
  const KEPT = 8; // the last ones born, beside each other
  const ROWS = 26; // of a small portrait
  const WALL = '#17414a';
  const EMPTY = '#2d6069';
  const W = 64;
  const H = 40;
  const TOP = 29; // the table's top
  const BIRTH = B.clip('hatch').frames;
  const OUT_MS = BIRTH.slice(
    0,
    BIRTH.findIndex((f) => f.eyes === 'wide'),
  ).reduce((ms, f) => ms + f.ms, 0); // when it is out of the computer
  const $ = (id) => document.getElementById(id);
  const computer = $('sq-computer');
  const on = { dress: null }; // what the page listens to: this one goes to the fitting room

  const seed = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
  let here = bitGenome.decode(seed()); // who is in the computer, or out of it
  let busy = false;
  const born = []; // [{ genes, rarer }], the last one first
  const player = bitPlayer.mount($('sq-hatched'), { look: () => S.sprites.look(here, [], WALL), fidgets: true, mood: 'pcOff' });

  // ── the table it stands on ──
  function table() {
    const canvas = $('sq-lab');
    Object.assign(canvas, { width: W, height: H });
    const g = canvas.getContext('2d');
    R(g, 2, TOP, 60, 5, '#c98b52');
    R(g, 2, TOP, 60, 1, '#e0a76c');
    for (const [x, y, w] of [[6, 31, 14], [26, 32, 9], [44, 31, 12]]) R(g, x, y, w, 1, '#b0733f'); // prettier-ignore
    R(g, 2, TOP + 5, 60, 2, '#6b3a1e');
    for (const x of [5, 54]) R(g, x, TOP + 7, 5, H - TOP - 7, '#5b3018');
    // A lamp, on the left; floppy disks and a screwdriver on the right.
    R(g, 4, TOP - 1, 8, 2, '#8c2f42');
    R(g, 7, TOP - 13, 1, 12, '#d0455d');
    R(g, 7, TOP - 14, 5, 2, '#d0455d');
    for (let i = 0; i < 4; i++) R(g, 11 - i, TOP - 15 + i, 4 + i * 2, 1, i ? '#d0455d' : '#8c2f42');
    R(g, 10, TOP - 11, 6, 1, '#fff3b8');
    for (const [x, y, c] of [
      [52, TOP - 3, '#4d9bff'],
      [53, TOP - 6, '#ffd75e'],
    ]) {
      // prettier-ignore
      R(g, x, y, 8, 3, '#1c2233');
      R(g, x + 1, y, 6, 2, c);
      R(g, x + 3, y, 3, 1, '#f4fbff');
    }
    R(g, 47, TOP + 1, 4, 1, '#ff9433');
    R(g, 51, TOP + 1, 5, 1, '#dfe7ee');
    disc(g, 32, TOP + 2, 13, '#a96f3b', 1); // the shadow under it
  }

  // ── who came out ──
  function small({ genes }, press) {
    const open = button('', 'rm-born', press);
    open.append(S.sprites.still({ key: `lab:${bitGenome.fingerprint(genes)}`, drawn: S.sprites.look(genes, [], WALL) }, ROWS));
    return open;
  }
  /** A place still empty in the row: a computer nobody has switched on. */
  function slot() {
    const box = el('span', 'rm-slot');
    const pic = S.sprites.make(S.sprites.W, ROWS);
    const g = pic.getContext('2d');
    const x = Math.floor(S.sprites.W / 2) - 9;
    R(g, x, 6, 18, 14, EMPTY);
    R(g, x + 3, 9, 12, 8, WALL);
    R(g, x + 2, 21, 14, 3, EMPTY);
    box.append(pic);
    return box;
  }
  function family() {
    const best = Math.max(0, ...born.map((b) => b.rarer));
    const row = el('div', 'rm-born-row');
    row.append(
      ...born.slice(0, KEPT).map((b) => {
        const open = small(b, () => {
          if (busy) return;
          meet(b);
          $('sq-born').querySelector('[aria-current]').focus({ preventScroll: true });
        });
        open.setAttribute('aria-label', b.rarer > 0 ? say('rarer', { n: num(b.rarer) }) : say('common'));
        if (b.genes === here) open.setAttribute('aria-current', 'true');
        return open;
      }),
      ...Array.from({ length: Math.max(0, KEPT - born.length) }, slot),
    );
    const box = el('section', 'rm-family');
    box.append(el('h3', '', best > 0 ? say('bestSoFar', { n: num(best) }) : say('bornHere')), row);
    return box;
  }
  function tell() {
    $('sq-born').replaceChildren(S.rarity.block({ genes: here }, WALL), family());
    $('sq-lab-acts').replaceChildren(
      button(say('another'), 'sq-key is-gold', another),
      button(say('dressIt'), 'sq-key', () => !busy && on.dress?.({ genes: here })),
    );
  }
  function meet(one) {
    here = one.genes;
    player.refresh();
    if (!CALM) player.play(here.quirk);
    tell();
  }

  // ── the computer is switched on ──
  async function hatch() {
    if (busy) return;
    busy = true;
    player.setMood('idle');
    if (!CALM) {
      player.play('hatch');
      await new Promise((done) => setTimeout(done, OUT_MS));
    }
    born.unshift({ genes: here, rarer: S.rarity.rarer(here) });
    computer.hidden = true;
    tell();
    $('sq-lab-acts').firstElementChild.focus({ preventScroll: true });
    busy = false;
  }
  /** Another computer on the table, that switches on by itself: the press was already given. */
  function another() {
    if (busy) return;
    here = bitGenome.decode(seed());
    player.refresh();
    hatch();
  }
  computer.addEventListener('click', hatch);
  $('sq-hatch').addEventListener('click', hatch);
  $('sq-hatched').addEventListener('click', () => !busy && player.poke());
  table();
  $('sq-born').append(family());
  S.lab = Object.freeze({ on, seed });
})();

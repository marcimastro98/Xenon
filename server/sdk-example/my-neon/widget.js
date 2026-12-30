'use strict';
// A neon sign with your words. It asks Xenon for nothing: the two options in manifest.json (the words and
// the color) come in `init.options`, and in an `options` message whenever you change them.
// Protocol: docs/WIDGET_SDK.md in the Xenon repository.
(() => {
  const SVG = 'http://www.w3.org/2000/svg';
  const HEIGHT = 14;
  const GAP = 3.4;          // between two letters
  const SPACE = 6;
  const LINE = 21;          // from one line to the next
  const MARGIN = 5;         // room for the glow
  const MAX_LETTERS = 40;
  const FONT = '300 13px system-ui, sans-serif';   // for what has no tube of its own
  const RIGHT_TO_LEFT = /\p{Script=Arabic}|\p{Script=Hebrew}/u;
  const EMOJI = /\p{Extended_Pictographic}/u;
  const TYPED = { '\u2019': "'", '\u2018': "'", '\u201c': '"', '\u201d': '"', '\u2013': '-', '\u2014': '-' };   // as a phone writes them
  const ruler = document.createElement('canvas').getContext('2d');
  const parts = new Intl.Segmenter();
  const LIGHT_UP_MS = 1500;  // all of them are on by then, however many
  const STAGGER_MS = 130;
  const TIRED_EVERY_MS = 14000;
  // The glow: wider and wider lines, each barely there. Enough of them that no edge of one shows.
  const HALOS = 18;
  const haloWidth = (n) => (2.2 + 10.5 * (n / HALOS) ** 1.7).toFixed(2);
  const sign = document.getElementById('sign');
  const svg = document.getElementById('tubes');
  let words = '';
  let shape = '';
  let seen = true;

  function node(name, attrs) {
    const n = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attrs)) n.setAttribute(key, value);
    return n;
  }

  // A letter as one tube, its accents with it; null when it has none here.
  function tubeOf(letter) {
    const whole = window.NEON_GLYPHS[letter];
    if (whole) return whole;
    const [base, ...marks] = letter.normalize('NFD');
    const glyph = window.NEON_GLYPHS[base];
    if (!glyph || !marks.length || !marks.every((mark) => window.NEON_MARKS[mark])) return null;
    return { w: glyph.w, d: glyph.d, marks: marks.map((mark) => window.NEON_MARKS[mark]) };
  }

  function typed(text) {
    ruler.font = FONT;
    return { w: ruler.measureText(text).width, text };
  }

  const lettersOf = (word) => [...parts.segment(word)].map((part) => part.segment);

  // One line of words as pieces with a place: { x, w, d, marks } a tube, { x, w, text } the system's font.
  // `bent`: every letter of the sign has a tube. Else each word is one piece, as its script joins it.
  function lay(line, bent) {
    let x = 0;
    const pieces = [];
    for (const word of RIGHT_TO_LEFT.test(line.join('')) ? [...line].reverse() : line) {
      for (const piece of bent ? lettersOf(word).map((letter) => tubeOf(letter) || typed(letter)) : [typed(word)]) {
        pieces.push({ x, ...piece });
        x += piece.w + GAP;
      }
      x += SPACE;
    }
    return { pieces, width: Math.max(0, x - GAP - SPACE) };
  }

  // The words on one line, or on as many as fill the tile best.
  function lines(text) {
    const all = text.split(' ').filter(Boolean);
    const bent = all.every((word) => lettersOf(word).every((letter) => tubeOf(letter) || EMOJI.test(letter)));
    const box = innerWidth / Math.max(1, innerHeight);
    let best = null;
    for (let n = 1; n <= Math.min(3, all.length); n++) {
      const size = Math.ceil(all.length / n);
      const set = [];
      for (let i = 0; i < all.length; i += size) set.push(lay(all.slice(i, i + size), bent));
      const W = Math.max(...set.map((l) => l.width)) + MARGIN * 2;
      const H = (set.length - 1) * LINE + HEIGHT + MARGIN * 2;
      const scale = Math.min(box / W, 1 / H);
      if (!best || scale > best.scale) best = { set, W, H, scale };
    }
    return best;
  }

  function tube(piece, className) {
    if (piece.text) return Object.assign(node('text', { x: 0, y: 12.6, class: `tube ${className}` }), { textContent: piece.text });
    const all = node('g', { class: `tube ${className}` });
    all.append(node('path', { d: piece.d }), ...(piece.marks || []).map((d) => node('path', { d, transform: `translate(${piece.w / 2} 0)` })));
    return all;
  }

  function draw() {
    const text = [...words.trim().toUpperCase().normalize('NFC')].slice(0, MAX_LETTERS).map((letter) => TYPED[letter] || letter).join('');
    svg.replaceChildren();
    sign.setAttribute('aria-label', text);
    const made = lines(text);
    if (!made) return;
    svg.setAttribute('viewBox', `${-MARGIN} ${-MARGIN} ${made.W} ${made.H}`);
    const count = made.set.reduce((sum, line) => sum + line.pieces.length, 0);
    svg.style.setProperty('--gap', `${Math.min(STAGGER_MS, LIGHT_UP_MS / count)}ms`);
    let i = 0;
    made.set.forEach((line, row) => {
      const left = (made.W - MARGIN * 2 - line.width) / 2;
      for (const piece of line.pieces) {
        const letter = node('g', { transform: `translate(${left + piece.x} ${row * LINE})` });
        const lit = node('g', { class: 'lit' });
        lit.style.setProperty('--i', String(i++));
        for (let n = HALOS; n > 0; n--) {
          const halo = tube(piece, 'halo');
          halo.setAttribute('stroke-width', haloWidth(n));
          lit.append(halo);
        }
        lit.append(tube(piece, 'gas'), tube(piece, 'core'));
        letter.append(tube(piece, 'glass'), lit);
        svg.append(letter);
      }
    });
  }

  function set(options) {
    const next = String(options?.words ?? '');
    const color = String(options?.color ?? '');
    if (/^#[0-9a-f]{6}$/i.test(color)) document.documentElement.style.setProperty('--neon', color);
    if (next === words && svg.firstChild) return;
    words = next;
    draw();
  }

  sign.addEventListener('click', () => {
    const on = document.body.classList.toggle('is-on');
    sign.setAttribute('aria-pressed', String(on));
  });
  addEventListener('resize', () => {
    const now = (innerWidth / Math.max(1, innerHeight)).toFixed(1);
    if (now !== shape) { shape = now; draw(); }
  });
  setInterval(() => {
    if (!seen || !document.body.classList.contains('is-on')) return;
    const all = svg.querySelectorAll('.lit');
    const one = all[Math.floor(Math.random() * all.length)];
    one?.classList.add('is-tired');
    one?.addEventListener('animationend', () => one.classList.remove('is-tired'), { once: true });
  }, TIRED_EVERY_MS);

  addEventListener('message', (e) => {
    const m = e.data;
    if (!m || m.xenonSdk !== 1) return;
    if (m.type === 'init') { set(m.options); document.body.classList.add('is-on'); }
    else if (m.type === 'options') set(m.values);
    else if (m.type === 'visibility') seen = m.visible !== false;
  });
  parent.postMessage({ xenonSdk: 1, type: 'hello' }, '*');
})();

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
  const [WIDE, NARROW] = [13, 9.4];   // a letter of the system's font: a Chinese one, a Cyrillic one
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

  // One line of words as pieces with a place: { x, w, d } a tube, { x, w, text } a letter of the system's font.
  function lay(line) {
    let x = 0;
    const pieces = [];
    for (const letter of line) {
      if (letter === ' ') { x += SPACE; continue; }
      const glyph = window.NEON_GLYPHS[letter];
      const w = glyph ? glyph.w : letter > '\u2e80' ? WIDE : NARROW;
      pieces.push({ x, w, ...(glyph ? { d: glyph.d } : { text: letter }) });
      x += w + GAP;
    }
    return { pieces, width: Math.max(0, x - GAP) };
  }

  // The words on one line, or on as many as fill the tile best.
  function lines(text) {
    const parts = text.split(' ').filter(Boolean);
    const box = innerWidth / Math.max(1, innerHeight);
    let best = null;
    for (let n = 1; n <= Math.min(3, parts.length); n++) {
      const size = Math.ceil(parts.length / n);
      const set = [];
      for (let i = 0; i < parts.length; i += size) set.push(lay(parts.slice(i, i + size).join(' ')));
      const W = Math.max(...set.map((l) => l.width)) + MARGIN * 2;
      const H = (set.length - 1) * LINE + HEIGHT + MARGIN * 2;
      const scale = Math.min(box / W, 1 / H);
      if (!best || scale > best.scale) best = { set, W, H, scale };
    }
    return best;
  }

  function tube(piece, className) {
    return piece.d
      ? node('path', { d: piece.d, class: `tube ${className}` })
      : Object.assign(node('text', { x: 0, y: 12.6, 'font-size': 13, 'font-family': 'system-ui, sans-serif', class: `tube ${className}` }), { textContent: piece.text });
  }

  function draw() {
    const text = [...words.trim().toUpperCase()].slice(0, MAX_LETTERS).join('');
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

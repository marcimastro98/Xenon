// Runs in the page: what is wrong with the keys of the Deck on screen, key by key. Self-contained, it is sent as text.
//   cut       words past the edge of their key, or of the box that holds them
//   dots      words that end in dots, fine for a long name on one small cell
//   covered   two pieces of the same key drawn over each other
//   small     words too small to read from a chair
//   lost      a key whose drawing fills too little of it
//   empty     a key with nothing drawn on it

export function readKeys({ least, fill }) {
  const PIECES = '.deck-ico, .deck-label, .deck-card *, .deck-key-live, .deck-slider-fill';
  const SLACK = 2;
  const found = [];
  const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const nameOf = (el) => `.${String(el.className?.baseVal ?? el.className).trim().split(/\s+/)[0] || el.localName}`;
  const meet = (a, b) => Math.min(Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

  for (const node of document.querySelectorAll('.deck-grid .deck-key:not(.is-empty)')) {
    const box = node.getBoundingClientRect();
    const span = `${getComputedStyle(node).gridColumnEnd.replace(/\D/g, '') || 1}x${getComputedStyle(node).gridRowEnd.replace(/\D/g, '') || 1}`;
    const say = (what, el, words = '') => found.push({ what, piece: nameOf(el), words: words.slice(0, 30), span, px: [Math.round(box.width), Math.round(box.height)] });
    const lines = [];
    // Past the round corner of the key: the nearest corner of the word lies outside the curve.
    const r = Math.min(parseFloat(getComputedStyle(node).borderRadius) * (getComputedStyle(node).borderRadius.includes('%') ? box.width / 100 : 1), Math.min(box.width, box.height) / 2);
    const pastCurve = (t) => [t.left, t.right].some((x) => [t.top + t.height * 0.25, t.bottom - t.height * 0.25].some((y) => {
      const dx = Math.max(box.left + r - x, x - (box.right - r), 0);
      const dy = Math.max(box.top + r - y, y - (box.bottom - r), 0);
      return Math.hypot(dx, dy) > r + 1;
    }));
    const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const words = n.data.trim();
      const el = n.parentElement;
      if (!words || !shown(el) || el.closest('.sr-only, svg')) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const t = range.getBoundingClientRect();
      if (t.width < 1) continue;
      const size = parseFloat(getComputedStyle(el).fontSize) * (el.getBoundingClientRect().height / (el.offsetHeight || 1) || 1);
      if (size < 1) continue;   // words turned into a dot on purpose
      if (size < least) say('small', el, `${size.toFixed(1)}px ${words}`);
      const outside = (q, slack = 0) => t.right > q.right + SLACK || t.left < q.left - SLACK || t.bottom > q.bottom + SLACK + slack || t.top < q.top - SLACK - slack;
      let clipped = false;
      let dots = false;
      let away = false;   // wholly outside the box that clips it: left out on purpose, as an event with no room
      for (let a = el; a && a !== node && !clipped; a = a.parentElement) {
        const s = getComputedStyle(a);
        const q = a.getBoundingClientRect();
        if (s.overflow === 'visible') continue;
        if (t.left >= q.right || t.top >= q.bottom || t.right <= q.left || t.bottom <= q.top) { away = true; break; }
        if (outside(q, 1) && !dots) { if (s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none') dots = true; else clipped = true; }
      }
      if (!dots && !away && (outside(box) || pastCurve(t))) clipped = true;
      if (away) continue;
      if (clipped) say('cut', el, words);
      if (dots) say('dots', el, words);
      const air = t.height * 0.2;   // a line is taller than its letters
      if (!clipped && !dots) lines.push({ el, words, t: { left: t.left, right: t.right, top: t.top + air, bottom: t.bottom - air, width: t.width, height: t.height } });
    }
    const icons = [...node.querySelectorAll('.deck-ico :is(svg, img), .deck-card svg, .deck-card img')].filter((el) => shown(el) && !el.closest('.deck-card-bg, .deck-card-art')
      && el.getBoundingClientRect().width < box.width * 0.9).map((el) => ({ el, words: '', t: el.getBoundingClientRect() }));
    const all = [...lines, ...icons];
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) {
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      if (meet(a.t, b.t) > 3) say('covered', a.el, `${a.words || 'icon'} / ${b.words || nameOf(b.el)}`);
    }
    const pieces = [...node.querySelectorAll(PIECES)].filter((el) => shown(el) && el.getBoundingClientRect().width > 1);
    if (!lines.length && !pieces.length) say('empty', node);
    // How much of the key its largest icon or word takes, across the shorter side.
    const tallest = Math.max(0, ...all.map(({ t }) => Math.max(t.height, Math.min(t.width, t.height * 3))));
    if (all.length && tallest < Math.min(box.width, box.height) * fill) say('lost', node, `${Math.round(tallest)}px`);
  }
  return found;
}

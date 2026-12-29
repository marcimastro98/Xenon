'use strict';

// Keeps the decorations that follow the PC current: shows and hides the ones with a `when`, and draws
// how long an edge bar is (decor-live-model.js says both). The layers themselves are built by
// tile-decor-layers.js, for a tile of the dashboard and for a widget on the desktop.
(() => {
  const { holds, follow, ASKS, TICKING } = window.DecorLiveModel;
  const NS = 'http://www.w3.org/2000/svg';
  const TICK_MS = 1000;
  const EXAMPLE = 0.7;      // how much of a bar is lit while it is being chosen and there is nothing to follow
  const roots = new Map();  // element -> { shows: [{ node, when, on }], bars: [{ node, name }], outer }

  const seen = () => {
    for (const root of [...roots.keys()]) if (!root.isConnected) forget(root);
    return document.hidden ? [] : [...roots];
  };
  // Being chosen, everything is in sight: a sticker for the rain would vanish as it is put there.
  const trying = (root) => ['layout-editing', 'decor-in-sight'].some((name) => document.body.classList.contains(name))   // the second: the demo inside Xenon Maker
    || (document.body.classList.contains('tile-styling') && root.classList.contains('is-style-target'))
    || !!root.closest('[data-peek]');

  function readings() {
    const { last } = window.DeckLiveData;
    return {
      last, now: Date.now(),
      sky: last.weather?.ok ? classifyWeatherState(last.weather) : '',
      position: typeof currentMediaPositionMs === 'function' ? currentMediaPositionMs() / 1000 : Number(last.media?.position) || 0,
    };
  }

  function paint(root, live, data) {
    const shown = trying(root);
    for (const item of live.shows) {
      item.on = holds(item.when, data, item.on);
      if (item.node === root) root.toggleAttribute('data-tile-glow-outer', shown || item.on);
      else item.node.classList.toggle('is-on', shown || item.on);
    }
    for (const { node, name } of live.bars) {
      if (!name) continue;
      const { level, hot } = follow(name, data);
      const lit = level ?? (shown ? EXAMPLE : 0);
      node.classList.toggle('is-idle', level === null && !shown);
      node.classList.toggle('is-hot', hot);
      node.classList.toggle('is-empty', lit < 0.005);
      node.style.setProperty('--lit', (lit * 100).toFixed(1));
    }
  }

  const names = () => seen().flatMap(([, live]) => [...live.shows.map((item) => item.when), ...live.bars.map((bar) => bar.name)]);
  function repaint() {
    const all = seen();
    if (!all.length) return;
    const data = readings();
    for (const [root, live] of all) paint(root, live, data);
  }
  let timer = 0;
  function keep() {
    window.DeckLiveData.want();
    const ticks = names().some((name) => TICKING.includes(name));
    if (ticks && !timer) timer = setInterval(repaint, TICK_MS);
    if (!ticks) { clearInterval(timer); timer = 0; }
  }

  // ── The bar all the way round: the tile's own outline, a little inside it ──
  function roundRect(w, h, r, by) {
    const [x, y, right, foot, c] = [by, by, w - by, h - by, Math.max(0, Math.min(r - by, (w - 2 * by) / 2, (h - 2 * by) / 2))];
    return `M${w / 2} ${y}H${right - c}A${c} ${c} 0 0 1 ${right} ${y + c}V${foot - c}A${c} ${c} 0 0 1 ${right - c} ${foot}`
      + `H${x + c}A${c} ${c} 0 0 1 ${x} ${foot - c}V${y + c}A${c} ${c} 0 0 1 ${x + c} ${y}Z`;
  }
  function outline(root, node) {
    const { clientWidth: w, clientHeight: h } = node;
    const by = (parseFloat(node.style.getPropertyValue('--tile-bar-size')) || 0) / 2 + 1;
    const shape = root._xenonShapeGeo;
    if (!shape) return roundRect(w, h, parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0, by);
    const [bw, bh] = shape.fit === 'fit' ? [Math.min(w, h), Math.min(w, h)] : [w, h];
    return window.TileShapeFrame.stretch(shape.d, { x: (w - bw) / 2 + by, y: (h - bh) / 2 + by, w: Math.max(1, bw - 2 * by), h: Math.max(1, bh - 2 * by) });
  }
  function draw(root, node) {
    if (!node.clientWidth || !node.clientHeight) return;
    const svg = node.firstElementChild || node.appendChild(document.createElementNS(NS, 'svg'));
    const d = outline(root, node);
    svg.replaceChildren(...['is-rest', 'is-lit'].map((kind) => {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('class', kind);
      path.setAttribute('pathLength', '100');
      path.setAttribute('d', d);
      return path;
    }));
  }
  const sizes = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const root = [...roots].find(([, live]) => live.bars.some((bar) => bar.node === target))?.[0];
      if (root) draw(root, target); else sizes.unobserve(target);
    }
  });

  function forget(root) {
    for (const { node } of roots.get(root)?.bars || []) sizes.unobserve(node);
    roots.delete(root);
  }

  /** Follow the decorations just built inside `root`, or let go of it when none is live. */
  function dress(root, decor) {
    forget(root);
    const shows = [...root.querySelectorAll('[data-when]')].filter((node) => node.closest('.grid-stack-item, .layer-decor') === root).map((node) => ({ node, when: node.dataset.when, on: false }));
    if (decor?.glow?.outer && decor.glow.when) shows.push({ node: root, when: decor.glow.when, on: false });
    const bars = [...root.querySelectorAll('.tile-decor-bar')].map((node) => ({ node, name: node.dataset.follow || '' }));
    const live = { shows, bars };
    if (shows.length || bars.some((bar) => bar.name || bar.node.matches('.is-around'))) {
      roots.set(root, live);
      for (const { node } of bars) if (node.matches('.is-around')) sizes.observe(node);
      paint(root, live, readings());
    }
    keep();
  }

  window.DeckLiveData.askScreen('decor-live', () => names().map((name) => ASKS[name]).filter(Boolean));
  window.DeckLiveData.onChange(repaint);
  document.addEventListener('visibilitychange', () => { repaint(); keep(); });
  new MutationObserver(repaint).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  window.DecorLive = { dress, repaint };
})();

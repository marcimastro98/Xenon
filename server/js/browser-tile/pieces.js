// The menus and panels a page opens over its chat, when only the chat is shown (embed.js): each is drawn
// on top, whole and inside the tile, wherever the page put it. The chat under them never moves.
'use strict';

window.BrowserTilePieces = (stage, canvas, onOutside) => {
  const NEAR = 1;                 // a panel this close to its place is already where it should be
  const CORNER = 8;               // as round as BrowserPanelStage.css draws them
  const shade = document.createElement('div');
  shade.className = 'browser-piece-shade'; shade.hidden = true;
  shade.addEventListener('pointerdown', (e) => { e.preventDefault(); onOutside(); });
  stage.append(shade);
  let pieces = [];                // { el, box, left, top, scale }, the last one on top
  let held;                       // what the pointer went down on, until it is let go

  /** Where a box of the page goes: its own place, moved as little as it takes; one too large is drawn smaller, at the bottom. */
  function placeOf(space, view, box) {
    const scale = Math.min(view.scale, space.w / box.w, space.h / box.h);
    const inside = (at, size, room) => Math.max(0, Math.min(at, room - size));
    const x = (box.x - view.x) * view.scale;
    const y = (box.y - view.y) * view.scale;
    const left = scale < view.scale ? (space.w - box.w * scale) / 2 : inside(x, box.w * scale, space.w);
    const top = scale < view.scale ? space.h - box.h * scale : inside(y, box.h * scale, space.h);
    return { box, scale, left, top, moved: Math.abs(left - x) > NEAR || Math.abs(top - y) > NEAR || scale < view.scale };
  }

  // The shade leaves the panel out, but for its round corners, so that a finger on the panel reaches the page.
  function around({ box, scale, left, top }) {
    const [l, t, r, b, c] = [left, top, left + box.w * scale, top + box.h * scale, CORNER];
    const hole = [[l + c, t], [r - c, t], [r, t + c], [r, b - c], [r - c, b], [l + c, b], [l, b - c], [l, t + c], [l + c, t]];
    return `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${hole.map(([x, y]) => `${x}px ${y}px`).join(', ')})`;
  }

  function paint(piece, page) {
    const { el, box, scale } = piece;
    const dots = canvas.width / page.w;
    const [w, h] = [Math.round(box.w * dots), Math.round(box.h * dots)];
    if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
    Object.assign(el.style, { width: `${box.w * scale}px`, height: `${box.h * scale}px`, transform: `translate(${piece.left}px, ${piece.top}px)` });
    el.getContext('2d').drawImage(canvas, Math.round(box.x * dots), Math.round(box.y * dots), w, h, 0, 0, w, h);
  }

  /** @param {{ w: number, h: number }} space the tile's room @param {{ scale: number, x: number, y: number }} view how the chat is shown */
  function draw(space, view, area) {
    const wanted = area.main ? area.open.map((box) => placeOf(space, view, box)).filter((p) => p.moved) : [];
    while (pieces.length > wanted.length) pieces.pop().el.remove();
    pieces = wanted.map((place, i) => {
      let el = pieces[i]?.el;
      if (!el) { el = document.createElement('canvas'); el.className = 'browser-piece'; stage.append(el); }
      return { ...place, el };
    });
    for (const piece of pieces) paint(piece, area);
    const small = pieces.findLast((p) => p.scale < view.scale);       // it could not cover what the page drew under it
    shade.hidden = !small;
    if (small) shade.style.clipPath = around(small);
  }

  /** Where the whole page would be on screen for this pointer: as its panel shows it, or null for the chat. */
  function pageRect(e, page) {
    const at = stage.getBoundingClientRect();
    const zoom = stage.currentCSSZoom || 1;          // the dashboard can be shown larger
    const x = (e.clientX - at.left) / zoom;
    const y = (e.clientY - at.top) / zoom;
    const under = () => pieces.findLast((p) => x >= p.left && y >= p.top && x <= p.left + p.box.w * p.scale && y <= p.top + p.box.h * p.scale) || null;
    if (e.type === 'pointerdown') held = under();
    const piece = held === undefined ? under() : held;
    if (e.type === 'pointerup' || e.type === 'pointercancel') held = undefined;
    if (!piece) return null;
    const k = piece.scale;
    return { left: at.left + (piece.left - piece.box.x * k) * zoom, top: at.top + (piece.top - piece.box.y * k) * zoom, width: page.w * k * zoom, height: page.h * k * zoom };
  }

  return { draw, pageRect, placeOf };
};

'use strict';
// Where the conversation sits in a chat page (discord.com) open in the embedded browser: the box of its
// messages and text field, and of the menus open over them, so that a small tile can show that part
// alone. It only measures: the page is never changed, and no word of it is read.

const MAX_LAYERS = 6;

// Runs in the page. A dialog that only holds a panel is as wide as the page: the panel is what shows, with
// the row of tabs over it (GIFs, stickers, emoji) when it has one.
const MEASURE = `(() => {
  const box = (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; };
  const whole = (e) => {
    const frame = e.getAttribute('role') === 'tabpanel' && e.closest('[role=dialog]');
    if (!frame || !frame.querySelector('[role=tablist]')) return e;
    let up = e;
    while (up !== frame && !up.querySelector('[role=tablist]')) up = up.parentElement;
    return up === frame ? e : up;
  };
  const main = [...document.querySelectorAll('main')].find((m) => m.querySelector('form'));
  const open = [...document.querySelectorAll('[role=menu], [role=tabpanel], [role=dialog]')]
    .filter((e) => !e.closest('main') && !e.querySelector('[role=tabpanel]')).map((e) => box(whole(e))).filter(([, , w, h]) => w > 1 && h > 1);
  return { site: location.origin, path: location.pathname, view: [innerWidth, innerHeight], main: main ? box(main) : null, open: open.slice(0, ${MAX_LAYERS}) };
})()`;

/** @param {unknown} value @returns {{ x: number, y: number, w: number, h: number } | null} */
function toBox(value) {
  if (!Array.isArray(value) || value.length !== 4 || !value.every((n) => Number.isFinite(n) && Math.abs(n) < 20000)) return null;
  const [x, y, w, h] = value;
  return w > 1 && h > 1 ? { x, y, w, h } : null;
}

/** The page is not ours, so what it answers is checked: whose site it is, a path, sizes and boxes, or null. */
function toArea(value) {
  const view = Array.isArray(value?.view) ? toBox([0, 0, ...value.view]) : null;
  if (!view || typeof value.path !== 'string' || !value.path.startsWith('/')) return null;      // nothing loaded yet
  return {
    site: typeof value.site === 'string' ? value.site.slice(0, 300) : '', path: value.path.slice(0, 300), w: view.w, h: view.h, main: toBox(value.main),
    open: (Array.isArray(value.open) ? value.open : []).slice(0, MAX_LAYERS).map(toBox).filter(Boolean),
  };
}

function makePageArea({ tiles, activeSession, send }) {
  return async function pageArea(tileId) {
    const tile = tiles.get(tileId);
    if (!tile) throw new Error('no_tile');       // the browser stopped: the tile opens its page again
    const r = await send('Runtime.evaluate', { expression: MEASURE, returnByValue: true }, activeSession(tile)).catch(() => null);
    return toArea(r?.result?.value);
  };
}

module.exports = { makePageArea, toArea };

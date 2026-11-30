// What a new install's first page really shows, tile by tile, read in the page after the first run
// (journey.mjs), and what is wrong with it (tileProblems): a tile the layout promises that is not on
// the screen, one too small to read, a blank one, one that prints a program's word ("undefined",
// "NaN"), words running out of their tile, a Deck with empty keys, a tile that is mostly empty.

const MIN_W = 120;
const MIN_H = 80;
const RAW = /\b(undefined|NaN|null|\[object \w+\])\b/;
// The widest empty band a tile may have, as a share of its height and in pixels: past both it
// looks broken or unfinished (a media tile with nothing playing, a chat with no messages).
const EMPTY_SHARE = 0.3;
const EMPTY_PX = 160;

/** In the page: every tile on the screen now, with what can be measured of it. */
export function readTiles() {
  const box = (el) => el.getBoundingClientRect();
  const out = [];
  for (const item of document.querySelectorAll('.grid-stack-item[gs-id]')) {
    const r = box(item);
    if (r.width < 2 || r.height < 2 || getComputedStyle(item).display === 'none') continue;
    const inner = item.querySelector('.grid-stack-item-content') || item;
    const text = drawnText(inner).replace(/\s+/g, ' ').trim();
    const pictures = inner.querySelectorAll('img, svg, canvas, video, iframe').length;
    // Something wider than the tile, unless a part between them clips it or scrolls on purpose
    // (a row of drives or tabs that slides sideways).
    const clipped = (el) => {
      for (let up = el.parentElement; up && up !== inner; up = up.parentElement) {
        if (getComputedStyle(up).overflowX !== 'visible') return true;
      }
      return false;
    };
    const spill = [...inner.querySelectorAll('*')].some((el) => {
      const b = box(el);
      return b.width >= 1 && b.right > r.right + 2 && !clipped(el);
    });
    const keys = [...inner.querySelectorAll('.deck-key')];
    const blankKeys = keys.filter((k) => !drawnText(k).trim() && !k.querySelector('svg, img')).length;
    const tinted = keys.filter((k) => k.classList.contains('has-gradient') || k.classList.contains('has-accent')).length;
    out.push({
      id: item.getAttribute('gs-id'),
      w: Math.round(r.width), h: Math.round(r.height),
      onScreen: r.left >= -2 && r.top >= -2 && r.right <= innerWidth + 2 && r.bottom <= innerHeight + 2,
      inWidth: r.left >= -2 && r.right <= innerWidth + 2,
      text: text.slice(0, 160), pictures, spill, empty: emptyBand(inner, r),
      deck: keys.length ? { keys: keys.length, blank: blankKeys, tinted } : null,
    });
  }
  return out;

  // The words a person sees: a hidden part's text is not on the screen (innerText's reading).
  function drawnText(root) {
    const parts = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim() || getComputedStyle(n.parentElement).visibility !== 'visible') continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      if ([...range.getClientRects()].some((b) => b.width > 0 && b.height > 0)) parts.push(n.textContent);
    }
    return parts.join(' ');
  }

  // The tallest band of the tile with nothing in it: no words, picture, chart or control. A
  // coloured box alone (a black preview with nothing in it) is not something in it.
  function emptyBand(root, tile) {
    const spans = [];
    const add = (b) => {
      if (b.width > 1 && b.height > 1 && b.bottom > tile.top && b.top < tile.bottom) spans.push([Math.max(b.top, tile.top), Math.min(b.bottom, tile.bottom)]);
    };
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const b of range.getClientRects()) add(b);
    }
    for (const el of root.querySelectorAll('img, svg, canvas, video, iframe, input, textarea, select, button')) {
      if (getComputedStyle(el).visibility !== 'hidden') add(el.getBoundingClientRect());
    }
    spans.sort((a, b) => a[0] - b[0]);
    let at = tile.top;
    let widest = 0;
    for (const [top, bottom] of spans) { widest = Math.max(widest, top - at); at = Math.max(at, bottom); }
    return Math.round(Math.max(widest, tile.bottom - at));
  }
}

/**
 * @param {{ id: string, w: number, h: number, onScreen: boolean, inWidth?: boolean, text: string, pictures: number, spill: boolean, empty: number, deck: null | { keys: number, blank: number, tinted: number } }[]} tiles
 * @param {string[]} promised the widget ids the saved layout shows on the first page
 * @param {string[]} [inGroups] ids that live as a tab of another tile
 * @param {{ scrolls?: boolean }} [screen] a page that scrolls on purpose (a phone): only a tile wider than it is wrong
 */
export function tileProblems(tiles, promised, inGroups = [], { scrolls = false } = {}) {
  const out = [];
  const shown = new Set(tiles.map((t) => t.id));
  for (const id of promised) {
    if (!shown.has(id) && !inGroups.includes(id)) out.push(`tile "${id}" is in the layout but not on the screen`);
  }
  for (const t of tiles) {
    if (!(scrolls ? t.inWidth !== false : t.onScreen)) out.push(`tile "${t.id}" runs past the screen`);
    if (t.w < MIN_W || t.h < MIN_H) out.push(`tile "${t.id}" is ${t.w}x${t.h}, too small to read`);
    if (!t.text && !t.pictures) out.push(`tile "${t.id}" is blank`);
    const raw = RAW.exec(t.text);
    if (raw) out.push(`tile "${t.id}" prints "${raw[0]}": ${t.text.slice(0, 80)}`);
    if (t.spill) out.push(`tile "${t.id}" has something wider than the tile`);
    // Off the screen, WebKit gives a key's words no box, so its keys read blank: "runs past" says it.
    if (t.deck?.blank && t.onScreen) out.push(`the Deck in "${t.id}" has ${t.deck.blank} empty keys of ${t.deck.keys}`);
    if (t.empty > EMPTY_PX && t.empty > t.h * EMPTY_SHARE) out.push(`tile "${t.id}" is empty for ${t.empty}px of its ${t.h}`);
  }
  return out;
}

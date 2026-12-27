// Where the strip at the top of a tile may sit beside the island, and what it needs, in the item's
// own px: the tabs of a group, and the header of a Deck with its profile name and its pencil.
'use strict';

(() => {
  const NAME_MIN = 72; // a Deck's profile name shortens to this before its header has no room

  // A widget with its own text size is drawn larger than its own px (tile-arrange/text-size.js).
  const drawn = (surface) => window.TileTextSize?.scaleAt(surface) || 1;
  const px = (v) => parseFloat(v) || 0;
  const widths = (els, gap) => els.reduce((sum, el) => sum + el.offsetWidth + gap, 0);

  window.TopbarMinimalBarRoom = ({ layoutRect, onHeader }) => {
    // Read only on a shown page outside editing: a rect read on a parked page renders the very
    // subtree the parking skips, and while editing the content sits lower. A tile that cannot be
    // read keeps what was read last.
    const rooms = new WeakMap();   // item -> { left, right, need, under, free? }
    const waiting = new WeakSet(); // Deck tiles whose header is not drawn yet

    function tabRoom(surface, cs, tile, top) {
      const bar = surface.querySelector(':scope > .tabgroup-bar');
      const body = surface.querySelector(':scope > .tabgroup-body');
      if (!bar || !body) return null;
      const bs = getComputedStyle(bar);
      const k = drawn(surface);
      const border = px(cs.borderLeftWidth); // the top border's width once the strip stays up
      return {
        left: tile.margin + k * (border + px(cs.paddingLeft) + px(bs.marginLeft)),
        right: tile.width - tile.margin - k * (px(cs.borderRightWidth) + px(cs.paddingRight) + px(bs.marginRight)),
        need: k * (bar.scrollWidth + 1),
        under: layoutRect(body.getBoundingClientRect()).top - top - k * (px(cs.borderTopWidth) - border),
      };
    }

    // The Deck draws itself after the first pass: measure again once its header is there.
    function waitForHeader(surface) {
      if (waiting.has(surface)) return;
      waiting.add(surface);
      const seen = new MutationObserver(() => {
        if (!surface.querySelector('.deck-bar')) return;
        seen.disconnect();
        waiting.delete(surface);
        onHeader();
      });
      seen.observe(surface, { childList: true, subtree: true });
    }

    // Read from the sizes of its parts and never from where the header is: it may already be moved.
    function deckRoom(surface, tile) {
      const bar = surface.querySelector('.deck-bar');
      if (!bar) { waitForHeader(surface); return null; }
      const device = getComputedStyle(bar.parentElement);
      const k = drawn(surface);
      const gap = px(getComputedStyle(bar).columnGap);
      const parts = [...bar.children];
      const middle = parts.findIndex((el) => el.classList.contains('deck-spacer'));
      const text = bar.querySelector('.deck-crumb-text');
      const cut = text ? text.scrollWidth - text.clientWidth : 0; // how much of the name is hidden now
      const start = widths(parts.slice(0, middle).filter((el) => el.offsetWidth), gap) + cut;
      const end = widths(parts.slice(middle + 1).filter((el) => el.offsetWidth), gap);
      const name = (bar.querySelector('.deck-crumb')?.offsetWidth || 0) + cut;
      const left = tile.margin + k * px(device.paddingLeft);
      const right = tile.width - tile.margin - k * px(device.paddingRight);
      return {
        left, right,
        need: k * (start + end - Math.max(0, name - NAME_MIN)),
        under: tile.margin + k * (px(device.paddingTop) + bar.offsetHeight + px(device.rowGap)),
        free: { from: left + k * start, to: right - k * end },
      };
    }

    return function barRoom(item, surface, cs, tile, top, readable) {
      const deck = surface.classList.contains('deck-panel');
      if (!deck && !surface.classList.contains('tabgroup')) return null;
      if (!readable) return rooms.get(item) || null;
      const room = deck ? deckRoom(surface, tile) : tabRoom(surface, cs, tile, top);
      if (room) rooms.set(item, room);
      return room;
    };
  };
})();

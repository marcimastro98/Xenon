;((root, factory) => {
  'use strict';
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitAiParked = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  /* The note of where Bit's tiles went while Bit and the AI are switched off (settings.bitAiParked), as
   * the settings keep it: which tiles are Bit's, and the check that drops anything else. The server
   * normalizes it with this (server/settings/normalize-assistant.js), the page too once Bit's files are in;
   * the moves themselves are in bit-ai-layout.js, loaded after this file. */
  const BIT_TILES = Object.freeze(['chat', 'bit']);
  const MAX_PARKED = 16;
  const MAX_KEPT_JSON = 4096; // a group or a copy kept whole in the note
  const ID_RE = /^[a-z][a-z0-9]{0,23}(~[a-z0-9]{1,16})?$/;
  const GROUP_RE = /^[a-z0-9][a-z0-9-]{0,47}$/i;

  const baseOf = (id) => String(id).split('~')[0];
  const isBitTile = (id) => BIT_TILES.includes(baseOf(id));
  const cell = (n) => (Number.isInteger(n) ? Math.max(0, Math.min(400, n)) : 0);
  const kept = (value) => (value && typeof value === 'object' && !Array.isArray(value) && JSON.stringify(value).length <= MAX_KEPT_JSON ? JSON.parse(JSON.stringify(value)) : undefined);

  // Where a stand-in taken out of a tabbed tile goes back: that tile, its place there, and the tile
  // whole when taking it out left one tab alone.
  function normalizeFrom(from) {
    if (!from || typeof from.group !== 'string' || !GROUP_RE.test(from.group)) return undefined;
    const out = { group: from.group, at: Number.isInteger(from.at) ? Math.max(0, Math.min(MAX_PARKED, from.at)) : 0 };
    if (typeof from.alone === 'string' && ID_RE.test(from.alone)) out.alone = from.alone;
    const g = kept(from.g);
    if (g) out.g = g;
    return out;
  }

  /** The note of what was moved, as the settings keep it: anything else is dropped. */
  function normalizeParked(value) {
    if (!Array.isArray(value)) return [];
    const out = [];
    for (const e of value) {
      if (out.length >= MAX_PARKED) break;
      if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !ID_RE.test(e.id) || !isBitTile(e.id)) continue;
      const item = { id: e.id };
      if (typeof e.by === 'string' && ID_RE.test(e.by) && !isBitTile(e.by)) item.by = e.by;
      const was = item.by && kept(e.was);
      if (was) item.was = { x: cell(was.x), y: cell(was.y), w: cell(was.w), h: cell(was.h), page: typeof was.page === 'string' && GROUP_RE.test(was.page) ? was.page : '' };
      const from = item.by ? normalizeFrom(kept(e.from)) : undefined;
      if (from) item.from = from;
      if (typeof e.group === 'string' && GROUP_RE.test(e.group)) {
        item.group = e.group;
        item.at = Number.isInteger(e.at) ? Math.max(0, Math.min(MAX_PARKED, e.at)) : 0;
        item.active = e.active === true;
        if (typeof e.alone === 'string' && ID_RE.test(e.alone)) item.alone = e.alone;
        const g = kept(e.g);
        if (g) item.g = g;
      }
      const copy = kept(e.copy);
      if (copy?.id === e.id) item.copy = copy;
      out.push(item);
    }
    return out;
  }

  return Object.freeze({ BIT_TILES, baseOf, isBitTile, normalizeParked });
});

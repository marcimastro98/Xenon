'use strict';

// What the hexagons of a honeycomb page show. A page that has `comb: { faces: [...] }` is drawn as
// one; its tiles stay saved where they were, so turning it off gives the page back untouched.
// A face is one thing at a glance (`cpu`, `music`) or a whole tile by its icon (`tile:<id>`).
// Pure; the server cleans the saved page with the same function.
(() => {
  // The widgets each face reads for, the first one being what is added when the page has none.
  // The clock needs no widget.
  const FACES = Object.freeze({
    cpu: ['system'], gpu: ['system'], ram: ['system'],
    music: ['media'], clock: [], weather: ['weather'], timer: ['timer'],
    volume: ['audio'], lights: ['lighting'], agenda: ['agenda', 'calendar'],
    download: ['system'], upload: ['system'],
  });
  const IDS = Object.freeze(Object.keys(FACES));
  const ASKED = ['download', 'upload'];   // come only when named, never by themselves with their widget
  const MOST = 24;
  const TILE_RE = /^tile:[a-z0-9][a-z0-9~_-]{0,63}$/i;

  const known = (face) => Object.hasOwn(FACES, face) || TILE_RE.test(face);

  /** The saved honeycomb of a page, cleaned; null when the page is not one. */
  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.faces)) return null;
    return { faces: [...new Set(raw.faces.filter((face) => typeof face === 'string' && known(face)))].slice(0, MOST) };
  }

  const baseOf = (layout, id) => (layout.widgets?.[id] ? id : (layout.copies || []).find((c) => c.id === id)?.widget || id);

  /** Every widget on a page, in reading order: { member, widget, tile }, `tile` being the box that holds it. */
  function widgetsOn(layout, pageId) {
    const grouped = new Set(Object.values(layout.groups || {}).flatMap((g) => g?.members || []));
    const boxes = [
      ...Object.entries(layout.widgets || {}).filter(([id, w]) => w.visible && w.page === pageId && !grouped.has(id)).map(([id, w]) => ({ ...w, id, members: [id] })),
      ...(layout.copies || []).filter((c) => c.page === pageId && !grouped.has(c.id)).map((c) => ({ ...c, members: [c.id] })),
      ...Object.entries(layout.groups || {}).filter(([, g]) => g?.page === pageId).map(([id, g]) => ({ ...g, id })),
    ];
    boxes.sort((a, b) => (a.y || 0) - (b.y || 0) || (a.x || 0) - (b.x || 0));
    return boxes.flatMap((box) => box.members.map((member) => ({ member, widget: baseOf(layout, member), tile: box.id })));
  }

  const facesOf = ({ widget, member }) => {
    const own = IDS.filter((id) => FACES[id].includes(widget) && !ASKED.includes(id));
    return own.length ? own : ['tile:' + member];
  };

  function holderOf(face, widgets) {
    if (!face.startsWith('tile:')) return widgets.find((w) => FACES[face].includes(w.widget));
    const id = face.slice(5);
    const [, base = id, nth = 1] = /^(.+)~(\d{1,2})$/.exec(id) || [];   // a shared page's name (portable, below)
    return widgets.find((w) => w.member === id) || widgets.filter((w) => w.widget === base)[Number(nth) - 1];
  }

  /**
   * The hexagons a page draws: the saved ones whose widget is on it, then whatever else is on it.
   * So a widget added or removed in the usual way comes and goes here too.
   */
  function cells(layout, pageId) {
    const comb = layout.pages?.find((p) => p.id === pageId)?.comb;
    if (!comb) return [];
    const widgets = widgetsOn(layout, pageId);
    const out = [];
    const shown = new Set();
    const add = (face, holder) => {
      if (out.some((c) => c.face === face) || out.length >= MOST) return;
      out.push({ face, ...holder });
      if (holder) shown.add(holder.widget).add(holder.member);
    };
    for (const face of comb.faces) {
      const holder = holderOf(face, widgets);
      if (holder && face.startsWith('tile:')) add('tile:' + holder.member, holder);
      else if (holder || (FACES[face] && !FACES[face].length)) add(face, holder);
    }
    for (const w of widgets) {
      const faces = facesOf(w);
      const seen = faces[0].startsWith('tile:') ? shown.has(w.member) : shown.has(w.widget);
      if (!seen) for (const face of faces) add(face, w);
    }
    return out;
  }

  /**
   * A page's honeycomb as it travels in a share code: a tile by the widget it is and which one of
   * them ("custom", "custom~2"), not by this PC's ids.
   */
  function portable(page, layout) {
    const clean = normalize(page?.comb);
    if (!clean) return null;
    const widgets = widgetsOn(layout, page.id);
    const named = (face) => {
      const holder = face.startsWith('tile:') && holderOf(face, widgets);
      if (!holder) return face;
      const nth = widgets.filter((w) => w.widget === holder.widget).indexOf(holder) + 1;
      return 'tile:' + holder.widget + (nth > 1 ? '~' + nth : '');
    };
    return normalize({ faces: clean.faces.map(named).filter((face) => !face.startsWith('tile:') || holderOf(face, widgets)) });
  }

  const api = { FACES, IDS, MOST, normalize, widgetsOn, cells, portable };
  (typeof window === 'undefined' ? globalThis : window).CombFaces = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

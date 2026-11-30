;((root, factory) => {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const mod = factory(node ? require('./bit-ai-parked.js') : root.Xenon.bitAiParked);
  if (node) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitAiLayout = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, (note) => {
  'use strict';

  /* Where Bit's tiles go while Bit and the AI are switched off (settings.bitAi), and how they come back.
   * Switched off, a Bit tile (the chat, Bit's own tile, or a copy of one) leaves every tabbed tile, and
   * a tile of its own gives its place first to a tile waiting behind another tab on its page (on a new
   * install the Agenda, behind Playback), else to one that works with nothing set up.
   * What was moved is written down (settings.bitAiParked), so switched on again each one goes back where
   * it was. Pure: the page's switch runs it (server/js/bit-companion/bit-ai-switch.js); the note and its
   * check are in bit-ai-parked.js, loaded before this file. */

  // With nothing behind a tab: the first free one. The Agenda's own parts only when no Agenda shows them.
  const STAND_INS = Object.freeze(['agenda', 'weather', 'notes', 'tasks', 'timer', 'disk']);
  const AGENDA_PARTS = Object.freeze(['notes', 'tasks', 'timer', 'calendar']);
  const { BIT_TILES, baseOf, isBitTile, normalizeParked } = note;
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const rectOf = (t) => ({ x: t.x, y: t.y, w: t.w, h: t.h, page: t.page });
  function groupsOf(layout) {
    if (!layout.groups) layout.groups = {};
    return layout.groups;
  }
  function copiesOf(layout) {
    if (!Array.isArray(layout.copies)) layout.copies = [];
    return layout.copies;
  }
  const groupOf = (layout, id) => Object.keys(layout.groups || {}).find((gid) => (layout.groups[gid]?.members || []).includes(id)) || null;
  const copyOf = (layout, id) => (Array.isArray(layout.copies) ? layout.copies.find((c) => c?.id === id) : null) || null;

  // A tile taken off: a widget is hidden (its place stays in its own entry), a copy leaves the list
  // and is kept whole in the note.
  function takeOff(layout, id, entry) {
    if (layout.widgets[id]) { layout.widgets[id].visible = false; return; }
    const copy = copyOf(layout, id);
    if (!copy) return;
    entry.copy = clone(copy);
    layout.copies = layout.copies.filter((c) => c !== copy);
  }

  function taken(layout, id, used) {
    if (used.has(id) || !layout.widgets[id] || layout.widgets[id].visible !== false || groupOf(layout, id)) return true;
    return copiesOf(layout).some((c) => c && baseOf(c.id) === id);
  }

  // The first tile that can take a Bit tile's place on this layout, or '' when none is left.
  function standIn(layout, used) {
    const agendaShown = layout.widgets.agenda?.visible === true || !!groupOf(layout, 'agenda');
    return STAND_INS.find((id) => !taken(layout, id, used) && !(agendaShown && AGENDA_PARTS.includes(id))) || '';
  }

  // On a vertical screen a tile taking another's place takes its arranged place too.
  function portraitAs(layout, fromId, id) {
    const items = layout.portrait?.items;
    if (items?.[fromId]) items[id] = clone(items[fromId]);
  }

  // The last tab of a tabbed tile that went away: a tile of its own, where the tabbed tile was.
  function standAlone(layout, id, g, gid) {
    const tile = layout.widgets[id] || copyOf(layout, id);
    if (tile) Object.assign(tile, rectOf(g), layout.widgets[id] ? { visible: true } : {});
    portraitAs(layout, gid, id);
  }

  // A tile waiting behind another tab on this page: the person chose it already, so it gets the place.
  // Not from a tabbed tile with a Bit tile in it: that one changes too, and could not be put back.
  function behindTab(layout, page, used) {
    for (const [gid, g] of Object.entries(layout.groups || {})) {
      if (!g || g.page !== page || (g.members || []).some(isBitTile)) continue;
      const id = (g.members || []).find((m) => m !== g.active && !isBitTile(m) && layout.widgets[m] && !used.has(m));
      if (id) return { id, gid };
    }
    return null;
  }

  function takeOutOfTabs(layout, { id, gid }, entry) {
    const g = layout.groups[gid];
    entry.from = { group: gid, at: g.members.indexOf(id) };
    const rest = g.members.filter((m) => m !== id);
    if (rest.length >= 2) { g.members = rest; return; }
    Object.assign(entry.from, { alone: rest[0], g: clone(g) });
    delete layout.groups[gid];
    standAlone(layout, rest[0], g, gid);
  }

  // A stand-in takes `rect` (its own place noted, for when it goes).
  function putStandIn(layout, rect, fromId, used, entry) {
    const tab = behindTab(layout, rect.page, used);
    const id = tab ? tab.id : standIn(layout, used);
    if (!id) return;
    used.add(id);
    entry.by = id;
    entry.was = rectOf(layout.widgets[id]);
    if (tab) takeOutOfTabs(layout, tab, entry);
    Object.assign(layout.widgets[id], rect, { visible: true });
    portraitAs(layout, fromId, id);
  }

  // The stand-in goes, back to its own place, or behind its tab: Bit takes the place it held.
  function takeStandInAway(layout, entry) {
    Object.assign(layout.widgets[entry.by], entry.was?.page ? entry.was : {}, { visible: false });
    if (entry.from) backBehindTab(layout, entry.by, entry.from);
  }

  // Back in its tabbed tile; one that went away is made again around its last tab, where that is now.
  // With neither left, it stays hidden: the person took that tile away.
  function backBehindTab(layout, id, from) {
    const g = layout.groups?.[from.group];
    if (g) {
      if (!g.members.includes(id)) g.members.splice(Math.min(from.at, g.members.length), 0, id);
      Object.assign(layout.widgets[id], { visible: true, page: g.page });
      return;
    }
    const rect = from.g && standaloneRect(layout, from.alone);
    const members = rect ? (from.g.members || []).filter((m) => m === from.alone || m === id) : [];
    if (members.length < 2) return;
    const active = members.includes(from.g.active) ? from.g.active : members[0];
    groupsOf(layout)[from.group] = Object.assign(clone(from.g), rect, { id: from.group, members, active });
    layout.widgets[id].visible = true;
  }

  // A tabbed tile with Bit tiles: they leave it; left with one tab it is that tile alone, left with none
  // a stand-in takes its place.
  function parkGroup(layout, gid, used, parked) {
    const g = layout.groups[gid];
    if (!g) return; // made a tile of its own by a stand-in taken out of it
    const bits = (g.members || []).filter(isBitTile);
    if (!bits.length) return;
    const whole = clone(g);
    const rest = g.members.filter((m) => !isBitTile(m));
    const entries = bits.map((id) => ({ id, group: gid, at: g.members.indexOf(id), active: g.active === id }));
    entries.forEach((entry) => { takeOff(layout, entry.id, entry); });
    if (rest.length >= 2) {
      g.members = rest;
      if (!rest.includes(g.active)) g.active = rest[0];
    } else {
      delete layout.groups[gid];
      entries[0].g = whole;
      if (rest.length === 1) {
        entries[0].alone = rest[0];
        standAlone(layout, rest[0], g, gid);
      } else {
        putStandIn(layout, rectOf(g), gid, used, entries[0]);
      }
    }
    parked.push(...entries);
  }

  /** Takes Bit's tiles off a dashboard layout. Returns the new layout and the note of what moved. */
  function park(source) {
    const layout = clone(source || {});
    layout.widgets = layout.widgets || {};
    const parked = [];
    const used = new Set();
    for (const gid of Object.keys(groupsOf(layout))) parkGroup(layout, gid, used, parked);
    const alone = [
      ...BIT_TILES.filter((id) => layout.widgets[id]?.visible === true && !groupOf(layout, id)).map((id) => ({ id, t: layout.widgets[id] })),
      ...copiesOf(layout).filter((c) => c && isBitTile(c.id) && !groupOf(layout, c.id)).map((c) => ({ id: c.id, t: c })),
    ];
    alone.forEach(({ id, t }) => {
      const entry = { id };
      const rect = rectOf(t);
      takeOff(layout, id, entry);
      putStandIn(layout, rect, id, used, entry);
      parked.push(entry);
    });
    return { layout, parked };
  }

  // Whether a tile is on the layout now as a tile of its own, and where.
  function standaloneRect(layout, id) {
    if (!id || groupOf(layout, id)) return null;
    const w = layout.widgets[id];
    if (w) return w.visible === true ? rectOf(w) : null;
    const copy = copyOf(layout, id);
    return copy ? rectOf(copy) : null;
  }

  function isPlaced(layout, id) {
    return !!(groupOf(layout, id) || (layout.widgets[id] ? layout.widgets[id].visible === true : copyOf(layout, id)));
  }

  // A Bit tile back on the layout: at `rect` when given, else where it was.
  function putBack(layout, entry, rect) {
    if (layout.widgets[entry.id]) {
      Object.assign(layout.widgets[entry.id], rect || {}, { visible: true });
    } else if (entry.copy && !copyOf(layout, entry.id)) {
      copiesOf(layout).push(Object.assign(clone(entry.copy), rect || {}));
    }
  }

  // A tile of its own: back in its stand-in's place while that is still there.
  function unparkTile(layout, entry) {
    if (isPlaced(layout, entry.id)) return;
    const rect = entry.by ? standaloneRect(layout, entry.by) : null;
    if (rect) takeStandInAway(layout, entry);
    putBack(layout, entry, rect);
  }

  // A tab: back in its tabbed tile at its old index, or a tile of its own when that tile is gone.
  function rejoin(layout, entry) {
    const g = layout.groups?.[entry.group];
    if (!g || isPlaced(layout, entry.id)) { unparkTile(layout, { id: entry.id, copy: entry.copy }); return; }
    putBack(layout, entry, { page: g.page });
    g.members.splice(Math.min(entry.at, g.members.length), 0, entry.id);
    if (entry.active) g.active = entry.id;
  }

  // A tabbed tile that went away: made again where its last tab, or its stand-in, is now.
  function regroup(layout, entry, mates) {
    const anchor = entry.alone || entry.by;
    const rect = standaloneRect(layout, anchor);
    const free = !layout.groups?.[entry.group];
    if (!rect || !free) { mates.forEach((m) => { unparkTile(layout, { id: m.id, copy: m.copy }); }); return; }
    if (entry.by) takeStandInAway(layout, entry);
    const members = (entry.g.members || []).filter((m) => m === entry.alone || mates.some((e) => e.id === m));
    if (members.length < 2) { mates.forEach((m) => { putBack(layout, m, rect); }); return; } // a lone Bit tile takes the place
    mates.forEach((m) => { putBack(layout, m, { page: rect.page }); });
    const active = members.includes(entry.g.active) ? entry.g.active : members[0];
    groupsOf(layout)[entry.group] = Object.assign(clone(entry.g), rect, { id: entry.group, members, active });
  }

  /** Puts Bit's tiles back as the note says, on the layout as it is now. */
  // The note as moves: the Bit tiles taken out of one tabbed tile at once are one move.
  function movesOf(list) {
    const moves = [];
    for (const entry of list) {
      const last = moves[moves.length - 1];
      if (entry.group && !entry.g && last && last.head.group === entry.group) last.mates.push(entry);
      else moves.push({ head: entry, mates: [entry] });
    }
    return moves;
  }

  /** Puts Bit's tiles back as the note says, on the layout as it is now: the last move first, as an
   *  undo, since a later one may have taken a stand-in out of a tabbed tile an earlier one changed.
   *  Inside one move the tabs go back first to last, each at its old index. */
  function unpark(source, parked) {
    const layout = clone(source || {});
    layout.widgets = layout.widgets || {};
    const done = new Set();
    for (const { head, mates } of movesOf(normalizeParked(parked)).reverse()) {
      const left = mates.filter((e) => !done.has(e.id));
      left.forEach((e) => { done.add(e.id); });
      if (!left.length) continue;
      if (head.g) regroup(layout, head, left);
      else if (head.group) left.forEach((e) => { rejoin(layout, e); });
      else unparkTile(layout, head);
    }
    return layout;
  }

  return Object.freeze({ BIT_TILES, STAND_INS, isBitTile, normalizeParked, park, unpark });
});

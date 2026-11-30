'use strict';
// What the person's Bit wears now, one cell a place on its body (head, face, neck, back, feet, hands, its home),
// over the cards of its room (wardrobe.js): the item there drawn big, or an empty frame with a plus. What it is
// trying on shows in its place with a dashed frame, as the big Bit wears it. A tap on a place shows only that
// place's items; a tap again shows them all. Its look is in BitWardrobe.css; both come with the companion
// (companion.js loadSigns), so the rail draws the row once this file is in.
(() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const PLUS = ['..#..', '..#..', '#####', '..#..', '..#..'];

  /**
   * Pure: the places that have anything to wear, in the engine's order, each with what is on it now
   * (what is being tried on there first, else what it wears).
   * @param {{ it: { id: string, slot: string } }[]} entries the rail's items
   * @param {string[]} worn what it wears (ids)
   * @param {string[]} tried what it is trying on (ids)
   * @param {readonly string[]} order the engine's places (bitWardrobe.PLACES)
   * @returns {{ slot: string, it: object|null, trying: boolean }[]}
   */
  function places(entries, worn, tried, order) {
    const at = (ids, slot) => entries.find((e) => ids.includes(e.it.id) && e.it.slot === slot)?.it || null;
    return order.filter((slot) => entries.some((e) => e.it.slot === slot)).map((slot) => {
      const trying = at(tried, slot);
      return { slot, it: trying || at(worn, slot), trying: !!trying };
    });
  }

  function plus() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '-3 -3 11 11');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');
    PLUS.forEach((row, y) => { [...row].forEach((c, x) => {
      if (c !== '#') return;
      const r = document.createElementNS(SVG_NS, 'rect');
      for (const [k, v] of [['x', x], ['y', y], ['width', 1], ['height', 1], ['fill', 'currentColor']]) r.setAttribute(k, String(v));
      svg.append(r);
    }); });
    return svg;
  }

  function cell(p, o) {
    const b = makeEl('button', ['broom-place', !p.it && 'is-empty', p.trying && 'is-trying'].filter(Boolean).join(' '));
    b.type = 'button';
    b.dataset.place = p.slot;
    b.setAttribute('aria-pressed', String(o.current === p.slot));
    const word = o.say(`mybit_slot_${p.slot}`);
    const art = makeEl('span', 'broom-place-art');
    art.append(p.it ? o.art(p.it) : plus());
    b.append(art, makeEl('span', 'broom-place-word', word));
    const key = !p.it ? 'mybit_worn_none' : p.trying ? 'mybit_worn_trying' : 'mybit_worn_on';
    b.setAttribute('aria-label', o.say(key, { place: word, item: p.it ? o.name(p.it) : '' }));
    b.addEventListener('click', () => o.pick(o.current === p.slot ? null : p.slot), { signal: o.signal });
    return b;
  }

  /**
   * The row: its title, then a button a place.
   * @param {{ slot: string, it: object|null, trying: boolean }[]} list from `places`
   * @param {{ current: string|null, say: (key: string, vars?: object) => string, name: (it: object) => string,
   *   art: (it: object) => Element, signal: AbortSignal, pick: (slot: string|null) => void }} o
   */
  function row(list, o) {
    const box = makeEl('section', 'broom-worn');
    box.setAttribute('aria-label', o.say('mybit_worn'));
    const cells = makeEl('div', 'broom-places');
    cells.style.setProperty('--broom-places', String(list.length));
    cells.append(...list.map((p) => cell(p, o)));
    box.append(makeEl('h3', 'broom-worn-title', o.say('mybit_worn')), cells);
    return box;
  }

  /**
   * Puts the row first in the rail `box`, in place of the one there; none when no place has anything.
   * @param {Element} box the rail
   * @param {{ it: { id: string, slot: string } }[]} entries the rail's items
   * @param {{ worn: string[], tried: string[], order: readonly string[] } & Parameters<typeof row>[1]} o
   */
  function put(box, entries, o) {
    const list = places(entries, Array.isArray(o.worn) ? o.worn : [], o.tried, o.order);
    const fresh = list.length ? row(list, o) : null;
    const had = box.querySelector('.broom-worn');
    if (had && fresh) had.replaceWith(fresh);
    else if (fresh) box.prepend(fresh);
    else had?.remove();
  }

  window.BitWorn = { places, row, put };
})();

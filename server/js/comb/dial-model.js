'use strict';

// The arithmetic of a knob: a finger going round it adds and takes away, it never jumps to where it
// is, so a touch by mistake cannot send the volume to the top. And what each shape makes of a widget. Pure.
(() => {
  const TURN = 360;
  const clamp = (value) => Math.max(0, Math.min(100, value));

  /** Degrees clockwise from the top, for a point at dx, dy from the middle. */
  const angleOf = (dx, dy) => (Math.atan2(dx, -dy) * 180 / Math.PI + TURN) % TURN;

  /** The value, 0 to 100, after going from one angle to the other by the short way. */
  function turned(value, from, to) {
    const by = ((to - from + TURN * 1.5) % TURN) - TURN / 2;
    return clamp(value + by * 100 / TURN);
  }

  const KEYS = { ArrowUp: 2, ArrowRight: 2, ArrowDown: -2, ArrowLeft: -2, PageUp: 10, PageDown: -10, Home: -100, End: 100 };
  /** The value after a key, or null for a key that is not the knob's. */
  const pressed = (value, key) => (Object.hasOwn(KEYS, key) ? clamp(value + KEYS[key]) : null);

  // What a tile says large when it has one of these shapes, by its widget: a circle one thing, a diamond one
  // with a key in each point, triangles as many as fit side by side, two at least.
  const DIALS = Object.freeze({
    circle: { pieces: 'circles', faces: { audio: ['volume'], lighting: ['lights'], timer: ['timer'], media: ['music'], weather: ['weather'] } },
    triangles: { pieces: 'triangles', faces: { system: ['download', 'upload', 'cpu', 'gpu', 'ram'] } },
    diamond: { pieces: 'diamonds', faces: { media: ['music'] } },
  });
  const SIDE = 2 / Math.sqrt(3);   // the side of a triangle with equal sides, for a height of 1

  /** What the shape `preset` makes of `widget`, or null when it stays the widget it is. */
  function dialOf(preset, widget) {
    const dial = Object.hasOwn(DIALS, preset || '') ? DIALS[preset] : null;
    return dial && Object.hasOwn(dial.faces, widget) ? { pieces: dial.pieces, faces: dial.faces[widget] } : null;
  }

  /** How many of `count` triangles stand side by side in a box, as tall as it allows. */
  const across = (count, width, height) => Math.max(2, Math.min(count, Math.floor(2 * width / (height * SIDE) - 1)));

  const TURNS = Object.freeze(['volume', 'lights']);

  const api = { angleOf, turned, pressed, DIALS, dialOf, across, TURNS };
  (typeof window === 'undefined' ? globalThis : window).DialModel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

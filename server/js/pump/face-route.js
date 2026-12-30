'use strict';

// Which screen opened the face page (pump-face.html) and how: the program showing it and the
// screen's shape. Xenon's own addresses say both (?via=, ?shape=: iCUE's widget, Xenon's window
// for a screen it draws on over USB). NZXT CAM loads the bare address Xenon shows, with
// ?kraken=1 added, and tells the page its screen's shape on window.nzxt.v1 ("circle" or
// "square", NZXT's web integration: github.com/NZXTCorp/web-integrations-types). Without any of
// it, the page's own size decides. One owner for the face page and its tests.
((root, factory) => {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PumpFaceRoute = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  const SHAPES = Object.freeze(['round', 'square', 'wide']);
  const VIAS = Object.freeze(['icue', 'cam', 'monitor', 'direct', 'browser']);
  const NZXT_SHAPES = Object.freeze({ circle: 'round', square: 'square' });
  // A side this much longer than the other is a wide (or tall) screen.
  const WIDE = 1.15;
  // Round glass is always as wide as it is tall: a few pixels off, and it is a panel (iCUE's 5"
  // module standing up is 624x696, too near a square to be "wide", and not round).
  const ROUND_SLACK = 2;
  // The programs whose screens are round unless they say otherwise.
  const ROUND_BY_DEFAULT = Object.freeze(['icue', 'cam', 'direct']);

  function viaOf(query, nzxt) {
    const asked = query.get('via');
    if (VIAS.includes(asked)) return asked;
    return query.get('kraken') === '1' || nzxt ? 'cam' : 'browser';
  }

  function shapeOf(query, nzxt, via, w, h) {
    const asked = query.get('shape');
    if (SHAPES.includes(asked)) return asked;
    if (w > h * WIDE || h > w * WIDE) return 'wide';
    const told = nzxt && Object.hasOwn(NZXT_SHAPES, nzxt.shape) ? NZXT_SHAPES[nzxt.shape] : '';
    if (told) return told;
    return ROUND_BY_DEFAULT.includes(via) && Math.abs(w - h) <= ROUND_SLACK ? 'round' : 'square';
  }

  /**
   * @param {URLSearchParams} query the page's address
   * @param {unknown} nzxt window.nzxt.v1 when NZXT CAM set it
   * @param {number} w the page's width in CSS pixels
   * @param {number} h its height
   * @returns {{ via: string, shape: string }}
   */
  function route(query, nzxt, w, h) {
    const v1 = nzxt && typeof nzxt === 'object' ? /** @type {{ shape?: unknown }} */ (nzxt) : null;
    const via = viaOf(query, v1);
    return { via, shape: shapeOf(query, v1, via, w, h) };
  }

  return { SHAPES, VIAS, route };
});

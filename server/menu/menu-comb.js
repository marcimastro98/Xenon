'use strict';
// What the honeycomb on the screen shows, as rows of its own screen in the menu: one per hexagon.

const { IDS, FACES } = require('../js/comb/comb-faces.js');
const { k, run, choiceRow } = require('./menu-rows.js');

const NAMES = Object.freeze({ cpu: 'CPU', gpu: 'GPU', ram: 'RAM' });
const isComb = (w) => w.kind === 'tile' && w.widget === 'comb';

// The last hexagon stays: an empty honeycomb would be a widget nobody can find again.
function facesRow(id, w) {
  const items = IDS.map((face) => {
    const on = w.faces.includes(face);
    const act = (faces) => run({ type: 'layerMove', target: w.id, hexagons: (faces.length ? faces : w.faces).join(',') });
    return {
      kind: 'toggle', id: 'face-' + face, label: NAMES[face] ? { text: NAMES[face] } : k('comb_face_' + face), on,
      acts: { on: act(on ? w.faces : [...w.faces, face]), off: act(w.faces.filter((f) => f !== face)) },
    };
  });
  const pc = (item) => FACES[item.id.slice(5)][0] === 'system';
  return {
    kind: 'checks', id: id('faces'), label: k('xmenu_hud_parts'), hint: k('xmenu_parts_hint'),
    groups: [
      { id: 'pc', label: k('layout_widget_system'), items: items.filter(pc) },
      { id: 'day', label: k('comb_group_day'), items: items.filter((item) => !pc(item)) },
    ],
  };
}

// The ring of the volume and of the lights turns in a circle (js/comb/dial-knob.js), a diamond has keys in its points.
const piecesRow = (id, w) => choiceRow(id('pieces'), k('comb_pieces'), w.pieces || 'hexagons',
  ['hexagons', 'circles', 'triangles', 'diamonds'].map((v) => [v, k('comb_pieces_' + v)]),
  (v) => ({ type: 'layerMove', target: w.id, pieces: v }), k('comb_pieces_sub'));

module.exports = { isComb, facesRow, piecesRow };

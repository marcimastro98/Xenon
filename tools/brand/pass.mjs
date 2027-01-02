// The supporter pass as a picture, for the pages that do not run the app's own drawing
// (js/store-supporters/supporter-pass.js): the site and what is made from it. The Bit on its stage
// in the ticket's colours, with the classic Bit in the supporters' crown. Pure: build.mjs writes the file.
import { createRequire } from 'node:module';
import { CROWN } from '../app-shots/store-bit-scenes.mjs';

const require = createRequire(import.meta.url);
const bit = require('../../packages/core/src/bit.js');
const { lookOf } = require('../../packages/core/src/bit-look.js');
const { BIT_BOX } = require('../../server/js/store-supporters/supporter-pass.js');

// The ticket's own colours (server/components/SupporterPass/SupporterPass.css).
export const PASS = Object.freeze({ gold: '#ecbf5a', wall: '#1f1b14', light: '#2f2818', floor: '#5a4a26', edge: '#a08a52' });
// The last beat of the app's own pose: both arms up, a grin. Still, so no shadow of its own.
const POSE = bit.clip('pose');
const HAPPY = Object.freeze({ id: 'pass', tint: POSE.tint, frames: [{ ...POSE.frames.at(-1), noShadow: true }] });
const CLASSIC = Object.freeze({ palette: 'classic', pattern: 'plain', patternColor: 'shadow', tip: 'bulb', eyes: 'ink', cheeks: 'pink', shiny: false });

// The stage in Bit's own cells: its light, its floor, and where the Bit stands on it.
const STAGE = { w: 20, h: 20, floor: 17 };
// [x, y] of the glints on the wall around it: the first two are crosses of five cells, the others one cell.
const GLINTS = [[2, 4], [16, 2], [3, 10], [17, 8], [5, 1]];

const rect = (x, y, w, h, fill, o = 1) => ({ x, y, w, h, fill, o });

/** The empty stage, cell by cell, in paint order: its wall, the light, the glints and the floor. */
export function stageRects() {
  const out = [rect(0, 0, STAGE.w, STAGE.h, PASS.wall)];
  // The light opens a cell on each side every four rows, down to the floor.
  for (let half = 4, y = 0; y < STAGE.floor; half++, y += 4) out.push(rect(STAGE.w / 2 - half, y, half * 2, Math.min(4, STAGE.floor - y), PASS.light));
  GLINTS.forEach(([x, y], i) => {
    out.push(rect(x, y, 1, 1, PASS.gold));
    if (i < 2) out.push(rect(x - 1, y, 3, 1, PASS.gold, 0.5), rect(x, y - 1, 1, 3, PASS.gold, 0.5));
  });
  out.push(rect(0, STAGE.floor, STAGE.w, 1, PASS.edge), rect(0, STAGE.floor + 1, STAGE.w, STAGE.h - STAGE.floor - 1, PASS.floor));
  return out;
}

const drawn = (rects) => bit.paths(rects).map((p) => `<path d="${p.d}" fill="${p.fill}"${p.o < 1 ? ` opacity="${p.o}"` : ''}/>`).join('');

/** The stage with the Bit on it. Its feet stand on the floor, one cell in from the side. */
export function stageSvg({ px = 12 } = {}) {
  const [bx, by] = BIT_BOX;
  const { layers } = bit.renderFrame(HAPPY, 0, { look: lookOf(CLASSIC, { worn: [CROWN] }) });
  const figure = layers.map((l) => {
    const move = bit.transformAttr(l.transform);
    return `<g${move ? ` transform="${move}"` : ''}>${drawn(l.rects)}</g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${STAGE.w} ${STAGE.h}" width="${STAGE.w * px}" height="${STAGE.h * px}" shape-rendering="crispEdges">`
    + `${drawn(stageRects())}<g transform="translate(${1 - bx} ${1 - by})">${figure}</g></svg>\n`;
}

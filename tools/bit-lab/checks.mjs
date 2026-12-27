// The Bit Lab's rules for personal Bits, as pure checks: each returns a list
// of problems, empty when all is well. `node tools/bit-lab/cli.mjs check` and
// packages/core/test/bit-genome.test.mjs both run them.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const clips = require('../../packages/core/src/bit-clips.js');
const bit = require('../../packages/core/src/bit.js');
const G = require('../../packages/core/src/bit-genes.js');
const genome = require('../../packages/core/src/bit-genome.js');
const looks = require('../../packages/core/src/bit-look.js');
const color = require('../../packages/core/src/bit-color.js');
const wardrobe = require('../../packages/core/src/bit-wardrobe.js');
const cells = require('../../packages/core/src/bit-cells.js');

const FACE_CONTRAST = 4.5; // WCAG AA for the eyes and mouth on the body
const PIVOT = [6, 11];
const { STAGE } = bit;

/** Body and cream (under the face) keep the ink face and every eye colour readable. */
export function checkColours() {
  const problems = [];
  const eyes = G.EYES.map((e) => [e.id, e.L == null ? clips.INK : color.oklch(e.L, e.C, e.h)]);
  for (const p of [...genome.PALETTES, genome.palette('classic')]) {
    for (const [role, bg] of [['body', p.body], ['cream', p.cream]]) {
      for (const [id, eye] of eyes) {
        const c = color.contrast(eye, bg);
        if (c < FACE_CONTRAST) problems.push(`${p.id} ${role}: eyes ${id} ${c.toFixed(2)}:1`);
      }
    }
  }
  return problems;
}

/** Markings sit on the body, off the face unless cream, and no two are the same. */
export function checkPatterns() {
  const problems = [];
  const seen = new Set();
  for (const p of G.PATTERNS) {
    const cells = looks.unitCells(p.cells);
    const key = JSON.stringify(cells.map(String).sort());
    if (seen.has(key)) problems.push(`${p.id}: same cells as another pattern`);
    seen.add(key);
    for (const c of cells) {
      if (!looks.inBody(c)) problems.push(`${p.id}: ${c} is off the body`);
      if (p.role === 'mark' && looks.inFace(c)) problems.push(`${p.id}: ${c} covers the face`);
    }
    if (p.role !== 'none' && !cells.length) problems.push(`${p.id}: no cells`);
  }
  return problems;
}

function allTipCells() {
  return G.TIPS.flatMap((t) => looks.unitCells([...t.stem, ...t.light]));
}

/** Tips sit above the head, stay in rows -1..-2 and are all different. */
export function checkTips() {
  const problems = [];
  const seen = new Set();
  for (const t of G.TIPS) {
    const cells = looks.unitCells([...t.stem, ...t.light]);
    const key = JSON.stringify([t.stem, t.light]);
    if (seen.has(key)) problems.push(`${t.id}: same as another tip`);
    seen.add(key);
    if (!t.light.length) problems.push(`${t.id}: no light, so no mood`);
    for (const [x, y] of cells) if (y < -2 || y > -1 || x < 3 || x > 9) problems.push(`${t.id}: ${x},${y} outside the tip area`);
  }
  return problems;
}

function placed([x, y, w = 1, h = 1], f) {
  const sx = f.sx == null ? 1 : f.sx;
  const sy = f.sy == null ? 1 : f.sy;
  const xs = [x, x + w].map((v) => (f.dx || 0) + PIVOT[0] + sx * (v - PIVOT[0]));
  const ys = [y, y + h].map((v) => (f.dy || 0) + PIVOT[1] + sy * (v - PIVOT[1]));
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

function leaves(rects, f) {
  return rects.some((cell) => {
    const r = placed(cell, f);
    return r.x0 < STAGE.x - 0.01 || r.x1 > STAGE.x + STAGE.w + 0.01 || r.y0 < STAGE.y - 0.01;
  });
}

// How a frame moves an item of each place: a home and a prop never move, a ride only follows the
// body's moves, the rest go with the body, lifted by the highest ride (bit.js).
const RIDE_LIFT = 2;
const MOVED = {
  home: () => null,
  prop: () => null,
  ride: (f) => ({ dx: f.dx, dy: f.dy }),
};
const onRide = (f) => ({ ...f, dy: (f.dy || 0) - RIDE_LIFT });
const moverOf = (it) => MOVED[it.slot] || ((f) => f);

/** Ids of the clips in which these cells ([x, y, w, h]) would leave the stage. */
export function clipsLeaving(rects, clipList = bit.clips, move = (f) => f) {
  return clipList.filter((c) => c.frames.some((f) => { const at = move(f); return !!at && leaves(rects, at); })).map((c) => c.id);
}

/** Tips (part of every Bit) stay on stage in every frame of every clip. */
export function checkTipStage() {
  return clipsLeaving(allTipCells()).map((id) => `tips leave the stage in ${id}`);
}

/* An item may be set down in a clip with a big move (bit.js does it), but
 * never in a mood clip, and in at most a few clips overall. */
const MAX_SET_DOWN = 3;

const rectsOf = (it) => wardrobe.drawingOf(it).flatMap((part) => part.cells);

/** Every item keeps the wardrobe rules and shows in every mood pose. */
export function checkItems() {
  const problems = [];
  const ids = new Set();
  const moods = bit.clips.filter((c) => c.kind === 'mood');
  for (const it of wardrobe.ITEMS) {
    if (ids.has(it.id)) problems.push(`${it.id}: duplicate id`);
    ids.add(it.id);
    problems.push(...wardrobe.validate(it).map((e) => `${it.id}: ${e}`));
    const rects = rectsOf(it);
    for (const id of clipsLeaving(rects, moods, moverOf(it))) problems.push(`${it.id}: leaves the stage in mood ${id}`);
    if (wardrobe.SLOTS.includes(it.slot)) for (const id of clipsLeaving(rects, moods, onRide)) problems.push(`${it.id}: leaves the stage on a ride in mood ${id}`);
    const down = clipsLeaving(rects, bit.clips, moverOf(it));
    if (down.length > MAX_SET_DOWN) problems.push(`${it.id}: set down in ${down.length} clips (${down.join(', ')})`);
  }
  return problems;
}

/** With any hat on the antenna's light shows whole, on top of it in every mood: it is how a personal Bit
 *  tells how it feels. */
export function checkLight() {
  const problems = [];
  const moods = bit.clips.filter((c) => c.kind === 'mood');
  const mood = cells.hex(`rgb(${bit.rgb(bit.clip('idle').tint)})`);
  for (const it of wardrobe.ITEMS.filter((i) => i.slot === 'head')) {
    for (const tip of G.TIPS) {
      const look = looks.lookOf({ ...genome.decode('0000000000000000'), tip: tip.id }, { worn: [it] });
      const shown = [...cells.cells(bit.renderFrame('idle', 0, { look }).layers, cells.FINE).values()].filter((c) => c === mood).length;
      const whole = looks.unitCells(tip.light).length * cells.FINE ** 2;
      if (shown < whole) problems.push(`${it.id}: hides the light of the tip ${tip.id}`);
      const raised = looks.unitCells([...tip.stem, ...tip.light]).map(([x, y]) => [x, y - look.worn[0].raise]);
      for (const id of clipsLeaving(raised, moods)) problems.push(`${it.id}: lifts the tip ${tip.id} off the stage in mood ${id}`);
    }
  }
  return problems;
}

/** Items bit.js sets down, and in which clips: shown by the Lab, not an error. */
export function setDowns() {
  return wardrobe.ITEMS.map((it) => ({ id: it.id, clips: clipsLeaving(rectsOf(it), bit.clips, moverOf(it)) })).filter((x) => x.clips.length);
}

export function checkAll() {
  return [...checkColours(), ...checkPatterns(), ...checkTips(), ...checkTipStage(), ...checkItems(), ...checkLight()];
}

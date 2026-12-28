'use strict';
// What Bit does in the free week of a new install (store-supporters/welcome-sparks.js): how many times it answered,
// said back on the last day, and the one new creation the week holds. With the trial Sparks Bit makes one new widget,
// theme or background; the next one asks for the supporter pass. That one stays theirs, and changing it is free for
// the whole week. Bought Sparks and a pass never come through here.
//
// Kept on this PC only: a count, and which creation it was by the id or the name Bit gave it. The Sparks themselves
// are the hub's to count, so a deleted file wins somebody one more creation and nothing else.

const fsp = require('fs').promises;
const path = require('path');
const { writeFileAtomic } = require('../files/atomic-write.js');

const FILE = 'welcome-week.json';
const NAME_MAX = 60;
// The tools that make something new, and what of their arguments says which one it is.
const MAKES = Object.freeze({ create_widget: 'id', create_preset: 'name', create_dashboard_style: 'name', create_animated_background: 'name' });

const text = (v) => (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

/** @returns {Promise<{ asked: number, made: { key: string, name: string } | null }>} made.name: '' when it was given none */
async function read(dataDir) {
  let w = null;
  try { w = JSON.parse(await fsp.readFile(path.join(dataDir, FILE), 'utf8')); } catch { /* the week has just begun */ }
  const key = text(w?.made?.key);
  return { asked: Number.isSafeInteger(w?.asked) && w.asked > 0 ? w.asked : 0, made: key ? { key, name: text(w.made.name) } : null };
}

// One change at a time, on what the file says then: two chats can be open at once.
let last = Promise.resolve();
function inTurn(work) {
  const now = last.then(work);
  last = now.catch(() => {});
  return now;
}

async function note(dataDir, change) {
  const week = { ...await read(dataDir), ...change };
  await writeFileAtomic(path.join(dataDir, FILE), JSON.stringify(week))
    .catch((e) => console.warn(`welcome-trial: the free week could not be noted: ${e.message}`));
}

const OFFER = 'End with two [[...]] lines: see the pass (open_support_sheet when they tap it), change that one. ';
const called = (made) => (made.name ? `"${made.name}"` : 'one without a name');
const PIECES = 'Always give it a short name they will recognise. A look may take a style and a background: give both the same name and they count as one. ';

const refusal = (made) => ({
  fnResult: { ok: false, error: 'needs_pass', hint: `The free week's one creation is made: ${called(made)}. To change it, make it again or add a piece of the same look, ${made.name ? `call this with "${made.key}"` : `call ${made.key} again without a name`}. For something else, do not try another tool: tell them it comes with the supporter pass. ${OFFER}` },
  clientActions: [],
});

/**
 * One chat turn of the free week.
 * @param {string} dataDir
 * @param {{ trial?: () => Promise<boolean> }} [opts] trial: whether the trial's Sparks are still what pays: a code saved
 *   while Bit works ends the free week, and nothing is refused to who paid
 * @returns {Promise<{ note: string, run: (name: string, args: any, go: () => Promise<any>) => Promise<any>, answered: () => Promise<void> }>}
 *   note: what the AI is told with the turn; run: a tool call, or the refusal of a second creation; answered: Bit replied
 */
async function turn(dataDir, { trial = async () => true } = {}) {
  const { made } = await read(dataDir);
  const told = made
    ? `They are in their free week and its one new creation is made: ${called(made)}. Changing it is free. For anything else new, do not start: say in one friendly sentence that new creations come with the supporter pass and that this one stays theirs. ${OFFER}`
    : `They are in their free week, which holds one new creation (a widget, a theme or a background). ${PIECES}Once you have made it, say in half a sentence that it was the free one and that changing it stays free this week. `;

  async function create(name, args, go) {
    const week = await read(dataDir);
    // Without a name of its own it goes by the tool's: another one like it is that one made again.
    const own = text(args?.[MAKES[name]]);
    const key = own || name;
    if (week.made && week.made.key.toLowerCase() !== key.toLowerCase() && await trial()) return refusal(week.made);
    const out = await go();
    if (!week.made && out?.fnResult?.ok === true) await note(dataDir, { made: { key, name: text(out.fnResult.name || args?.name) || own } });
    return out;
  }

  const run = (name, args, go) => (Object.hasOwn(MAKES, name) ? inTurn(() => create(name, args, go)) : go());
  const answered = () => inTurn(async () => note(dataDir, { asked: (await read(dataDir)).asked + 1 }));

  return { note: told, run, answered };
}

module.exports = { FILE, MAKES, read, turn };

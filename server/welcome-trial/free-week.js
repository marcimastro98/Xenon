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

const text = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

/** @returns {Promise<{ asked: number, made: { key: string, name: string } | null }>} */
async function read(dataDir) {
  let w = null;
  try { w = JSON.parse(await fsp.readFile(path.join(dataDir, FILE), 'utf8')); } catch { /* the week has just begun */ }
  const key = text(w?.made?.key);
  return { asked: Number.isSafeInteger(w?.asked) && w.asked > 0 ? w.asked : 0, made: key ? { key, name: text(w.made.name) || key } : null };
}

const save = (dataDir, week) => writeFileAtomic(path.join(dataDir, FILE), JSON.stringify(week))
  .catch((e) => console.warn(`welcome-trial: the free week could not be noted: ${e.message}`));

const OFFER = 'End with two [[...]] lines: see the pass (open_support_sheet when they tap it), change that one. ';

/**
 * One chat turn of the free week.
 * @param {string} dataDir
 * @returns {Promise<{ note: string, run: (name: string, args: any, go: () => Promise<any>) => Promise<any>, answered: () => Promise<void> }>}
 *   note: what the AI is told with the turn; run: a tool call, or the refusal of a second creation; answered: Bit replied
 */
async function turn(dataDir) {
  const week = await read(dataDir);
  const note = week.made
    ? `They are in their free week and its one new creation is made: "${week.made.name}". Changing it is free. For anything else new, do not start: say in one friendly sentence that new creations come with the supporter pass and that this one stays theirs. ${OFFER}`
    : 'They are in their free week, which holds one new creation (a widget, a theme or a background). Once you have made it, say in half a sentence that it was the free one and that changing it stays free this week. ';

  async function run(name, args, go) {
    const key = Object.hasOwn(MAKES, name) ? text(args?.[MAKES[name]]) : '';
    if (!key) return go();
    const { made } = week;
    if (made && made.key.toLowerCase() !== key.toLowerCase()) {
      return { fnResult: { ok: false, error: 'needs_pass', hint: `The free week's one creation is made: "${made.name}". To change it or make it again, call this with "${made.key}". For something else, do not try another tool: tell them it comes with the supporter pass. ${OFFER}` }, clientActions: [] };
    }
    const out = await go();
    if (!made && out?.fnResult?.ok === true) {
      week.made = { key, name: text(out.fnResult.name || args.name) || key };
      await save(dataDir, week);
    }
    return out;
  }

  const answered = async () => { week.asked += 1; await save(dataDir, week); };

  return { note, run, answered };
}

module.exports = { FILE, MAKES, read, turn };

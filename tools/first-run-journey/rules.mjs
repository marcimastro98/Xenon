// The pure rules of the first-run journey (run.mjs): which writes the page may make on the
// copy, how the copy is pointed at the stand-in hub, and what a finished journey must show.
// Tests: server/test/first-run-journey-tool.test.mjs.
import { NAME } from './birth.mjs';

export const HUB_FILE = 'server/store-supporters/supporter-redeem.js';
const HUB_LINE = /^const HUB_BASE = 'https:\/\/[^']+';$/m;

/** The copy's hub address, rewritten to this PC. Throws unless exactly one line holds it. */
export function pointAtHub(text, port) {
  const found = text.match(new RegExp(HUB_LINE.source, 'gm')) || [];
  if (found.length !== 1) throw new Error(`HUB_BASE: ${found.length} lines found in ${HUB_FILE}, 1 expected: nothing starts`);
  return text.replace(HUB_LINE, `const HUB_BASE = 'https://127.0.0.1:${port}';`);
}

// The data-only writes a first run makes. Everything else that is not a GET is refused: a page
// on a copy has registered this PC's logon task before (POST /startup/auto-open).
const WRITES = new Set(['/settings', '/api/bit/hatch', '/api/bit/prefs', '/api/bit/name', '/api/usage/mark', '/actions/run', '/hints/seen', '/sdk/widgets/example', '/layers/host',
  '/api/remote-access/enable', '/api/remote-access/pair', '/api/remote-access/pair/cancel', '/api/remote-access/redeem']);

// With the invented hardware of fake-pc.cjs (--gear) the switches are really turned on, and Bit's card is read:
// every one of these is answered by the stand-in, none reaches a pump or a light.
const GEAR_WRITES = new Set(['/api/lighting/effects', '/api/lighting/animation', '/bit/messages/file', '/bit/messages/shown', '/bit/messages/read']);
const GEAR_ACTIONS = ['pumpDirect', 'pumpGet', 'pumpFace', 'pumpIcue'];

/** May this request go through to the copy at `base`? `gear`: the hardware is invented. */
export function mayPass({ method, url, body = '' }, base, gear = false) {
  if (method === 'GET') return true;
  let at;
  try { at = new URL(url); } catch { return false; }
  if (at.origin !== base || method !== 'POST' || !(WRITES.has(at.pathname) || (gear && GEAR_WRITES.has(at.pathname)))) return false;
  if (at.pathname !== '/actions/run') return true;
  try { return ['layerPlace', 'widgetOption', ...(gear ? GEAR_ACTIONS : [])].includes(JSON.parse(body).type); } catch { return false; }
}

const GAP_MS = 250; // longer than this between the question and the stage: the dashboard showed in between
const PLACE = 'topbar'; // beside the clock: nothing in the first run asks where it stands

/**
 * What is wrong with a finished journey; empty when it went as a new install should.
 * The question melts into Bit's birth on its stage, with nothing in between and nothing over it. A tap on its
 * computer hatches it, once (with the hub down it cannot: the stage says so and is closed); the talk keeps its
 * name and answers, and nothing opens by itself again (prefs.met, prefs.setup).
 * @param {{ stages: {name: string, open: string, want?: string}[], after: any, reload: any, handoff?: { gapMs: number|null, over: string[] }, posts: string[], hubCalls: string[], errors: string[] }} seen
 * @param {{ preset: string, mode: string, hubDown?: boolean, desk?: string, browser?: boolean }} asked
 */
export function problems(seen, asked) {
  const out = [];
  // "On a phone" keeps the dashboard's window as it was, whatever its last step answers (surface-picker.js choosePhone).
  // On a dashboard the widget they make goes on the desktop too (make.mjs): the PC then shows both.
  // A browser has no desktop to put it on, and keeps no mode.
  const mode = asked.browser ? '' : asked.mode === 'widgets' ? 'widgets' : 'both';
  for (const stage of seen.stages) {
    const want = stage.want || '';
    if (stage.open !== want) out.push(want ? `Bit's ${want} is not on screen at "${stage.name}"` : `Bit's ${stage.open} is open at "${stage.name}"`);
  }
  const gap = seen.handoff?.gapMs;
  const onPhone = asked.mode === 'phone' && asked.phone !== 'later'; // Bit's birth is on the other page
  if (gap == null && !onPhone && seen.stages.some((s) => s.want === 'birth')) out.push('the question never gave way to Bit\'s birth');
  else if (gap > GAP_MS) out.push(`the dashboard showed for ${gap} ms between the question and Bit's birth`);
  for (const what of seen.handoff?.over || []) out.push(`over Bit's birth: ${what}`);
  if (seen.handoff?.bare) out.push('the dashboard showed between Bit\'s birth and the widget step');
  for (const [when, state] of [['after', seen.after], ['reload', seen.reload]]) {
    if (!state) { out.push(`${when}: nothing was read`); continue; }
    if (state.firstRun) out.push(`${when}: the first run is on screen again`);
    if (state.usageMode !== mode) out.push(`${when}: usageMode is ${JSON.stringify(state.usageMode)}, not ${mode || 'unset'}`);
    out.push(...bitProblems(state.bit, asked).map((line) => `${when}: ${line}`));
  }
  for (const id of ['start.ask', 'start.how', 'start.what', 'start.mode.' + (asked.mode === 'phone' ? 'both' : asked.mode), 'start.preset.' + asked.preset]) {
    if (!seen.posts.some((p) => p.startsWith('/api/usage/mark') && p.includes(`"${id}"`))) out.push(`not counted: ${id}`);
  }
  const hatches = seen.hubCalls.filter((c) => c === 'POST /bit/hatch').length;
  const tapped = asked.hubDown ? 0 : 1;
  if (hatches !== tapped) out.push(`the hub was asked to hatch ${hatches} times, for ${tapped} tap`);
  for (const e of seen.errors) out.push('page error: ' + e);
  return out;
}

// What the engine keeps of Bit after its birth and talk.
function bitProblems(bit, asked) {
  if (!bit) return ['Bit was not read'];
  const out = [];
  if (bit.met !== true) out.push('that its birth opened is not remembered');
  if (asked.hubDown) {
    if (bit.hatched) out.push('the egg hatched with no hub');
    return out;
  }
  if (!bit.hatched) out.push('the egg did not hatch on its tap');
  if (bit.setup !== true) out.push('the talk is not marked done (prefs.setup)');
  if (bit.name !== NAME) out.push(`its name is ${JSON.stringify(bit.name)}, not ${NAME}`);
  if (asked.mode === 'widgets') return out; // no dashboard: its name is all it asks
  if (bit.place !== PLACE) out.push(`its place is ${JSON.stringify(bit.place)}, not ${PLACE}`);
  const desk = (asked.desk || 'yes') === 'yes' ? 'all' : 'off';
  if (bit.desk !== desk) out.push(`desk is ${JSON.stringify(bit.desk)} after "${asked.desk || 'yes'}"`);
  return out;
}

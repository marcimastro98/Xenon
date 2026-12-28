// The free week of a new install (server/welcome-trial/free-week.js): one new creation, then the pass; changing that
// one is free; the last day says what Bit did. The hub's Sparks stay the only money: nothing here gives any.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const freeWeek = require('../welcome-trial/free-week.js');
const { CREATION_TOOLS } = require('../store-supporters/credits-creation.js');

function dir(t) {
  const d = mkdtempSync(join(tmpdir(), 'xenon-free-week-'));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  return d;
}
const made = (fnResult) => async () => ({ fnResult, clientActions: [] });
const never = async () => assert.fail('it must not run');

test('one new creation is made and kept in mind; another one asks for the pass, in the same turn and after', async (t) => {
  const d = dir(t);
  const first = await freeWeek.turn(d);
  assert.match(first.note, /holds one new creation/);
  assert.equal((await first.run('create_widget', { id: 'coffee-clock' }, made({ ok: true, name: 'Coffee Clock' }))).fnResult.ok, true);
  const again = await first.run('create_widget', { id: 'tea-clock' }, never);
  assert.equal(again.fnResult.error, 'needs_pass');
  const later = await freeWeek.turn(d);
  assert.match(later.note, /"Coffee Clock"/);
  for (const [name, args] of [['create_widget', { id: 'tea-clock' }], ['create_preset', { kind: 'theme', name: 'Dusk' }], ['create_dashboard_style', { name: 'Dusk' }], ['create_animated_background', { name: 'Dusk' }]]) {
    const out = await later.run(name, args, never);
    assert.deepEqual([out.fnResult.error, out.clientActions], ['needs_pass', []], name);
    assert.match(out.fnResult.hint, /"Coffee Clock".*"coffee-clock".*supporter pass.*open_support_sheet/, name);
  }
});

test('changing that one is free, one that failed is not the one, and nothing else is touched', async (t) => {
  const d = dir(t);
  const turn = await freeWeek.turn(d);
  assert.equal((await turn.run('create_preset', { kind: 'theme', name: 'Dusk' }, made({ ok: false, error: 'invalid' }))).fnResult.ok, false);
  assert.equal((await freeWeek.read(d)).made, null);
  await turn.run('create_preset', { kind: 'theme', name: ' Night  Harbor ' }, made({ ok: true }));
  assert.deepEqual((await freeWeek.read(d)).made, { key: 'Night Harbor', name: 'Night Harbor' });
  const next = await freeWeek.turn(d);
  assert.equal((await next.run('create_preset', { kind: 'theme', name: 'night harbor' }, made({ ok: true, again: 1 }))).fnResult.again, 1);
  for (const name of ['configure_deck', 'set_lights', 'sdk_reference', 'my_widgets']) {
    assert.equal((await next.run(name, { name: 'x' }, made({ ok: true, ran: name }))).fnResult.ran, name);
  }
});

test('every tool that makes something new is one the creation model is called for', () => {
  for (const name of Object.keys(freeWeek.MAKES)) assert.ok(CREATION_TOOLS.has(name), name);
});

test('the answers are counted, and a broken file is a week that has just begun', async (t) => {
  const d = dir(t);
  for (let i = 0; i < 3; i++) await (await freeWeek.turn(d)).answered();
  assert.equal((await freeWeek.read(d)).asked, 3);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(d, freeWeek.FILE), 'utf8'))).sort(), ['asked', 'made'], 'no question is kept');
  for (const body of ['not json', 'null', '{"asked":-2,"made":7}', '{"made":{"key":{"a":1}}}', '{"asked":"many"}']) {
    writeFileSync(join(d, freeWeek.FILE), body);
    assert.deepEqual(await freeWeek.read(d), { asked: 0, made: null }, body);
  }
});

function page(state) {
  const ctx = {
    document: { addEventListener() {}, querySelectorAll: () => [] }, localStorage: { getItem: () => null, setItem() {} },
    t: (k) => `${k} {n} {name} {m}`, SparksStore: { MONTHLY: 300 }, XenonCredits: { state, onChange() {} }, Date, console,
  };
  ctx.window = ctx;
  vm.runInNewContext(readFileSync(new URL('../js/store-supporters/bit-trial-end.js', import.meta.url), 'utf8'), ctx);
  return ctx.BitTrialEnd;
}

test('the page knows the week: outside it, the creation waiting, the creation made', () => {
  const week = (state) => page(state).week();
  assert.equal(week({ status: 'ok', welcomeUntil: 0 }), '');
  assert.equal(week({ status: 'no_code', welcome: true }), 'free', 'the Sparks arrive with the first message');
  assert.equal(week({ status: 'ok', welcomeUntil: 9, week: { asked: 4, made: false, name: '' } }), 'free');
  assert.equal(week({ status: 'ok', welcomeUntil: 9, week: { asked: 4, made: true, name: '' } }), 'made');
  assert.equal(week({ status: 'no_code', trialEnded: true }), '');
});

test('the last day says what Bit did; before it, or with little to tell, the plain line', () => {
  const now = Date.UTC(2026, 11, 28);
  const end = (hours) => now / 1000 + hours * 3600;
  const line = (hours, week) => page({}).remindLine({ welcomeUntil: end(hours), week }, now);
  assert.equal(line(40, { asked: 14, name: 'Coffee Clock' }), 'bit_trial_remind_body 300 {name} {m}');
  assert.equal(line(20, { asked: 14, name: 'Coffee Clock' }), 'bit_trial_last_made 14 Coffee Clock 300');
  assert.equal(line(20, { asked: 14, name: '$& {m}' }), 'bit_trial_last_made 14 $& {m} 300', 'a name is written as it is');
  assert.equal(line(20, { asked: 5, name: '' }), 'bit_trial_last 5  300');
  assert.equal(line(20, { asked: 1, name: '' }), 'bit_trial_remind_body 300 {name} {m}');
  assert.equal(line(20, undefined), 'bit_trial_remind_body 300 {name} {m}');
});

test('the pass is offered to who used the week, never to somebody who has bought Sparks', () => {
  const offer = (state) => page(state).offer();
  assert.equal(offer({ status: 'ok', welcomeUntil: 0, balance: 0 }), null);
  assert.equal(offer({ status: 'no_code' }), null);
});

test('a code saved while Bit works ends the free week: nothing is refused to who paid', async (t) => {
  const d = dir(t);
  let trial = true;
  const turn = await freeWeek.turn(d, { trial: async () => trial });
  await turn.run('create_widget', { id: 'coffee-clock' }, made({ ok: true }));
  assert.equal((await turn.run('create_widget', { id: 'tea-clock' }, never)).fnResult.error, 'needs_pass');
  trial = false;
  assert.equal((await turn.run('create_widget', { id: 'tea-clock' }, made({ ok: true, ran: 1 }))).fnResult.ran, 1);
});

test('two chats open at once share one creation, and neither forgets what the other noted', async (t) => {
  const d = dir(t);
  const [a, b] = await Promise.all([freeWeek.turn(d), freeWeek.turn(d)]);
  const slow = async () => { await new Promise((r) => setTimeout(r, 5)); return { fnResult: { ok: true }, clientActions: [] }; };
  const out = await Promise.all([a.run('create_widget', { id: 'one' }, slow), b.run('create_widget', { id: 'two' }, slow)]);
  assert.deepEqual(out.map((o) => o.fnResult.ok), [true, false]);
  await Promise.all([a.answered(), b.answered()]);
  assert.deepEqual(await freeWeek.read(d), { asked: 2, made: { key: 'one', name: 'one' } });
});

test('a creation without a name still counts, and the pieces of one look go under one name', async (t) => {
  const d = dir(t);
  const turn = await freeWeek.turn(d);
  assert.match(turn.note, /Always give it a short name.*give both the same name/);
  await turn.run('create_animated_background', { code: 'x' }, made({ ok: true }));
  assert.deepEqual((await freeWeek.read(d)).made, { key: 'create_animated_background', name: '' }, "the tool's name is never shown as its name");
  assert.match((await freeWeek.turn(d)).note, /creation is made: one without a name\. /);
  assert.equal((await turn.run('create_dashboard_style', {}, never)).fnResult.error, 'needs_pass');
  const look = await freeWeek.turn(dir(t));
  await look.run('create_dashboard_style', { name: 'Night Harbor' }, made({ ok: true }));
  assert.equal((await look.run('create_animated_background', { name: 'Night Harbor' }, made({ ok: true }))).fnResult.ok, true);
});

// js/usage-marks/usage-marks.js: "Yes, I use it" is followed, in Bit's day-3 card, by what
// supporting Xenon brings: three things it gives, what it opens in a picture, the free week as the ticket, the price. It is the one
// ask of an install's life (js/store-supporters/support-card.js), so it is remembered as that one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rig, settle } from './checkin-rig.mjs';

const WEEK = 'T:trial_try_btn';
const JOIN = 'T:trial_support';
const STAYS_MS = 60000;

async function useful(opts) {
  const r = rig(opts);
  r.press('.bm-answer', 'Yes');
  await settle(); await settle();
  return r;
}

const onlyThanks = (r, why) => {
  assert.equal(r.document.querySelector('.bm-line').textContent, 'bm_noted', why + ': the thank-you as before');
  assert.equal(r.buttons('.bm-answer, .spass-ticket').length, 0, why);
};

test('"Yes, I use it" says what a supporter gets, with the free week first and the price', async () => {
  const r = await useful({ words: { support_sheet_either: '{year} a year or {month} a month' } });
  assert.equal(r.document.querySelector('.bm-title').textContent, 'bm_thanks');
  assert.equal(r.document.querySelector('.bm-line').textContent, 'T:checkin_week_lead');
  assert.deepEqual([...r.buttons('.bm-card .spass-facts li')].map((li) => li.textContent), ['T:pass_week_packs', 'T:pass_week_sparks', 'T:pass_week_ends'], 'what the free week gives, never the Sparks it does not have');
  assert.equal(r.buttons('.bm-card .pshow-pic.is-card').length, 1, 'and one thing it opens');
  const [week, join, ...more] = r.root().querySelector('.bm-answers').children;
  assert.equal(more.length, 0);
  assert.ok(week.classList.contains('spass-ticket') && week.classList.contains('is-week'), 'the free week is the ticket');
  assert.equal(week.querySelector('.spass-main').textContent, WEEK + 'T:trial_try_terms');
  assert.equal(join.className, 'bm-answer spass-key', 'joining is the quieter key');
  assert.equal(join.textContent, JOIN + '50\u00a0USD a year or 5\u00a0USD a month', 'the prices come from the one constant, the year first');
  assert.equal(r.root().getAttribute('aria-label'), 'bm_thanks', 'named after what it says now');
  assert.deepEqual(r.posts.find(([u]) => u === '/api/checkin/answer')[1], { reason: 'useful' }, 'the answer is still sent');
  assert.deepEqual(r.marks(), [], 'nothing new is counted');
});

test('it is the one ask of an install: remembered when shown, never made twice', async () => {
  const r = await useful();
  assert.equal(r.ask.times, 1, 'the ask after a month will not come');
  const asked = await useful({ support: { asked: true } });
  onlyThanks(asked, 'asked before');
  assert.equal(asked.ask.times, 0);
});

test('never to a supporter, to who had the free week, or when Xenon cannot tell', async () => {
  for (const [support, why] of [
    [{ saved: true }, 'a supporter'],
    [{ saved: null }, 'the engine did not say'],
    [{ week: false }, 'the free week was used'],
    [{ known: false }, 'the stored settings are not in yet'],
    [{ sheet: false }, 'a page without the sheet'],
  ]) {
    const r = await useful({ support });
    onlyThanks(r, why);
    assert.equal(r.ask.times, 0, why + ': nothing to remember');
  }
  for (const [opts, why] of [[{ remote: true }, 'a phone'], [{ dashboard: false }, 'the alerts window']]) onlyThanks(await useful(opts), why);
});

test('each key closes the card and opens its own sheet; "Not now" opens nothing', async () => {
  for (const [sel, text, opened] of [['.spass-ticket', WEEK, ['week:checkin']], ['.bm-answer', JOIN, ['sheet:checkin']], ['.bm-quiet', 'bm_not_now', []]]) {
    const r = await useful();
    r.press(sel, text);
    assert.deepEqual(r.opened, opened);
    assert.equal(r.root(), null, 'the card is gone');
    assert.equal(r.done.length, 1);
  }
});

test('left alone it goes after a minute, but not from under a pointer', async () => {
  const r = await useful();
  let over = true;
  r.root().matches = () => over;
  const minute = () => r.timers.filter((t) => t.ms === STAYS_MS);
  assert.equal(minute().length, 1);
  minute()[0].fn();
  assert.ok(r.root(), 'somebody is on it');
  over = false;
  minute()[1].fn();
  assert.equal(r.root(), null);
  assert.equal(r.done.length, 1);
});

test('a thank-you already gone is not brought back', async () => {
  const r = rig();
  r.press('.bm-answer', 'Yes');
  r.root().remove();
  await settle(); await settle();
  assert.equal(r.root(), null);
  assert.equal(r.ask.times, 0, 'not shown, so not remembered');
});

// An install that lost Bit on its first start gets it back, once (store-supporters/welcome-lost.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { giveBack } = require('../store-supporters/welcome-lost.js');
const welcome = require('../store-supporters/welcome-sparks.js');

const LOST = { rev: 4, aiProvider: 'gemini', xenonModel: 'sonnet', geminiApiKey: '', usageStats: false, versionPing: false, catalogStats: false, theme: 'mine' };

async function pc(settings, { pending = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'xenon-lost-'));
  if (pending) await welcome.markPending(dir);
  const at = { settings, writes: 0 };
  const hands = { lock: (fn) => fn(), read: async () => at.settings, write: async (next) => { at.writes += 1; at.settings = next; } };
  return { at, dir, run: () => giveBack(dir, hands) };
}

test('Bit comes back on the model its Sparks can pay for; the rest stays, counts off included', async () => {
  const p = await pc(LOST);
  assert.equal(await p.run(), true);
  assert.deepEqual(p.at.settings, { ...LOST, rev: 5, aiProvider: 'xenon', xenonModel: 'haiku' });
  assert.equal(await welcome.available(p.dir), true, 'its welcome Sparks still wait for the first message');
});

test('once: Gemini picked afterwards stays', async () => {
  const p = await pc(LOST);
  await p.run();
  p.at.settings = LOST;
  assert.equal(await p.run(), false);
  assert.equal(p.at.writes, 1);
});

test('nobody else is touched', async () => {
  for (const [why, settings] of Object.entries({
    'a key of their own': { ...LOST, geminiApiKey: 'k' }, 'another assistant': { ...LOST, aiProvider: 'ollama' },
    'the counts on: the settings were not lost': { ...LOST, usageStats: true }, 'no settings yet': null,
  })) {
    const p = await pc(settings);
    assert.equal(await p.run(), false, why);
    assert.equal(p.at.writes, 0, why);
  }
  const used = await pc(LOST, { pending: false });
  assert.equal(await used.run(), false, 'the welcome was used, or never there');
});

test('the marker keeps its place when it cannot be read as one', async () => {
  const p = await pc(LOST);
  writeFileSync(join(p.dir, welcome.MARKER_FILE), '{');
  assert.equal(await p.run(), false);
  assert.equal(readFileSync(join(p.dir, welcome.MARKER_FILE), 'utf8'), '{');
});

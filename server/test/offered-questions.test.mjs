// The questions Xenon offers to ask Bit (server/ai/offered-questions.js): the AI is told how to answer them on that
// turn only, with tools that exist, and a phone is never promised a game started on the PC.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { engineSource } from './engine-source.mjs';

const require = createRequire(import.meta.url);
const { NOTES, noteOf } = require('../ai/offered-questions.js');
const { GROUPS } = require('../ai/ai-tool-groups.js');
const { aiFunctions } = require('../capabilities/index.js');

test('only an id of the list says anything', () => {
  assert.match(noteOf('roast_pc'), /^The user tapped a question Xenon offered\. Roast their PC\..* $/);
  for (const odd of ['', undefined, null, 'nope', 'constructor', '__proto__', 7, ['roast_pc']]) assert.equal(noteOf(odd), '');
});

test('on a paired phone no note offers to start a game on the PC', () => {
  assert.match(noteOf('tonight'), /launchSteamGame/);
  for (const id of Object.keys(NOTES)) assert.doesNotMatch(noteOf(id, true), /launchSteamGame|start it/, id);
  assert.match(noteOf('tonight', true), /cannot start a game/);
});

test('every tool and group a note names is one the AI has', () => {
  const engine = engineSource();
  const has = new Set([...engine.matchAll(/name: '([a-z_0-9]+)',\s*description:/g)].map((m) => m[1]).concat(aiFunctions({}).map((f) => f.name)));
  for (const [id, note] of Object.entries(NOTES)) {
    for (const [, name] of note.matchAll(/\b([a-z]+(?:_[a-z]+)+)\b/g)) assert.ok(has.has(name) || Object.hasOwn(GROUPS, name), `${id}: ${name}`);
  }
});

test('it rides beside the time of day, never inside the person\'s words', () => {
  const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(server, /const SYS_NOW = `Current date and time: .*\$\{require\('\.\/ai\/offered-questions\.js'\)\.noteOf\(aiBody\.offered, isRemote\)\}`;/);
  const send = readFileSync(new URL('../js/ai/send-message.js', import.meta.url), 'utf8');
  assert.match(send, /\.\.\.\(offered \? \{ offered \} : \{\}\),/);
});

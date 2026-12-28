// Bit talks, has a face and a name, so everyone must be able to tell that an AI answers.
//
// The rules these tests hold:
//  - it is written where the answers appear, in the reader's own language;
//  - whatever AI answers is told not to pass for a person, nor for something that feels;
//  - someone who may hurt themselves is sent to people who can help, before anything else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';
import { engineSource } from './engine-source.mjs';
import { APP_LANGS, appStrings } from './i18n-source.mjs';

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const { sliceTile } = require('../layers/layer-page.js');
const { WHO_ANSWERS, HONEST_AI } = require('../ai/who-answers.js');

test('the chat, the voice view and the game card say an AI answers', () => {
  const html = read('../index.html');
  for (const [what, id] of [['the chat', '#media-pane-chat'], ['the voice view', '#ai-overlay'], ['the game card', '#gc-overlay']]) {
    const part = sliceTile(html, id);
    assert.ok(part, id);
    assert.equal(part.split('data-i18n="ai_not_person"').length, 2, `${what} says it once`);
  }
});

test('the notice stays while Bit listens, thinks and talks', () => {
  const voice = sliceTile(read('../index.html'), '#ai-overlay');
  // The hint is rewritten at every state (ai-voice.js): the notice is a line of its own.
  assert.match(voice, /<div class="ai-voice-hint" id="ai-voice-hint"><\/div>\s*<div class="ai-voice-note" data-i18n="ai_not_person">/);
});

test('every language says it, and tells the under-18s to ask first, in its own words', () => {
  for (const key of ['ai_not_person', 'xai_provider_hint', 'settings_ai_memory_hint']) {
    const said = APP_LANGS.map((lang) => appStrings()[lang][key]);
    assert.ok(said.every(Boolean), key);
    assert.equal(new Set(said).size, APP_LANGS.length, `${key}: a language reads in another one's words`);
  }
  for (const lang of APP_LANGS) assert.match(appStrings()[lang].xai_provider_hint, /18|minor|mineur|menor/, lang);
});

test('every AI that holds a conversation is told the same about itself', () => {
  const src = engineSource();
  assert.match(src, /const SYS_BASE = SYS_NOW \+\s*WHO_ANSWERS \+ HONEST_AI \+/, 'the chat');
  const { _buildLiveSystemInstruction } = require('../ai/live-system-instruction.js');
  assert.ok(_buildLiveSystemInstruction({ langName: 'Italian', summary: '' }).includes(HONEST_AI), 'the live voice');
  assert.match(engineSource('server/ai/routes-memory.js'), /const sysText = [^\n]*' \+ HONEST_AI;/, 'the game card');
});

test('what it is told: a program, no feelings, and people who can help', () => {
  assert.match(WHO_ANSWERS, /AI assistant/);
  assert.match(HONEST_AI, /You are an AI program and say so plainly when asked/);
  assert.match(HONEST_AI, /never claim or hint that you are a person, that you are alive, or that you feel things/);
  assert.match(HONEST_AI, /local emergency number[^.]*findahelpline\.com/);
  assert.doesNotMatch(HONEST_AI, /\b\d{3}\b/, 'a number would be wrong in most countries');
});

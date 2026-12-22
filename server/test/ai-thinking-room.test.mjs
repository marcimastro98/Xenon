// A model that thinks before it answers spends the thinking out of the same
// output limit, so a request sized for its answer alone comes back cut: a lyrics
// translation stopped halfway through its JSON on Haiku (10 Nov 2026). On the
// user's own Claude or OpenAI key, a model that thinks by default gets room on
// top and, for the small helpers, a low effort; an older model is sent as before,
// since it does not think by default and refuses the effort setting.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const A = require('../ai/ai-anthropic.js');
const O = require('../ai/ai-openai.js');

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function capture(reply) {
  const bodies = [];
  globalThis.fetch = async (_url, init) => {
    bodies.push(JSON.parse(init.body));
    return { ok: true, status: 200, text: async () => JSON.stringify(reply) };
  };
  return bodies;
}

const claudeReply = { content: [{ type: 'text', text: ' ok ' }], stop_reason: 'end_turn', usage: { input_tokens: 5, output_tokens: 7 } };
const openaiReply = { choices: [{ message: { role: 'assistant', content: ' ok ' } }], usage: { total_tokens: 12, prompt_tokens: 5, completion_tokens: 7 } };

const askClaude = (model, maxTokens) => A.oneShot({ apiKey: 'sk-test', model, systemText: 's', userText: 'u', maxTokens });
const askOpenai = (model, maxTokens) => O.oneShot({ apiKey: 'sk-test', model, systemText: 's', userText: 'u', maxTokens });

test('a Claude 5 helper runs at low effort with room for its thinking', async () => {
  const bodies = capture(claudeReply);
  for (const model of ['claude-haiku-5-5', 'claude-sonnet-5', 'claude-opus-5-5']) {
    assert.equal(await askClaude(model, 1206), 'ok');
    const b = bodies.at(-1);
    assert.deepEqual(b.output_config, { effort: 'low' }, model);
    assert.ok(b.max_tokens >= 1206 + 2048, model + ' ' + b.max_tokens);
  }
});

test('an older Claude helper is sent as before: no effort, the answer length alone', async () => {
  const bodies = capture(claudeReply);
  for (const model of ['claude-haiku-4-5', 'claude-opus-4-5', 'claude-sonnet-4-6', 'claude-3-5-haiku-20241022']) {
    await askClaude(model, 400);
    const b = bodies.at(-1);
    assert.equal(b.output_config, undefined, model);
    assert.equal(b.max_tokens, 400, model);
  }
});

test('a chat round on the user\'s Claude key leaves room for a Claude 5 model to think', async () => {
  const bodies = capture(claudeReply);
  const turn = (model) => A.chat({ apiKey: 'sk-test', model, geminiTools: [], history: [{ role: 'user', parts: [{ text: 'hi' }] }], systemText: 's', executeTool: async () => ({ fnResult: {}, clientActions: [] }) });
  await turn('claude-sonnet-5-5');
  assert.ok(bodies.at(-1).max_tokens >= 2048 + 4096, String(bodies.at(-1).max_tokens));
  await turn('claude-sonnet-4-6');
  assert.equal(bodies.at(-1).max_tokens, 2048, 'an older model keeps the plain length');
});

test('a turn whose tools change drops the stale thinking on a model that refuses it, and only there', async () => {
  const thought = { type: 'thinking', thinking: '', signature: 'sig' };
  const turn = async (model) => {
    const sent = [];
    const replies = [
      { stop_reason: 'tool_use', content: [thought, { type: 'tool_use', id: 't1', name: 'use_tools', input: {} }] },
      claudeReply,
    ];
    globalThis.fetch = async (_url, init) => {
      sent.push({ body: JSON.parse(init.body), beta: init.headers['anthropic-beta'] });
      return { ok: true, status: 200, text: async () => JSON.stringify(replies.shift()) };
    };
    const tool = (name) => ({ name, description: name, parameters: { type: 'OBJECT', properties: {} } });
    const geminiTools = [tool('use_tools')];
    await A.chat({
      apiKey: 'sk-test', model, geminiTools, history: [{ role: 'user', parts: [{ text: 'hi' }] }], systemText: 's',
      executeTool: async () => { geminiTools.push(tool('run_benchmark')); return { fnResult: {}, clientActions: [] }; },
    });
    assert.equal(sent.length, 2, model);
    assert.notDeepEqual(sent[1].body.tools, sent[0].body.tools, 'the group came in mid-turn');
    assert.deepEqual(sent[1].body.messages[1].content[0], thought, 'the thinking goes back untouched');
    return sent;
  };
  for (const model of ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5', 'claude-fable-5-2', 'claude-opus-6']) {
    for (const { body, beta } of await turn(model)) {
      assert.deepEqual(body.thinking, { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } }, model);
      assert.equal(beta, 'thinking-binding-controls-2026-08-01', model);
    }
  }
  for (const model of ['claude-sonnet-5', 'claude-opus-5-20260724', 'claude-fable-5', 'claude-opus-4-8', 'claude-haiku-4-5-20251001']) {
    for (const { body, beta } of await turn(model)) {
      assert.equal(body.thinking, undefined, model);
      assert.equal(beta, undefined, model);
    }
  }
});

test('an answer Claude\'s safety check stopped is an error with a name, never half a sentence', async () => {
  capture({ content: [{ type: 'text', text: 'Sure, first' }], stop_reason: 'refusal', usage: { input_tokens: 5, output_tokens: 3 } });
  await assert.rejects(
    A.chat({ apiKey: 'sk-test', model: 'claude-opus-5-6', geminiTools: [], history: [{ role: 'user', parts: [{ text: 'hi' }] }], systemText: 's', executeTool: async () => ({ fnResult: {}, clientActions: [] }) }),
    { message: 'ai_refused', code: 'refused' },
  );
});

test('an OpenAI helper names its limit the way every model accepts, with room on a reasoning model', async () => {
  const bodies = capture(openaiReply);
  for (const model of ['gpt-5-mini', 'gpt-5.1', 'o4-mini']) {
    assert.equal(await askOpenai(model, 1206), 'ok');
    const b = bodies.at(-1);
    assert.equal(b.max_tokens, undefined, model + ': refused by reasoning models');
    assert.ok(b.max_completion_tokens >= 1206 + 2048, model);
    assert.equal(b.reasoning_effort, 'low', model);
  }
  for (const model of ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-5-chat-latest']) {
    await askOpenai(model, 400);
    const b = bodies.at(-1);
    assert.equal(b.max_completion_tokens, 400, model);
    assert.equal(b.reasoning_effort, undefined, model + ': a chat model refuses a reasoning setting');
  }
});

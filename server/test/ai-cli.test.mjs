// Xenon AI through the user's own subscription: Claude Code and Codex.
//
// The rules these tests hold (see the header of ai-cli.js for why):
//  - the official program is run as published, with documented flags; no
//    credential is ever read or forwarded;
//  - no shell, the prompt travels on stdin, a model name can never be a flag;
//  - none of the program's own tools: Claude Code with `--tools ""`, Codex with
//    its shell switched off. Xenon's tools arrive over MCP instead, through a
//    bridge whose token lives for one turn;
//  - no API key by accident: the key variables never reach the child;
//  - background features never spend the subscription, except lyrics
//    translation: a supporter's opt-in, capped, on the plan's small model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { readFileSync } from './browser-source.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { appStringsSource } from './i18n-source.mjs';
import { declarationSource, engineSource } from './engine-source.mjs';

const require = createRequire(import.meta.url);
const cli = require('../ai/ai-cli.js');
const aiLocal = require('../ai/ai-local.js');
const I = cli._internal;
// CRLF on a Windows checkout: the source slices below look for LF only.
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// ── providers and models ──────────────────────────────────────────────────

test('the three subscription providers are real provider ids, nothing else is', () => {
  for (const p of ['claudecode', 'codex', 'antigravity']) {
    assert.equal(cli.isCliProvider(p), true);
    assert.equal(aiLocal.sanitizeProvider(p), p);
  }
  for (const p of ['anthropic', 'openai', 'gemini', 'ollama', 'claude', '', null]) assert.equal(cli.isCliProvider(p), false);
  assert.equal(aiLocal.sanitizeProvider('evil'), 'gemini');
});

test('a model is "default" or a name that can never be read as a flag', () => {
  for (const ok of ['opus', 'sonnet[1m]', 'claude-fable-5', 'gpt-5.6-sol', 'gpt-6-astra']) assert.equal(cli.sanitizeModel(ok), ok);
  for (const bad of ['', null, undefined, 'default', '-p', '--dangerously-skip-permissions', 'a b', 'x;rm', 'x'.repeat(65)]) {
    assert.equal(cli.sanitizeModel(bad), 'default', JSON.stringify(bad));
  }
});

test('the Settings copy of the model rule agrees with the server one', () => {
  const src = read('../js/settings/settings.js');
  const at = src.indexOf('function normalizeCliModel(');
  const fn = new Function(src.slice(at, src.indexOf('\n}\n', at) + 2) + '\nreturn normalizeCliModel;')();
  for (const v of ['opus', 'sonnet[1m]', 'gpt-5.5', '', 'default', '-p', '--x', 'a b', 'x'.repeat(64), 'x'.repeat(65), null]) {
    assert.equal(fn(v), cli.sanitizeModel(v), JSON.stringify(v));
  }
});

test("Codex's picker is its own catalog, the models it lists and nothing hidden", () => {
  const out = JSON.stringify({ models: [
    { slug: 'gpt-6-astra', display_name: 'GPT-6-Astra', visibility: 'list' },
    { slug: 'gpt-5.5', display_name: 'GPT-5.5', visibility: 'list' },
    { slug: 'codex-auto-review', display_name: 'Codex Auto Review', visibility: 'hide' },
    { slug: '--evil', display_name: 'x', visibility: 'list' },
  ] });
  assert.deepEqual(I.parseCodexModels(out), [{ id: 'gpt-6-astra', label: 'GPT-6-Astra', light: false }, { id: 'gpt-5.5', label: 'GPT-5.5', light: false }]);
  assert.deepEqual(I.parseCodexModels('not json'), []);
});

test("Codex's small model is found by what Codex says about it, not by its name", () => {
  const out = JSON.stringify({ models: [
    { slug: 'gpt-6-luna', display_name: 'GPT-6-Luna', visibility: 'list', description: 'Fast and affordable model for easier tasks.' },
    { slug: 'gpt-5.6-terra', display_name: 'GPT-5.6-Terra', visibility: 'list', description: 'Older balanced model for straightforward work.' },
  ] });
  assert.deepEqual(I.parseCodexModels(out).map((m) => m.light), [true, false]);
});

test('a plan run reports what it used, input and output', () => {
  const claude = I.parseClaude({ stdout: JSON.stringify({ type: 'result', subtype: 'success', result: 'ok', usage: { input_tokens: 10, cache_read_input_tokens: 1000, cache_creation_input_tokens: 5, output_tokens: 40 } }) });
  assert.deepEqual(claude.usage, { input: 1015, output: 40 });
  const codex = I.parseCodex({ stdout: [
    JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'ok' } }),
    JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 13000, cached_input_tokens: 12000, output_tokens: 61 } }),
  ].join('\n') });
  assert.deepEqual(codex.usage, { input: 13000, output: 61 });
});

test('low effort reaches Codex as a config key, and only when asked', () => {
  const low = I.codexArgs('', 'gpt-6-luna', '/tmp/x', new Set(), '', [], 'low');
  assert.ok(low.includes('model_reasoning_effort="low"'));
  assert.equal(low[low.length - 1], '-');
  assert.ok(!I.codexArgs('', 'gpt-6-luna', '/tmp/x', new Set()).some((x) => x.startsWith('model_reasoning_effort')));
});

// ── signed in or not ──────────────────────────────────────────────────────

test("Claude Code's status is read from its own JSON", () => {
  assert.deepEqual(I.parseClaudeAuth('{"loggedIn":true,"authMethod":"oauth_token"}'), { loggedIn: true, method: 'oauth_token' });
  assert.deepEqual(I.parseClaudeAuth('{"loggedIn":false}'), { loggedIn: false, method: '' });
  assert.deepEqual(I.parseClaudeAuth('garbage'), { loggedIn: null, method: '' }, 'unknown is not "no"');
});

test("Codex's status is read from its words, because it exits 0 either way", () => {
  assert.deepEqual(I.parseCodexLogin({ stdout: 'Not logged in\n' }), { loggedIn: false, method: '' });
  assert.deepEqual(I.parseCodexLogin({ stdout: 'Logged in using ChatGPT\n' }), { loggedIn: true, method: 'chatgpt' });
  assert.deepEqual(I.parseCodexLogin({ stderr: 'Logged in using an API key - sk-...\n' }), { loggedIn: true, method: 'apikey' });
  assert.deepEqual(I.parseCodexLogin({ stdout: '' }), { loggedIn: null, method: '' });
});

// ── what is run ───────────────────────────────────────────────────────────

test('Claude Code runs with no tools, nothing saved, and the documented flags only', () => {
  const a = I.claudeArgs('SYS "quoted"\nline', 'opus', new Set());
  assert.deepEqual(a.slice(0, 5), ['-p', '--output-format', 'json', '--tools', '']);
  for (const f of ['--safe-mode', '--no-session-persistence', '--permission-prompts']) assert.ok(a.includes(f), f);
  assert.equal(a[a.indexOf('--system-prompt') + 1], 'SYS "quoted"\nline', 'one argument, whatever it contains');
  assert.equal(a[a.indexOf('--model') + 1], 'opus');
  // --bare would switch the program to API-key-only auth: never the subscription.
  for (const f of ['--bare', '--dangerously-skip-permissions', '--allow-dangerously-skip-permissions']) assert.ok(!a.includes(f), f);
  assert.ok(!I.claudeArgs('', 'default', new Set()).includes('--model'), '"default" leaves the choice to the program');
  // An older program that does not know a tidiness flag drops it, but the one
  // that keeps tools off is never optional.
  const older = I.claudeArgs('', 'default', new Set(['--safe-mode', '--no-session-persistence', '--permission-prompts']));
  assert.ok(older.includes('--tools'));
  assert.ok(!older.includes('--safe-mode') && !older.includes('--permission-prompts'));
});

test('Codex runs read-only, in our empty folder, with its shell switched off', () => {
  const a = I.codexArgs('Say "hi"\nnow', 'gpt-5.5', '/tmp/xenon-ai-cli', new Set());
  assert.equal(a[0], 'exec');
  assert.equal(a[a.length - 1], '-', 'the prompt is read from stdin');
  assert.equal(a[a.indexOf('--sandbox') + 1], 'read-only');
  assert.equal(a[a.indexOf('-C') + 1], '/tmp/xenon-ai-cli');
  for (const f of ['shell_tool', 'unified_exec']) assert.ok(a.includes('features.' + f + '=false'), f);
  // A -c value is TOML; a JSON string literal is a TOML basic string, so the
  // instructions arrive as exactly one string.
  const dev = a.find((x) => x.startsWith('developer_instructions='));
  assert.equal(JSON.parse(dev.slice('developer_instructions='.length)), 'Say "hi"\nnow');
  assert.equal(a[a.indexOf('-m') + 1], 'gpt-5.5');
  for (const f of ['--dangerously-bypass-approvals-and-sandbox', '--dangerously-bypass-hook-trust', '--approve-for-me']) assert.ok(!a.includes(f), f);
  // Feature switches go through -c: an unknown `--disable` is a hard error in
  // Codex, an unknown -c key only a warning.
  assert.ok(!a.includes('--disable'));
});

test('the child never sees an API key, so a subscription is never billed per token', () => {
  const saved = { ...process.env };
  Object.assign(process.env, { ANTHROPIC_API_KEY: 'a', ANTHROPIC_AUTH_TOKEN: 'b', OPENAI_API_KEY: 'c', CODEX_API_KEY: 'd', XENON_KEEP: 'e' });
  try {
    const c = I.childEnv('claudecode');
    assert.equal(c.ANTHROPIC_API_KEY, undefined);
    assert.equal(c.ANTHROPIC_AUTH_TOKEN, undefined);
    assert.equal(c.XENON_KEEP, 'e');
    const x = I.childEnv('codex');
    assert.equal(x.OPENAI_API_KEY, undefined);
    assert.equal(x.CODEX_API_KEY, undefined);
    assert.equal(process.env.ANTHROPIC_API_KEY, 'a', 'the server itself is untouched');
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  }
});

// A stand-in program: refuses `--safe-mode` the way an older Claude Code would,
// and otherwise answers with its argv and the prompt it read on stdin.
function fakeProgram() {
  const dir = mkdtempSync(join(tmpdir(), 'xenon-fake-cli-'));
  const file = join(dir, 'fake.js');
  writeFileSync(file, `
    const args = process.argv.slice(2);
    if (args.includes('--safe-mode')) { process.stderr.write("error: unknown option '--safe-mode'\\n"); process.exit(1); }
    let input = '';
    process.stdin.on('data', (d) => { input += d; });
    process.stdin.on('end', () => { process.stdout.write(JSON.stringify({ args, input }) + '\\n'); });
  `);
  return { cmd: process.execPath, pre: [file] };
}

test('an older program that does not know a tidy-up flag is run again without it', async () => {
  const exe = fakeProgram();
  const r = await I.runWithOptional(exe, (skip) => I.claudeArgs('sys', 'default', skip), ['--safe-mode', '--no-session-persistence', '--permission-prompts'], { input: 'hello; rm -rf ~', env: process.env, timeoutMs: 15000 });
  assert.equal(r.code, 0);
  const out = JSON.parse(r.stdout);
  assert.ok(!out.args.includes('--safe-mode'), 'dropped after the program refused it');
  assert.ok(out.args.includes('--tools'), 'tools stay off');
  assert.equal(out.input, 'hello; rm -rf ~', 'the prompt arrived as data on stdin, not as argv');
});

test('an unknown flag that is not optional is not silently dropped', async () => {
  const exe = fakeProgram();
  const r = await I.runWithOptional(exe, () => ['--safe-mode'], [], { env: process.env, timeoutMs: 15000 });
  assert.notEqual(r.code, 0);
});

// ── what comes back ───────────────────────────────────────────────────────

test("Claude Code's answer, its model, and its errors", () => {
  const ok = JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'Ciao', modelUsage: { 'claude-haiku-4-5': {} } });
  assert.deepEqual(I.parseClaude({ stdout: ok }), { text: 'Ciao', model: 'claude-haiku-4-5', usage: { input: 0, output: 0 } });
  const notLogged = JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result: 'Not logged in · Please run /login' });
  assert.throws(() => I.parseClaude({ stdout: notLogged }), (e) => e.code === 'cli_not_logged_in');
  const limit = JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result: '5-hour limit reached · resets 3pm' });
  assert.throws(() => I.parseClaude({ stdout: limit }), (e) => e.code === 'cli_failed' && /limit reached/.test(e.message));
  assert.throws(() => I.parseClaude({ stdout: '', stderr: 'boom' }), (e) => e.code === 'cli_failed' && e.message === 'boom');
});

test("Codex's answer is its agent messages; retries and warnings are not errors", () => {
  const lines = [
    { type: 'thread.started', thread_id: 't' },
    { type: 'item.completed', item: { id: 'i0', type: 'error', message: 'Codex is ignoring 1 unrecognized configuration setting.' } },
    { type: 'turn.started' },
    { type: 'error', message: 'Reconnecting... 2/5 (stream disconnected)' },
    { type: 'item.completed', item: { id: 'i1', type: 'reasoning', text: 'thinking' } },
    { type: 'item.completed', item: { id: 'i2', type: 'agent_message', text: 'Ciao!' } },
    { type: 'turn.completed', usage: {} },
  ].map((l) => JSON.stringify(l)).join('\n');
  assert.deepEqual(I.parseCodex({ stdout: lines }), { text: 'Ciao!', model: '', usage: { input: 0, output: 0 } });
  const failed = [{ type: 'turn.failed', error: { message: 'You have hit your usage limit' } }].map((l) => JSON.stringify(l)).join('\n');
  assert.throws(() => I.parseCodex({ stdout: failed }), (e) => e.code === 'cli_failed' && /usage limit/.test(e.message));
  const unauth = [{ type: 'error', message: '401 Unauthorized' }].map((l) => JSON.stringify(l)).join('\n');
  assert.throws(() => I.parseCodex({ stdout: unauth }), (e) => e.code === 'cli_not_logged_in');
});

// ── the conversation ──────────────────────────────────────────────────────

test('one message is sent as it is', () => {
  assert.equal(I.buildPrompt([{ role: 'user', parts: [{ text: 'ciao' }] }]), 'ciao');
  assert.equal(I.buildPrompt([]), '');
});

test('earlier turns travel as context, newest kept when it has to be trimmed', () => {
  const h = [
    { role: 'user', parts: [{ text: 'Il mio colore è il verde.' }] },
    { role: 'model', parts: [{ text: 'Ok.' }] },
    { role: 'user', parts: [{ text: 'Qual è il mio colore?' }] },
  ];
  const p = I.buildPrompt(h);
  assert.match(p, /User: Il mio colore è il verde\.\n\nAssistant: Ok\./);
  assert.ok(p.endsWith("The user's new message:\nQual è il mio colore?"));
  const long = Array.from({ length: 200 }, (_, i) => ({ role: i % 2 ? 'model' : 'user', parts: [{ text: 'turn ' + i + ' ' + 'x'.repeat(1000) }] }));
  long.push({ role: 'user', parts: [{ text: 'last' }] });
  const q = I.buildPrompt(long);
  assert.ok(q.length <= 60000);
  assert.match(q, /turn 199 /, 'the newest earlier turn is kept');
  assert.doesNotMatch(q, /turn 0 /, 'the oldest is the one dropped');
});

test('an attachment is named, not silently dropped', () => {
  const p = I.buildPrompt([{ role: 'user', parts: [{ text: 'cosa vedi?' }, { inlineData: { mimeType: 'image/png', data: 'x' } }] }]);
  assert.match(p, /an image was attached, which this assistant cannot see/);
});

test('the image of the message being answered is forwarded, earlier ones stay a name', () => {
  const png = { inlineData: { mimeType: 'image/png', data: 'AAAA' } };
  const old = { inlineData: { mimeType: 'image/png', data: 'BBBB' } };
  const h = [
    { role: 'user', parts: [{ text: 'prima' }, old] },
    { role: 'model', parts: [{ text: 'ok' }] },
    { role: 'user', parts: [{ text: 'spiega la carta' }, png] },
  ];
  const imgs = I.latestImages(h);
  assert.deepEqual(imgs.map((i) => i.data), ['AAAA']);
  const p = I.buildPrompt(h, new Set(imgs.map((i) => i.part)));
  assert.match(p, /spiega la carta\n\[an image is attached to this message\]/);
  assert.match(p, /an image was attached, which this assistant cannot see/, 'the older one is still only named');
  const line = JSON.parse(I.claudeImageInput('ciao', imgs));
  assert.equal(line.type, 'user');
  assert.deepEqual(line.message.content[0], { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } });
  assert.deepEqual(line.message.content[1], { type: 'text', text: 'ciao' });
});

test('only real, small images are forwarded', () => {
  const mk = (mimeType, data) => [{ role: 'user', parts: [{ inlineData: { mimeType, data } }] }];
  assert.equal(I.latestImages(mk('image/svg+xml', 'AAAA')).length, 0);
  assert.equal(I.latestImages(mk('application/pdf', 'AAAA')).length, 0);
  assert.equal(I.latestImages(mk('image/png', 'not base64!')).length, 0);
  assert.equal(I.latestImages(mk('image/png', 'A'.repeat(10 * 1024 * 1024 + 4))).length, 0);
  assert.equal(I.latestImages([{ role: 'model', parts: [{ inlineData: { mimeType: 'image/png', data: 'AAAA' } }] }]).length, 0);
});

test('images change how each program is started, and the result is still found', () => {
  const c = I.claudeArgs('', 'default', new Set(), '', true);
  assert.deepEqual(c.slice(0, 6), ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose']);
  assert.ok(c.includes('--tools'), 'tools stay off');
  const x = I.codexArgs('', 'default', '/tmp/x', new Set(), '', ['/tmp/a.png', '/tmp/b.jpg']);
  assert.deepEqual(x.slice(0, 6), ['exec', '--image', '/tmp/a.png', '--image', '/tmp/b.jpg', '--json']);
  assert.equal(x[x.length - 1], '-', 'the prompt is still on stdin');
  const out = [{ type: 'system', subtype: 'init' }, { type: 'result', subtype: 'success', is_error: false, result: 'Una carta', modelUsage: {} }, { type: 'system', subtype: 'ui_invalidate' }]
    .map((l) => JSON.stringify(l)).join('\n');
  assert.equal(I.parseClaude({ stdout: out }).text, 'Una carta', 'trailing events do not hide the result');
});

// ── the server and the page ───────────────────────────────────────────────

test('the chat route gives these providers Xenon\'s tools, run by the same executeAiTool', () => {
  const S = engineSource();
  const at = S.indexOf('      if (aiCli.isCliProvider(provider)) {');
  assert.ok(at > 0 && at < S.indexOf("      if (provider === 'openai' || provider === 'anthropic') {\n        // Server-mediated cloud providers"));
  const body = S.slice(at, S.indexOf('        return;\n      }', at));
  assert.match(body, /tools: AI_FUNCTIONS,/);
  assert.match(body, /executeTool: \(fnName, fnArgs\) => executeAiTool\(fnName, fnArgs, \{/);
  // The reply's history message carries the tools it ran (ai-turn-record.test.mjs).
  assert.match(body, /\}\)\.then\(r => turnRecord\.note\(fnName, r\)\)/);
  assert.match(body, /json\(\{ text: result\.text, clientActions: result\.clientActions, newContent: turnRecord\.message\(result\.text\) \}\)/);
  assert.match(body, /You have no other tools: no shell, no file access/);
  // web_search runs key-free for them, like the other non-Gemini providers.
  assert.match(S, /\(provider === 'ollama' \|\| provider === 'localapi' \|\| provider === 'openai' \|\| provider === 'anthropic' \|\| provider === 'xenon' \|\| aiCli\.isCliProvider\(provider\)\)\n\s+\? await aiLocal\.localWebSearch/);
  // The bridge finds this server: configured once PORT exists (a const used
  // before its line would take the whole server down at start).
  // PORT is worked out on its line of the engine file, or taken there from the module that works it out.
  const taken = S.indexOf("const { PORT } = require('./engine/port.js');");
  const portAt = taken === -1 ? S.indexOf('const PORT = (() => {') : taken;
  assert.ok(portAt > 0 && S.indexOf('aiCli.configure({ port: PORT })') > portAt);
});

test("Bit's automatic lines never spend the subscription; what the user starts may", () => {
  const S = engineSource();
  const roast = S.slice(S.indexOf("reqPath === '/api/vitals/roast'"), S.indexOf("reqPath === '/api/log'"));
  // Sparks only within the daily number the user picked (vitals-roast-sparks.test.mjs).
  assert.match(roast, /\} else if \(aiCli\.isCliProvider\(provider\)\) \{[\s\S]*?text = '';/);
  assert.doesNotMatch(roast, /cliOneShot/);
  assert.match(read('../js/vitals-pet/vitals-pet.js'), /if \(\['claudecode', 'codex', 'antigravity'\]\.includes\(provider\)\) return bank\(\);/);
  for (const route of ["'/api/ai/summarize'", "'/api/disk/advisor'"]) {
    const at = S.indexOf('reqPath === ' + route);
    assert.ok(at > 0, route);
    assert.match(S.slice(at, at + 12000), /cliOneShot\(provider,/, route + ' uses the subscription when chosen');
  }
});

test('lyrics translation and widget questions, the automatic uses of a plan, run on its small model at low effort', () => {
  const S = engineSource();
  const fn = declarationSource('completeWithUserAi');
  assert.match(fn, /aiCli\.oneShot\(\{\s*provider, model: await smallTaskModel\(provider, settings\), effort: 'low'/);
  assert.match(S, /if \(aiCli\.isCliProvider\(provider\)\) return aiCli\.lightModel\(provider\);/);
});

test('voice stays local and free: nothing quietly needs a Gemini key', () => {
  const S = engineSource();
  assert.match(S, /const useLocal = provider === 'ollama' \|\| provider === 'localapi' \|\| provider === 'anthropic' \|\| provider === 'xenon' \|\| aiCli\.isCliProvider\(provider\);/);
  // The voice orb used to send Claude and ChatGPT to Gemini to be transcribed,
  // and failed for anyone without a Gemini key. Now it hears them the way
  // /api/transcribe always did.
  assert.match(S, /\} else if \(sttProvider === 'ollama' \|\| sttProvider === 'localapi' \|\| sttProvider === 'anthropic' \|\| sttProvider === 'xenon' \|\| aiCli\.isCliProvider\(sttProvider\)\) \{/);
  assert.match(S, /if \(sttProvider === 'openai'\) \{[\s\S]{0,700}aiOpenai\.stt\(\{ apiKey: openaiKey, wavBuffer: wavData/);
  assert.match(S, /aiCli\.isCliProvider\(tProvider\)\) \{/);
  assert.match(S, /aiCli\.isCliProvider\(ttsProvider\)\) \{/);
});

test('settings keep the chosen model per program, and the page offers all three', () => {
  const S = engineSource();
  assert.match(S, /claudeCodeModel: aiCli\.sanitizeModel\(source\.claudeCodeModel\),/);
  assert.match(S, /codexModel: aiCli\.sanitizeModel\(source\.codexModel\),/);
  assert.match(S, /antigravityModel: aiCli\.sanitizeModel\(source\.antigravityModel\),/);
  const H = read('../index.html');
  assert.match(H, /value="claudecode" id="ai-provider-claudecode"/);
  assert.match(H, /value="codex" id="ai-provider-codex"/);
  assert.match(H, /value="antigravity" id="ai-provider-antigravity"/);
  assert.match(H, /id="settings-cli-panel"/);
  assert.doesNotMatch(H.slice(H.indexOf('id="settings-cli-panel"'), H.indexOf('id="settings-anthropic-panel"')), /type="password"/, 'no credential field: sign-in happens in the program');
});

test('every language has the new strings, translated', () => {
  const SRC = appStringsSource();
  const ctx = { module: {} };
  vm.createContext(ctx);
  vm.runInContext(SRC.slice(0, SRC.search(/^function /m)) + ';globalThis.__i18n = i18n;', ctx);
  const keys = ['settings_cli_intro', 'settings_cli_answers_only', 'settings_cli_not_installed', 'settings_cli_not_logged_in', 'settings_cli_ready', 'settings_cli_limits', 'ai_cli_not_logged_in', 'ai_cli_failed'];
  for (const [l, d] of Object.entries(ctx.__i18n)) {
    for (const k of keys) {
      assert.ok(d[k], `${l}.${k}`);
      if (l !== 'en') assert.notEqual(d[k], ctx.__i18n.en[k], `${l}.${k} is still English`);
    }
    assert.match(d.settings_cli_not_logged_in, /\{cmd\}/, `${l}: says what to run`);
    assert.doesNotMatch(d.settings_cli_limits, /solo chat|chat only/i, `${l}: tools are there now`);
  }
});

// ── Xenon's tools over MCP ────────────────────────────────────────────────

test('with tools, Claude Code gets Xenon\'s MCP server and nothing else, hooks and CLAUDE.md kept out', () => {
  const a = I.claudeArgs('sys', 'default', new Set(), 'tok');
  assert.ok(a.includes('--tools') && a[a.indexOf('--tools') + 1] === '', 'its own tools stay off');
  // Safe mode would drop the MCP server passed on the command line (measured),
  // so the same quiet is asked for piece by piece.
  assert.ok(!a.includes('--safe-mode'));
  const settings = JSON.parse(a[a.indexOf('--settings') + 1]);
  assert.equal(settings.disableAllHooks, true, "the user's hooks, Xenon's own Claude-tile ones included, never fire");
  assert.ok(settings.claudeMdExcludes.includes('**/CLAUDE.md'));
  assert.ok(a.includes('--strict-mcp-config'), "the user's other MCP servers stay out");
  assert.equal(a[a.indexOf('--allowedTools') + 1], 'mcp__xenon');
  const mcp = JSON.parse(a[a.indexOf('--mcp-config') + 1]);
  assert.deepEqual(Object.keys(mcp.mcpServers), ['xenon']);
  assert.equal(mcp.mcpServers.xenon.command, process.execPath);
  assert.deepEqual(mcp.mcpServers.xenon.args, [I.BRIDGE]);
  assert.equal(mcp.mcpServers.xenon.env.XENON_MCP_TOKEN, 'tok');
  for (const f of ['--dangerously-skip-permissions', '--bare']) assert.ok(!a.includes(f), f);
  assert.ok(I.claudeArgs('sys', 'default', new Set()).includes('--safe-mode'), 'without tools it stays in safe mode');
});

test('with tools, Codex gets Xenon as its only MCP server, pre-approved, and its shell stays off', () => {
  const a = I.codexArgs('sys', 'default', '/tmp/x', new Set(), 'tok');
  const cfg = a.filter((x, i) => a[i - 1] === '-c');
  assert.ok(cfg.includes('mcp_servers.xenon.command=' + JSON.stringify(process.execPath)));
  assert.ok(cfg.includes('mcp_servers.xenon.args=' + JSON.stringify([I.BRIDGE])));
  assert.ok(cfg.some((c) => /^mcp_servers\.xenon\.env=\{XENON_MCP_URL=".*",XENON_MCP_TOKEN="tok"\}$/.test(c)));
  assert.ok(cfg.includes('mcp_servers.xenon.default_tools_approval_mode="approve"'));
  assert.ok(cfg.includes('features.shell_tool=false') && cfg.includes('features.unified_exec=false'));
  assert.ok(a.includes('--ignore-user-config'), "so the user's own MCP servers are not loaded");
  assert.equal(a[a.length - 1], '-');
});

test('Xenon\'s declarations become MCP tools with a real JSON schema', () => {
  const t = I.geminiToolsToMcp([
    { name: 'add_task', description: 'Add a task', parameters: { type: 'OBJECT', properties: { text: { type: 'STRING' }, tags: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['text'] } },
    { name: 'no_params', description: 'x' },
    { name: 'bad name!', description: 'dropped' },
  ]);
  assert.deepEqual(t.map((x) => x.name), ['add_task', 'no_params']);
  assert.deepEqual(t[0].inputSchema, { type: 'object', properties: { text: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } }, required: ['text'] });
  assert.deepEqual(t[1].inputSchema, { type: 'object', properties: {} });
});

test('a turn\'s tool session answers only to its token and only for its tools', async () => {
  const calls = [];
  const token = I.openToolSession(I.geminiToolsToMcp([{ name: 'add_task', description: 'x', parameters: { type: 'OBJECT', properties: {} } }, { name: 'capture_screen', description: 'y' }]), async (name, args) => {
    calls.push([name, args]);
    if (name === 'capture_screen') return { fnResult: { ok: true }, clientActions: [], pendingScreenImage: 'QUJD' };
    return { fnResult: { ok: true, id: 7 }, clientActions: [{ action: 'refresh_tasks', args: {} }] };
  });
  try {
    assert.equal((await cli.handleMcp('wrong', { op: 'list' })).status, 403);
    assert.equal((await cli.handleMcp('', { op: 'list' })).status, 403);
    const list = await cli.handleMcp(token, { op: 'list' });
    assert.deepEqual(list.body.tools.map((x) => x.name), ['add_task', 'capture_screen']);
    const denied = await cli.handleMcp(token, { op: 'call', name: 'run_pc_command', args: {} });
    assert.equal(denied.body.isError, true, 'a tool the turn was not given is refused');
    const ok = await cli.handleMcp(token, { op: 'call', name: 'add_task', args: { text: 'latte' } });
    assert.deepEqual(JSON.parse(ok.body.content[0].text), { ok: true, id: 7 });
    assert.deepEqual(calls[0], ['add_task', { text: 'latte' }]);
    assert.deepEqual(I.toolSessions.get(token).clientActions, [{ action: 'refresh_tasks', args: {} }], 'kept for the reply');
    const shot = await cli.handleMcp(token, { op: 'call', name: 'capture_screen', args: {} });
    assert.deepEqual(shot.body.content[1], { type: 'image', data: 'QUJD', mimeType: 'image/jpeg' });
  } finally {
    I.toolSessions.delete(token);
  }
  assert.equal((await cli.handleMcp(token, { op: 'list' })).status, 403, 'dead once the turn is over');
});

test('the bridge speaks MCP over stdio and forwards to Xenon with the token', async () => {
  const http = await import('node:http');
  const { spawn } = await import('node:child_process');
  const seen = [];
  const srv = http.createServer((req, res) => {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => {
      const j = JSON.parse(b);
      seen.push({ token: req.headers['x-xenon-mcp-token'], path: req.url, j });
      res.setHeader('Content-Type', 'application/json');
      if (j.op === 'list') res.end(JSON.stringify({ tools: [{ name: 'add_task', description: 'x', inputSchema: { type: 'object', properties: {} } }] }));
      else res.end(JSON.stringify({ content: [{ type: 'text', text: '{"ok":true}' }] }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const child = spawn(process.execPath, [I.BRIDGE], { env: { ...process.env, XENON_MCP_URL: `http://127.0.0.1:${port}/api/ai/cli/mcp`, XENON_MCP_TOKEN: 'turn-token' }, stdio: ['pipe', 'pipe', 'inherit'] });
  const replies = new Map();
  let buf = '';
  child.stdout.on('data', (d) => {
    buf += d;
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, nl)); buf = buf.slice(nl + 1); replies.set(m.id, m); }
  });
  const ask = (id, method, params) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  const wait = async (id) => { for (let i = 0; i < 100 && !replies.has(id); i++) await new Promise((r) => setTimeout(r, 30)); return replies.get(id); };
  try {
    ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    const init = await wait(1);
    assert.equal(init.result.protocolVersion, '2025-06-18');
    assert.deepEqual(init.result.capabilities, { tools: {} });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    ask(2, 'tools/list', {});
    assert.deepEqual((await wait(2)).result.tools.map((x) => x.name), ['add_task']);
    ask(3, 'tools/call', { name: 'add_task', arguments: { text: 'latte' } });
    assert.deepEqual((await wait(3)).result, { content: [{ type: 'text', text: '{"ok":true}' }], isError: false });
    ask(4, 'resources/list', {});
    assert.equal((await wait(4)).error.code, -32601);
    assert.ok(seen.every((x) => x.token === 'turn-token' && x.path === '/api/ai/cli/mcp'));
    assert.deepEqual(seen[1].j, { op: 'call', name: 'add_task', args: { text: 'latte' } });
  } finally {
    child.kill();
    srv.close();
  }
});

test('the bridge refuses to send its token anywhere but this machine', () => {
  const src = read('../ai-mcp-bridge.js');
  assert.match(src, /u\.protocol !== 'http:' \|\| !\['127\.0\.0\.1', 'localhost', '\[::1\]'\]\.includes\(u\.hostname\)/);
});

// ── the models on offer today ─────────────────────────────────────────────

// Claude Code's answer to the `initialize` control request (the one Anthropic's
// Agent SDK sends for supportedModels()), trimmed from a real run of 2.1.282.
const INIT_SAMPLE = [
  { type: 'active_goal', value: null },
  { type: 'control_response', response: { subtype: 'success', request_id: 'xenon-init', response: {
    commands: [{ name: 'x' }],
    models: [
      { value: 'default', resolvedModel: 'claude-sonnet-5', displayName: 'Default (recommended)', description: 'Sonnet 5 · Efficient for routine tasks' },
      { value: 'sonnet', resolvedModel: 'claude-sonnet-5', displayName: 'Sonnet', description: 'Sonnet 5 · Efficient for routine tasks' },
      { value: 'claude-fable-5-1', resolvedModel: 'claude-fable-5-1', displayName: 'Fable', description: 'Fable 5.1 · Most capable for your hardest and longest-running tasks' },
      { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus', description: 'Opus 5.5 · Best for everyday, complex tasks' },
      { value: 'haiku', resolvedModel: 'claude-haiku-4-5-20251001', displayName: 'Haiku', description: 'Haiku 4.5 · Fastest for quick answers' },
      { value: '--evil', displayName: 'x', description: 'y' },
    ],
    account: { subscriptionType: 'Claude Max', apiProvider: 'firstParty' },
  } } },
].map((l) => JSON.stringify(l)).join('\n');

test("Claude Code's model list is the one it gives this account today, exact models included", () => {
  const r = I.parseClaudeInit(INIT_SAMPLE);
  assert.deepEqual(r.models.map((m) => [m.id, m.label, m.version, m.resolved]), [
    ['default', 'Default (recommended)', 'Sonnet 5', 'claude-sonnet-5'],
    ['sonnet', 'Sonnet', 'Sonnet 5', 'claude-sonnet-5'],
    ['claude-fable-5-1', 'Fable', 'Fable 5.1', 'claude-fable-5-1'],
    ['opus', 'Opus', 'Opus 5.5', 'claude-opus-5-5'],
    ['haiku', 'Haiku', 'Haiku 4.5', 'claude-haiku-4-5-20251001'],
  ], 'and never an id that could read as a flag');
  assert.equal(r.plan, 'Claude Max');
  assert.equal(r.hasAccount, true);
  assert.equal(I.parseClaudeInit('{"type":"result"}\nnot json'), null);
});

test('asking for the list sends no message, so it costs no quota', () => {
  const src = engineSource('server/ai/ai-cli.js');
  const at = src.indexOf('async function claudeInit(');
  const body = src.slice(at, src.indexOf('\n}\n', at));
  assert.match(body, /request: \{ subtype: 'initialize' \}/);
  assert.doesNotMatch(body, /"type":\s*"user"|type: 'user'/, 'no user turn, so the model is never called');
  assert.match(body, /'--tools', ''/);
});

test("`auth status` is read even with a notice around the JSON, and unknown says why", () => {
  assert.deepEqual(I.parseClaudeAuth('Update available: 2.2.0\r\n{\r\n  "loggedIn": true,\r\n  "authMethod": "claude.ai"\r\n}\r\n'), { loggedIn: true, method: 'claude.ai' });
  assert.deepEqual(I.parseClaudeAuth('{"something":"else"}'), { loggedIn: null, method: '' });
  const src = engineSource('server/ai/ai-cli.js');
  assert.match(src, /if \(value\.loggedIn === null && init && init\.hasAccount\) value\.loggedIn = true;/);
  assert.match(src, /if \(value\.loggedIn === null\) value\.detail = /);
});

test('the Settings picker shows the program\'s list, with no free-text "custom" entry', () => {
  const H = read('../index.html');
  const panel = H.slice(H.indexOf('id="settings-cli-panel"'), H.indexOf('id="settings-anthropic-panel"'));
  assert.doesNotMatch(panel, /settings-cli-model-custom/);
  assert.match(panel, /id="settings-cli-model-used"/);
  assert.match(panel, /id="settings-cli-detail"/);
  const S = read('../js/settings/settings.js');
  const at = S.indexOf('function _aiCliRenderModels(');
  const body = S.slice(at, S.indexOf('\n}\n', at));
  assert.doesNotMatch(body, /__custom__/);
  assert.match(S, /\/api\/ai\/cli\/models\?provider=' \+ provider \+ q/);
});

test('on plans whose names carry the version, the English description is not taken for one', () => {
  // Measured on a Claude Max account: displayName "Opus 5.5", description a sentence.
  const out = JSON.stringify({ type: 'control_response', response: { subtype: 'success', response: { models: [
    { value: 'default', displayName: 'Default (recommended)', description: 'Opus 5.5 · Most capable for ambitious work', resolvedModel: 'claude-opus-5-5' },
    { value: 'opus', displayName: 'Opus 5.5', description: 'Most capable for ambitious work', resolvedModel: 'claude-opus-5-5' },
    { value: 'claude-opus-4-8', displayName: 'Opus 4.8', description: 'Best for everyday, complex tasks', resolvedModel: 'claude-opus-4-8' },
  ] } } });
  assert.deepEqual(I.parseClaudeInit(out).models.map((m) => [m.label, m.version]), [
    ['Default (recommended)', 'Opus 5.5'], ['Opus 5.5', ''], ['Opus 4.8', ''],
  ]);
});

test('Codex is also found inside its desktop app and the VS Code / Cursor extension', () => {
  const src = engineSource('server/ai/ai-cli.js');
  assert.match(src, /path\.join\(process\.env\.LOCALAPPDATA, 'OpenAI', 'Codex', 'bin'\)/);
  assert.match(src, /\['\.vscode', '\.vscode-insiders', '\.cursor'\]/);
  assert.match(src, /\/\^openai\\.chatgpt-\/i/);
  assert.match(src, /const copy = await newestCodexCopy\(\);/, 'after PATH, never instead of it');
});

// Cancel: the "Ask ChatGPT" tile hands chat() an AbortSignal so a Cancel tap
// kills the program instead of leaving it to run out its three minutes.
test('run(): an AbortSignal kills the child and reports cancelled, not a failure', async () => {
  const { run } = cli._internal;
  const ac = new AbortController();
  const exe = { cmd: process.execPath, pre: ['-e', 'setTimeout(() => {}, 20000)'] };
  const t0 = Date.now();
  setTimeout(() => ac.abort(), 100);
  const r = await run(exe, [], { signal: ac.signal, timeoutMs: 15000 });
  assert.equal(r.cancelled, true);
  assert.equal(r.timedOut, false);
  assert.ok(Date.now() - t0 < 10000, 'killed, not waited out');
  const pre = await run(exe, [], { signal: AbortSignal.abort() });
  assert.equal(pre.cancelled, true);
});

test('resolveCodex is exported for the Codex tile, with childEnv stripping the API keys', () => {
  assert.equal(typeof cli.resolveCodex, 'function');
  process.env.OPENAI_API_KEY = 'sk-test';
  process.env.CODEX_API_KEY = 'x';
  try {
    const env = cli.childEnv('codex');
    assert.equal(env.OPENAI_API_KEY, undefined);
    assert.equal(env.CODEX_API_KEY, undefined);
  } finally { delete process.env.OPENAI_API_KEY; delete process.env.CODEX_API_KEY; }
});

test('mcpAddArgs: the widget server is added under its own name, user-wide for Claude Code', () => {
  const launch = ['/opt/xenon/node', '/opt/xenon/packages/mcp/bin/xenon-mcp.js'];
  assert.equal(cli.MCP_SERVER_NAME, 'xenon-widgets');
  assert.deepEqual(I.mcpAddArgs('claudecode', launch), ['mcp', 'add', '--scope', 'user', 'xenon-widgets', '--', ...launch]);
  assert.deepEqual(I.mcpAddArgs('codex', launch), ['mcp', 'add', 'xenon-widgets', '--', ...launch]);
});

test('addMcpServer: refuses an unknown provider or an empty launch before running anything', async () => {
  assert.deepEqual(await cli.addMcpServer('gemini', ['node']), { ok: false, error: 'bad_provider' });
  assert.deepEqual(await cli.addMcpServer('codex', []), { ok: false, error: 'bad_launch' });
});

// ── Antigravity (`agy`) ──────────────────────────────────────────────────
// It cannot switch its own tools off nor take an MCP server for one run
// (antigravity.google/docs/cli/headless), so it gets no Xenon tools, runs in a
// mode whose commands are refused headless, and reads the prompt on stdin.
const agy = require('../ai/cli-antigravity.js');
const { cliSession } = require('../ai/cli-session.js');

// A stand-in `agy`: the documented stream-json exchange, plus a status mode.
function fakeAgy({ refuse = '', models = 'gemini-4-hydrogen-low\tGemini 4 Hydrogen (Low)', modelsErr = '' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'xenon-fake-agy-'));
  const file = join(dir, 'agy.js');
  writeFileSync(file, `
    const args = process.argv.slice(2);
    const refuse = ${JSON.stringify(refuse)};
    if (refuse && args.includes(refuse)) { process.stderr.write('Error: unknown flag: ' + refuse + '\\n'); process.exit(1); }
    if (args[0] === '--version') { process.stdout.write('agy 1.6.2\\n'); process.exit(0); }
    if (args[0] === 'models') {
      if (${JSON.stringify(modelsErr)}) { process.stderr.write(${JSON.stringify(modelsErr)} + '\\n'); process.exit(1); }
      process.stdout.write('Fetching available models...\\n' + ${JSON.stringify(models)} + '\\n'); process.exit(0);
    }
    let input = '';
    process.stdin.on('data', (d) => { input += d; });
    process.stdin.on('end', () => {
      const ev = JSON.parse(input.trim());
      process.stdout.write(JSON.stringify({ event: 'init', cwd: process.cwd(), tools: ['run_command'], permission_mode: 'accept-edits' }) + '\\n');
      const response = JSON.stringify({ args, content: ev.message.content });
      process.stdout.write(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response, usage: { input_tokens: 7, cache_read_tokens: 3, output_tokens: 2 } } }) + '\\n');
    });
  `);
  return { cmd: process.execPath, pre: [file] };
}

test('Antigravity reads the prompt on stdin, never on its command line, whole', () => {
  const args = I.antigravityArgs('gemini-4-hydrogen-low', new Set(), 'low');
  assert.deepEqual(args, ['--input-format', 'stream-json', '--output-format', 'stream-json', '--mode=accept-edits',
    '--sandbox', '--disable-slash-commands', '--model', 'gemini-4-hydrogen-low', '--effort', 'low']);
  assert.deepEqual(I.antigravityArgs('default', new Set(['--sandbox', '--mode=accept-edits']), '').slice(0, 6), args.slice(0, 6), 'a skip list cannot take them out');
  assert.deepEqual(I.antigravityArgs('default', new Set(), ''), args.slice(0, 7), 'its own model, no effort');
  const long = 'x'.repeat(80000);
  const input = I.antigravityInput('SYSTEM RULES', long);
  assert.ok(input.endsWith('\n') && input.indexOf('\n') === input.length - 1, 'one JSON line');
  assert.deepEqual(JSON.parse(input), { event: 'user', message: { content: 'SYSTEM RULES\n\n' + long } }, 'nothing trimmed, the rules first');
});

test("Antigravity's mode and sandbox are never dropped, its tidy-up flags may be", async () => {
  assert.ok(!agy.AGY_OPTIONAL.some((f) => f.startsWith('--mode') || f === '--sandbox' || f.includes('format')));
  assert.equal(I.UNKNOWN_FLAG_RE.exec('Error: unknown flag: --disable-slash-commands')[1], '--disable-slash-commands');
  assert.equal(I.UNKNOWN_FLAG_RE.exec("error: unknown option '--safe-mode'")[1], '--safe-mode');
  assert.equal(I.UNKNOWN_FLAG_RE.exec("note\nerror: unexpected argument '--ephemeral' found")[1], '--ephemeral');
  assert.equal(I.UNKNOWN_FLAG_RE.exec('denied: run_command(echo "unknown flag: --sandbox")'), null, 'words inside a notice are not the program refusing a flag');
  const opts = { input: I.antigravityInput('s', 'hi'), env: process.env, timeoutMs: 15000 };
  const build = (skip) => I.antigravityArgs('default', skip);
  const r = await I.runWithOptional(fakeAgy({ refuse: '--disable-slash-commands' }), build, agy.AGY_OPTIONAL, opts);
  const out = JSON.parse(I.parseAntigravity(r).text);
  assert.ok(!out.args.includes('--disable-slash-commands'), 'an older agy still answers');
  assert.ok(out.args.includes('--mode=accept-edits') && out.args.includes('--sandbox'));
  for (const flag of ['--mode=accept-edits', '--sandbox']) {
    const refused = await I.runWithOptional(fakeAgy({ refuse: flag }), build, agy.AGY_OPTIONAL, opts);
    assert.notEqual(refused.code, 0, flag + ': no run without it');
  }
});

test("Antigravity's answer is the stream's result event; its errors say what went wrong", () => {
  const line = (o) => JSON.stringify(o) + '\n';
  const ok = I.parseAntigravity({ stdout: line({ event: 'init', tools: [] }) + line({ event: 'step_update' }) + line({ event: 'result', result: { status: 'SUCCESS', response: 'Ciao\n', usage: { input_tokens: 10, cache_read_tokens: 5, output_tokens: 2 } } }), stderr: '' });
  assert.deepEqual(ok, { text: 'Ciao', model: '', usage: { input: 15, output: 2 } });
  const fail = (stdout, stderr = '') => { try { I.parseAntigravity({ stdout, stderr }); } catch (e) { return [e.code, e.message]; } return null; };
  assert.deepEqual(fail(line({ event: 'result', result: { status: 'ERROR', response: '', error: 'authentication required' } })), ['cli_not_logged_in', 'authentication required']);
  assert.deepEqual(fail(line({ event: 'result', result: { status: 'ERROR', response: '', error: 'model not found' } })), ['cli_failed', 'model not found']);
  assert.deepEqual(fail(line({ status: 'SUCCESS', response: 'flat' })), ['cli_failed', 'no answer'], 'only the stream-json result counts');
  assert.deepEqual(fail('', 'Error: secret keyring is locked'), ['cli_failed', 'Error: secret keyring is locked']);
});

test("Antigravity's model list, with a tab or spaces between slug and name", () => {
  const list = I.parseAntigravityModels('Fetching available models...\ngemini-4-neon-xhigh           Gemini 4 Neon (XHigh)\ngemini-4-hydrogen-low\tGemini 4 Hydrogen (Low)\n--evil  x\nID   NAME\n');
  assert.deepEqual(list, [
    { id: 'gemini-4-neon-xhigh', label: 'Gemini 4 Neon (XHigh)', light: false },
    { id: 'gemini-4-hydrogen-low', label: 'Gemini 4 Hydrogen (Low)', light: true },
  ]);
});

test("Antigravity's status: a model list means signed in, an authentication error means not", async () => {
  const saved = cliSession.antigravityModels;
  try {
    const ready = await agy.antigravityStatus(fakeAgy());
    assert.deepEqual([ready.installed, ready.loggedIn, ready.version], [true, true, '1.6.2']);
    assert.equal(cliSession.antigravityModels.list[0].id, 'gemini-4-hydrogen-low', 'the picker gets the same list');
    const out = await agy.antigravityStatus(fakeAgy({ modelsErr: 'Error: authentication required' }));
    assert.equal(out.loggedIn, false);
    const unsure = await agy.antigravityStatus(fakeAgy({ modelsErr: 'Error: network unreachable' }));
    assert.equal(unsure.loggedIn, null);
    assert.match(unsure.detail, /network unreachable/);
  } finally { cliSession.antigravityModels = saved; }
});

test('Antigravity is found where its installer puts it, even with an old PATH', async () => {
  const home = mkdtempSync(join(tmpdir(), 'xenon-agy-home-'));
  const win = process.platform === 'win32';
  const file = win ? join(home, 'agy', 'bin', 'agy.exe') : join(home, '.local', 'bin', 'agy');
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, '');
  const saved = { HOME: process.env.HOME, LOCALAPPDATA: process.env.LOCALAPPDATA };
  const cached = cliSession.antigravityCache;
  try {
    if (win) process.env.LOCALAPPDATA = home; else process.env.HOME = home;
    cliSession.antigravityCache = null;
    const exe = await require('../ai/cli-places.js').resolveAntigravity();
    assert.equal(exe && exe.cmd, file);
  } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    cliSession.antigravityCache = cached;
  }
});

test('a Bit turn on Antigravity gets no Xenon tools, and Bit is told it can only answer', async () => {
  const limits = require('../ai/cli-limits.js');
  assert.deepEqual(cli.PROVIDERS.filter(limits.cliHasTools), ['claudecode', 'codex']);
  const saved = { exe: cliSession.antigravityCache, url: cliSession.mcpUrl };
  const before = I.toolSessions.size;
  try {
    cliSession.antigravityCache = fakeAgy();
    cliSession.mcpUrl = 'http://127.0.0.1:1/api/ai/cli/mcp';
    let called = false;
    const r = await cli.chat({
      provider: 'antigravity', model: 'default', systemText: 'RULES',
      history: [{ role: 'user', parts: [{ text: 'set a timer' }] }],
      tools: [{ functionDeclarations: [{ name: 'set_timer', description: 'x', parameters: { type: 'OBJECT', properties: {} } }] }],
      executeTool: () => { called = true; return {}; },
    });
    const seen = JSON.parse(r.text);
    assert.ok(seen.content.startsWith('RULES\n\n') && seen.content.includes('set a timer'));
    assert.ok(!seen.args.some((a) => /mcp|xenon|RULES|timer/i.test(a)), 'no MCP server, no prompt in argv');
    assert.deepEqual(r.usage, { input: 10, output: 2 });
    assert.equal(called, false);
    assert.equal(I.toolSessions.size, before, 'no tool session was opened');
  } finally {
    cliSession.antigravityCache = saved.exe;
    cliSession.mcpUrl = saved.url;
  }
  const chatCli = read('../ai/chat-cli.js');
  assert.match(chatCli, /const SYS_TOOLS = aiCli\.cliHasTools\(provider\) \? SYS_MCP : SYS_NO_TOOLS;/);
  assert.match(chatCli, /Never say you did something\./);
  assert.deepEqual(await cli.addMcpServer('antigravity', ['node']), { ok: false, error: 'bad_provider' });
});

test("text someone else wrote (a widget's question, a song's lyrics) never reaches Antigravity", () => {
  const blockers = read('../ai/user-ai-blockers.js');
  const first = blockers.slice(blockers.indexOf('async function userAiBlocker()'));
  assert.match(first.slice(0, first.indexOf('\n}')), /if \(provider === 'antigravity'\) return 'no_ai';/);
  const complete = read('../ai/complete-with-user-ai.js');
  assert.ok(complete.indexOf("provider === 'antigravity'") < complete.indexOf('aiCli.isCliProvider(provider)'), 'refused before the plan branch');
  assert.match(complete, /throw Object\.assign\(new Error\('this AI is not used for this'\), \{ code: 'no_ai' \}\);/);
});

'use strict';
// The Antigravity tile's own turns (against a stand-in agy that records what it was given),
// agy's records read from a temporary home, the conversation list it prints, and the security
// lists every new route must be in.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const { createRunner, argsFor, applyLine } = require('../antigravity/runner.js');
const transcripts = require('../antigravity/transcripts.js');
const { parseConversations } = require('../antigravity/state.js');
const { REMOTE_DENY } = require('../paired/refused-paths.js');
const CONV = '6f1d2c3b-aaaa-4bbb-8ccc-123456789abc';

async function tempDir(name) { return fs.mkdtemp(path.join(os.tmpdir(), 'xenon-agy-' + name + '-')); }

// Prints agy's stream-json for the prompt it reads on stdin, and writes down its argv and cwd.
const FAKE_AGY = `
const fs = require('node:fs');
let input = '';
process.stdin.on('data', (d) => { input += d; });
process.stdin.on('end', () => {
  fs.writeFileSync(process.env.AGY_LOG, JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), input }));
  if (process.argv.includes('--effort') && process.env.AGY_OLD) { process.stderr.write("error: unknown option '--effort'\\n"); process.exit(2); }
  const prompt = JSON.parse(input).message.content;
  if (prompt === 'hang') { setInterval(() => {}, 1000); return; }
  const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
  out({ event: 'init', conversation_id: '${CONV}' });
  out({ event: 'step_update', step_update: { tool_name: 'view_file' } });
  out({ event: 'step_update', step_update: { text_delta: 'Echo: ' } });
  out({ event: 'result', result: { status: 'SUCCESS', response: 'Echo: ' + prompt } });
  if (prompt === 'linger') setTimeout(() => {}, 400);
});`;

async function rig() {
  const dir = await tempDir('runner');
  const script = path.join(dir, 'agy.js');
  await fs.writeFile(script, FAKE_AGY);
  process.env.AGY_LOG = path.join(dir, 'log.json');
  const work = await tempDir('work');
  const known = new Map();
  const bridge = { cwdFor: (id) => known.get(id) || '' };
  let changes = 0;
  const runner = createRunner({ bridge, onChange: () => { changes++; }, resolve: async () => ({ cmd: process.execPath, pre: [script] }), home: async () => work });
  const log = async () => JSON.parse(await fs.readFile(process.env.AGY_LOG, 'utf8'));
  return { runner, known, work, log, changes: () => changes };
}

async function until(fn, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return; await new Promise((r) => setTimeout(r, 20)); }
  throw new Error('timed out');
}

test('runner: a turn runs sandboxed in the empty work folder, the prompt on stdin only', async () => {
  const { runner, work, log } = await rig();
  const r = await runner.start({ prompt: 'list the files', mode: 'auto', effort: 'high', model: 'gemini-x' });
  assert.equal(r.ok, true);
  await until(() => runner.snapshot()[0].status !== 'running');
  const th = runner.snapshot()[0];
  assert.equal(th.status, 'done');
  assert.equal(th.conversationId, CONV);
  assert.deepEqual(th.messages.map((m) => m.role), ['user', 'agent']);
  assert.equal(th.messages[1].text, 'Echo: list the files');
  assert.deepEqual(th.messages[1].tools, ['view_file']);
  const l = await log();
  assert.equal(await fs.realpath(l.cwd), await fs.realpath(work));
  assert.ok(l.argv.includes('--sandbox'));
  assert.ok(l.argv.includes('--mode=accept-edits'), 'a mode the tile does not offer falls back to asking');
  assert.ok(!l.argv.some((a) => a.includes('list the files')), 'never on the command line');
  assert.equal(JSON.parse(l.input).message.content, 'list the files');
});

test('runner: a turn sent once the answer is in waits for agy to exit, it is never refused as busy', async () => {
  const { runner } = await rig();
  const first = await runner.start({ prompt: 'linger' });
  await until(() => runner.snapshot()[0].status === 'done');
  const again = await runner.start({ prompt: 'two', threadId: first.threadId });
  assert.deepEqual(again, { ok: true, threadId: first.threadId });
  await until(() => runner.snapshot()[0].status === 'done' && runner.snapshot()[0].messages.length === 4);
});

test('runner: the next turn resumes the conversation in the folder its hooks reported', async () => {
  const { runner, known, log } = await rig();
  const project = await tempDir('project');
  known.set(CONV, project);
  const first = await runner.start({ prompt: 'one', conversationId: CONV, mode: 'plan' });
  await until(() => runner.snapshot()[0].status === 'done');
  const l = await log();
  assert.equal(await fs.realpath(l.cwd), await fs.realpath(project));
  assert.deepEqual(l.argv.slice(l.argv.indexOf('--conversation'), l.argv.indexOf('--conversation') + 2), ['--conversation', CONV]);
  assert.ok(l.argv.includes('--mode=plan'));
  assert.equal(runner.snapshot()[0].folder, path.basename(project));
  const again = await runner.start({ prompt: 'two', threadId: first.threadId });
  assert.equal(again.threadId, first.threadId);
  await until(() => runner.snapshot()[0].status === 'done');
  assert.equal(runner.snapshot()[0].messages.length, 4);
});

test('runner: one turn per thread, a stop is a stop, and nothing runs after shutdown', async () => {
  const { runner } = await rig();
  const r = await runner.start({ prompt: 'hang' });
  assert.equal((await runner.start({ prompt: 'again', threadId: r.threadId })).error, 'busy');
  assert.equal(runner.activeCount, 1);
  assert.equal(runner.cancel(r.threadId), true);
  await until(() => runner.snapshot()[0].status !== 'running');
  assert.equal(runner.snapshot()[0].status, 'cancelled');
  await runner.start({ prompt: 'hang' });
  runner.stop();
  await until(() => runner.activeCount === 0);
  assert.equal((await runner.start({ prompt: ' ' })).error, 'empty_prompt');
});

test('runner: an optional flag an older agy does not know is dropped once, the sandbox never', async () => {
  const { runner, log } = await rig();
  process.env.AGY_OLD = '1';
  try {
    await runner.start({ prompt: 'hi', effort: 'low' });
    await until(() => runner.snapshot()[0].status !== 'running');
    assert.equal(runner.snapshot()[0].status, 'done');
    assert.ok(!(await log()).argv.includes('--effort'));
  } finally { delete process.env.AGY_OLD; }
  assert.ok(argsFor({ mode: 'plan' }, new Set(['--sandbox'])).includes('--sandbox'));
});

test('runner: agy\'s failure keeps a code for the tile and its own last line as a note', () => {
  const thread = { status: 'running', conversationId: '' };
  applyLine(thread, { text: '', tools: [] }, JSON.stringify({ event: 'result', result: { status: 'ERROR', error: 'boom\nQuota exceeded for this model' } }));
  assert.deepEqual([thread.status, thread.error, thread.note], ['error', 'failed', 'Quota exceeded for this model']);
});

async function transcriptHome(lines) {
  const home = await tempDir('home');
  const dir = path.join(home, '.gemini', 'antigravity-cli', 'brain', CONV, '.system_generated', 'logs');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'transcript.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n'));
  return home;
}

test('transcripts: the person\'s words and the replies, never a path from an id', async () => {
  const home = await transcriptHome([
    { type: 'USER_INPUT', content: '<USER_REQUEST>\nHello agy\n</USER_REQUEST>\n<ADDITIONAL_METADATA>local time</ADDITIONAL_METADATA>' },
    { type: 'PLANNER_RESPONSE', tool_calls: [{ name: 'view_file' }] },
    { type: 'GENERIC', content: 'file contents' },
    { type: 'PLANNER_RESPONSE', content: 'Done reading.' },
  ]);
  assert.deepEqual(await transcripts.loadHistory(CONV, { home }), [
    { role: 'user', text: 'Hello agy' },
    { role: 'agent', text: 'Done reading.', tools: ['view_file'] },
  ]);
  assert.deepEqual(await transcripts.loadHistory('../../../etc/passwd', { home }), []);
  assert.deepEqual(await transcripts.loadHistory('00000000-0000-4000-8000-000000000000', { home }), []);
});

test('transcripts: tokens by local day and model, from the files agy wrote', async () => {
  const now = Date.now();
  const home = await transcriptHome([
    { type: 'PLANNER_RESPONSE', model: 'gemini-x', created_at: new Date(now).toISOString(), input_tokens: 1000, cache_read_tokens: 500, output_tokens: 200 },
    { type: 'PLANNER_RESPONSE', model: 'claude-y', created_at: new Date(now - 3 * 86400000).toISOString(), input_tokens: 10, output_tokens: 5 },
    { type: 'PLANNER_RESPONSE', model: 'gemini-x', created_at: new Date(now - 40 * 86400000).toISOString(), input_tokens: 99, output_tokens: 1 },
  ]);
  const u = await transcripts.usage({ home, now });
  assert.equal(u.today.total, 1700);
  assert.equal(u.sevenDays.total, 1715);
  assert.equal(u.thirtyDays.total, 1715);
  assert.deepEqual(u.models.map((m) => m.name), ['gemini-x', 'claude-y']);
  assert.equal(u.days.length, 14);
  assert.equal(u.days.at(-1).tokens, 1700, 'today is the last bar');
  assert.equal(u.days.at(-4).tokens, 15, 'three days ago');
  assert.equal(u.days.reduce((s, x) => s + x.tokens, 0), 1715, 'the 40-day-old turn is not drawn');
});

test('conversation list: rows of agy conversations list, active first', () => {
  const sample = [
    'Saved conversations: 2 (total 25.0 MB)',
    '',
    'ID                                    SIZE     MODIFIED          STATUS  TITLE',
    '11111111-1111-1111-1111-111111111111  4.0 MB   2026-12-02 18:50  idle    Older idle chat',
    '22222222-2222-2222-2222-222222222222  21.0 MB  2026-12-02 18:48  active  Active session',
  ].join('\n');
  const parsed = parseConversations(sample);
  assert.equal(parsed.total, 2);
  assert.deepEqual(parsed.items.map((c) => [c.title, c.active, c.modified]), [
    ['Active session', true, '2026-12-02 18:48'], ['Older idle chat', false, '2026-12-02 18:50'],
  ]);
});

test('routes: every mutation is in the CSRF lists; the ingest, a new turn and the link stay on the PC', async () => {
  const server = await fs.readFile(path.join(here, '..', 'server.js'), 'utf8');
  const remote = await fs.readFile(path.join(here, '..', 'paired', 'remote-access.js'), 'utf8');
  const { routes } = require('../antigravity/routes.js');
  for (const key of Object.keys(routes).filter((k) => k.startsWith('POST '))) {
    const p = key.slice(5);
    assert.ok(server.includes(`'${p}'`), 'server.js CSRF_MUTATION_PATHS: ' + p);
    assert.ok(remote.includes(`'${p}'`), 'remote-access.js DEFAULT_GET_MUTATORS: ' + p);
  }
  for (const p of ['event', 'permission', 'ask', 'link', 'unlink']) assert.ok(REMOTE_DENY.has('/api/antigravity/' + p), p);
  for (const p of ['decide', 'cancel']) assert.ok(!REMOTE_DENY.has('/api/antigravity/' + p), p + ' answers from a phone too');
});

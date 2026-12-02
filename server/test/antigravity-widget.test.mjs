import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseUsage, parseModels, parseConversations } = require('../antigravity/antigravity-service.js');
const { applyHook, awaitApproval, decide, snapshot } = require('../antigravity/agy-bridge.js');
const { parseTranscriptJsonl } = require('../antigravity/agy-history.js');
const { parseUsageLines } = require('../antigravity/agy-usage-local.js');

test('parseModels: extracts model IDs from plain or tabular agy models output', () => {
  const sample = 'NAME\tID\nGemini 4 Hydrogen\tgemini-4-hydrogen-medium\n- claude-sonnet-4-6\n';
  assert.deepEqual(parseModels(sample), ['gemini-4-hydrogen-medium', 'claude-sonnet-4-6']);
});

test('parseUsage: parses Gemini and Claude/GPT quota windows and ignores 1970 reset', () => {
  const sample = [
    'Gemini Models\tWeekly Limit Remaining\t90%\t2026-12-08T09:53:14Z',
    'Gemini Models\tFive Hour Limit Remaining\t95%\t2026-12-02T20:15:31Z',
    'Claude and GPT models\tWeekly Limit Remaining\t100%\t1970-01-01T00:00:00Z',
    'Claude and GPT models\tFive Hour Limit Remaining\t80%\t2026-12-02T21:00:00Z',
  ].join('\n');
  assert.deepEqual(parseUsage(sample), {
    gemini: {
      weekly: { remainingPct: 90, resetAt: '2026-12-08T09:53:14Z' },
      fiveHour: { remainingPct: 95, resetAt: '2026-12-02T20:15:31Z' },
    },
    claudeGpt: {
      weekly: { remainingPct: 100, resetAt: '' },
      fiveHour: { remainingPct: 80, resetAt: '2026-12-02T21:00:00Z' },
    },
  });
  assert.equal(parseUsage(''), null);
});

test('parseConversations: sorts active first and extracts count, size, modified, title', () => {
  const sample = [
    'Saved conversations: 2 (total 25.0 MB)',
    '',
    'ID                                    SIZE     MODIFIED          STATUS  TITLE',
    '11111111-1111-1111-1111-111111111111  4.0 MB   2026-12-02 18:50  idle    Older idle chat',
    '22222222-2222-2222-2222-222222222222  21.0 MB  2026-12-02 18:48  active  Active session',
  ].join('\n');
  const parsed = parseConversations(sample);
  assert.equal(parsed.totalCount, 2);
  assert.equal(parsed.totalSize, '25.0 MB');
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].status, 'active');
  assert.equal(parsed.items[0].title, 'Active session');
  assert.equal(parsed.items[1].status, 'idle');
});

test('agy-bridge: tracks SessionStart, PreToolUse, PostToolUse live state', () => {
  applyHook({
    conversationId: 'conv-live-1',
    hookEventName: 'SessionStart',
    cwd: '/workspace/Xenon',
    modelName: 'gemini-4-hydrogen-medium',
    lastUserInput: 'Fix performance',
  });
  let s = snapshot();
  assert.equal(s.activeCount, 1);
  assert.equal(s.sessions[0].project, 'Xenon');
  assert.equal(s.sessions[0].tool, '');

  applyHook({ conversationId: 'conv-live-1', hookEventName: 'PreToolUse', toolName: 'run_command' });
  s = snapshot();
  assert.equal(s.sessions[0].tool, 'run_command');

  applyHook({ conversationId: 'conv-live-1', hookEventName: 'PostToolUse', toolName: 'run_command' });
  s = snapshot();
  assert.equal(s.sessions[0].tool, '');
});

test('agy-bridge: awaitApproval holds side-effecting tools until decide()', async () => {
  const safe = await awaitApproval({ toolCall: { name: 'read_file', args: { Path: 'a.txt' } } });
  assert.equal(safe.decision, 'allow');

  const pending = awaitApproval({
    conversationId: 'conv-perm-1',
    cwd: '/workspace/Xenon',
    toolCall: { name: 'run_command', args: { CommandLine: 'cmd /c date /t' } },
  });
  const s = snapshot();
  assert.equal(s.approvals.length, 1);
  assert.equal(s.approvals[0].summary, 'cmd /c date /t');
  assert.equal(decide(s.approvals[0].id, false, 'Nope').ok, true);
  assert.deepEqual(await pending, { decision: 'deny', reason: 'Nope' });
});

test('agy-history: parses transcript.jsonl into user and agent turns', () => {
  const sample = [
    JSON.stringify({ type: 'USER_INPUT', content: '<USER_REQUEST>\nHello agy\n</USER_REQUEST>\n<ADDITIONAL_METADATA>ignored</ADDITIONAL_METADATA>' }),
    JSON.stringify({ type: 'PLANNER_RESPONSE', tool_calls: [{ name: 'read_file' }] }),
    JSON.stringify({ type: 'GENERIC', content: 'file contents' }),
    JSON.stringify({ type: 'PLANNER_RESPONSE', content: 'Done reading.' }),
  ].join('\n');
  assert.deepEqual(parseTranscriptJsonl(sample), [
    { role: 'user', text: 'Hello agy' },
    { role: 'agent', text: 'Done reading.', tools: ['read_file'] },
  ]);
});

test('agy-usage-local: parses token counts and model from transcript lines', () => {
  const sample = [
    JSON.stringify({ type: 'USER_INPUT', content: 'hi' }),
    JSON.stringify({ type: 'PLANNER_RESPONSE', model: 'gemini-4-hydrogen-medium', created_at: '2026-12-02T10:15:30Z', input_tokens: 1000, cache_read_tokens: 500, output_tokens: 200 }),
  ].join('\n');
  const rows = parseUsageLines(sample);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].model, 'gemini-4-hydrogen-medium');
  assert.equal(rows[0].input, 1000);
  assert.equal(rows[0].cacheRead, 500);
  assert.equal(rows[0].output, 200);
});

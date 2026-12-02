'use strict';
/**
 * In-memory live state of running Antigravity sessions and pending `PreToolUse`
 * permission approvals fed by lifecycle hooks forwarded from `agy-hook.js`.
 */

const crypto = require('node:crypto');
const path = require('node:path');

const MAX_SESSIONS = 16;
const WORKING_IDLE_MS = 20_000;
const STALE_MS = 10 * 60_000;
const APPROVAL_TIMEOUT_MS = 110_000;
const SAFE_TOOLS = new Set([
  'read_file', 'view_file', 'view_file_outline', 'view_code_item',
  'find_by_name', 'grep_search', 'list_dir',
]);

const _sessions = new Map();
const _approvals = new Map();

function folderOf(cwd, workspaces) {
  const p = String(cwd || (Array.isArray(workspaces) && workspaces[0]) || '').trim();
  return p ? path.basename(p).slice(0, 60) : '';
}

function toolInfo(ev) {
  const tc = ev && ev.toolCall && typeof ev.toolCall === 'object' ? ev.toolCall : null;
  const name = String((tc && tc.name) || ev.toolName || ev.tool_name || ev.tool || '').slice(0, 48);
  const args = (tc && tc.args && typeof tc.args === 'object') ? tc.args : (ev.args && typeof ev.args === 'object' ? ev.args : {});
  const summary = String(
    args.CommandLine || args.Path || args.AbsolutePath || args.TargetFile || args.Query || '',
  ).replace(/\s+/g, ' ').trim().slice(0, 200);
  return { name, args, summary };
}

/** Updates or inserts a live session entry from an incoming hook payload. */
function applyHook(ev) {
  if (!ev || typeof ev !== 'object') return;
  const id = String(ev.conversationId || ev.conversation_id || '').trim();
  if (!id) return;
  const now = Date.now();
  const prev = _sessions.get(id) || {
    id, project: '', model: '', prompt: '', tool: '', state: 'working', updatedAt: now,
  };
  const event = String(ev.hookEventName || ev.hook_event_name || '');
  const project = folderOf(ev.cwd, ev.workspacePaths) || prev.project;
  const model = String(ev.modelName || ev.model || prev.model || '').slice(0, 60);
  const prompt = String(ev.lastUserInput || prev.prompt || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  const { name } = toolInfo(ev);
  let tool = prev.tool;
  if (event === 'SessionStart') tool = '';
  else if (event === 'PreToolUse') tool = name || 'tool';
  else if (event === 'PostToolUse') tool = '';

  _sessions.set(id, { id, project, model, prompt, tool, state: 'working', updatedAt: now });
  if (_sessions.size > MAX_SESSIONS) {
    let oldestKey = null, oldestAt = Infinity;
    for (const [k, v] of _sessions) {
      if (v.updatedAt < oldestAt) { oldestAt = v.updatedAt; oldestKey = k; }
    }
    if (oldestKey) _sessions.delete(oldestKey);
  }
}

/**
 * Holds a `PreToolUse` hook until the user clicks Allow/Deny in the widget.
 * Read-only tools (unless bypassing the sandbox) are auto-allowed immediately.
 */
function awaitApproval(ev) {
  const { name, args, summary } = toolInfo(ev);
  if (!name || (SAFE_TOOLS.has(name) && !args.BypassSandbox)) {
    return Promise.resolve({ decision: 'allow' });
  }
  const id = 'ap_' + crypto.randomBytes(6).toString('hex');
  const now = Date.now();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      _approvals.delete(id);
      resolve({ decision: 'ask' });
    }, APPROVAL_TIMEOUT_MS);
    _approvals.set(id, {
      id,
      conversationId: String(ev.conversationId || ev.conversation_id || ''),
      project: folderOf(ev.cwd, ev.workspacePaths),
      model: String(ev.modelName || ev.model || '').slice(0, 48),
      tool: name,
      summary,
      createdAt: now,
      expiresAt: now + APPROVAL_TIMEOUT_MS,
      resolve: (res) => { clearTimeout(timer); _approvals.delete(id); resolve(res); },
    });
  });
}

/** Resolves a pending permission approval from the widget UI (`allow` or `deny`). */
function decide(id, allow, reason = '') {
  const item = _approvals.get(String(id || ''));
  if (!item) return { ok: false, error: 'not_found' };
  item.resolve(allow ? { decision: 'allow' } : { decision: 'deny', reason: String(reason || 'Denied from Xenon') });
  return { ok: true };
}

/** Returns active/idle sessions and pending permission approvals, pruning stale entries. */
function snapshot(now = Date.now()) {
  const list = [];
  for (const [k, s] of _sessions) {
    const age = now - s.updatedAt;
    if (age > STALE_MS) { _sessions.delete(k); continue; }
    const active = s.tool ? true : age < WORKING_IDLE_MS;
    list.push({
      id: s.id, project: s.project, model: s.model, prompt: s.prompt,
      tool: active ? s.tool : '', state: active ? 'working' : 'idle', updatedAt: s.updatedAt,
    });
  }
  list.sort((a, b) => (a.state !== b.state ? (a.state === 'working' ? -1 : 1) : b.updatedAt - a.updatedAt));
  const approvals = [];
  for (const [k, a] of _approvals) {
    if (a.expiresAt <= now) { _approvals.delete(k); continue; }
    approvals.push({
      id: a.id, conversationId: a.conversationId, project: a.project,
      model: a.model, tool: a.tool, summary: a.summary, expiresAt: a.expiresAt,
    });
  }
  return { sessions: list, activeCount: list.filter((s) => s.state === 'working').length, approvals };
}

module.exports = { applyHook, awaitApproval, decide, snapshot };

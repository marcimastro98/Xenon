'use strict';
/**
 * Multi-turn Antigravity (`agy`) runner: keeps conversation threads in memory,
 * seeds resumed chats from `agy-history.js`, and continues them via `--conversation <id>`.
 */

const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { resolveAgy } = require('./antigravity-service.js');
const { loadHistory } = require('./agy-history.js');
const agyLink = require('./agy-link.js');

const MAX_PROMPT = 8000;
const MAX_THREADS = 12;
const MAX_MESSAGES = 40;
const RUN_TIMEOUT_MS = 180_000;
const CONV_ID_RE = /^[0-9a-f-]{8,64}$/i;
const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const MODES = new Set(['auto', 'accept-edits', 'plan']);
const EFFORTS = new Set(['low', 'medium', 'high']);

const _threads = new Map();
const _activeProcs = new Map();
const _starting = new Set();

function trimThreads() {
  while (_threads.size > MAX_THREADS) {
    const first = _threads.keys().next().value;
    const t = _threads.get(first);
    if (t && t.status === 'running') break;
    _threads.delete(first);
  }
}

/** Starts a new turn in an existing or fresh thread and streams `agy` JSON events into it. */
function startRun({ prompt, conversationId = '', threadId = '', model = '', mode = '', effort = '' } = {}) {
  const cleanPrompt = String(prompt || '').trim().slice(0, MAX_PROMPT);
  if (!cleanPrompt) return Promise.resolve({ ok: false, error: 'empty_prompt' });

  const convId = CONV_ID_RE.test(String(conversationId || '').trim()) ? String(conversationId).trim() : '';
  const rawModel = String(model || '').trim();
  const m = (rawModel && rawModel !== 'auto' && MODEL_RE.test(rawModel)) ? rawModel : '';
  const md = MODES.has(mode) ? mode : '';
  const ef = EFFORTS.has(effort) ? effort : '';
  const lockKey = String(threadId || convId || '');
  if (lockKey && (_starting.has(lockKey) || _activeProcs.has(lockKey))) {
    return Promise.resolve({ ok: false, error: 'busy' });
  }
  if (lockKey) _starting.add(lockKey);

  return resolveAgy().then(async (exe) => {
    if (!exe) return { ok: false, error: 'not_installed' };
    if ((md || 'auto') !== 'plan' && !(await agyLink.isLinked())) {
      return { ok: false, error: 'link_required' };
    }

    const existingKey = (threadId && _threads.has(threadId)) ? threadId
      : (convId && _threads.has(convId)) ? convId : '';
    const tid = existingKey || convId || ('t' + crypto.randomBytes(6).toString('hex'));
    if (_activeProcs.has(tid)) return { ok: false, error: 'busy' };
    let thread = _threads.get(tid);
    if (!thread) {
      const prior = convId ? (await loadHistory(convId)).slice(-(MAX_MESSAGES - 2)) : [];
      thread = {
        id: tid,
        conversationId: convId,
        title: cleanPrompt.slice(0, 80),
        model: m,
        mode: md || 'auto',
        effort: ef || 'medium',
        status: 'idle',
        error: '',
        messages: prior,
        updatedAt: Date.now(),
      };
    }
    thread.model = (!rawModel || rawModel === 'auto') ? '' : (m || thread.model);
    if (md) thread.mode = md;
    if (ef) thread.effort = ef;
    if (thread.status === 'running' || _activeProcs.has(tid)) return { ok: false, error: 'busy' };

    thread.status = 'running';
    thread.error = '';
    thread.updatedAt = Date.now();
    thread.messages.push({ role: 'user', text: cleanPrompt });
    const agentMsg = { role: 'agent', text: '', tools: [] };
    thread.messages.push(agentMsg);
    if (thread.messages.length > MAX_MESSAGES) thread.messages = thread.messages.slice(-MAX_MESSAGES);
    _threads.set(tid, thread);
    trimThreads();

    const args = ['--output-format', 'stream-json', '--disable-slash-commands'];
    const useConv = thread.conversationId || convId;
    if (useConv) args.push('--conversation', useConv);
    if (thread.model && thread.model !== 'auto') args.push('--model', thread.model);
    if (thread.mode && thread.mode !== 'auto') args.push('--mode', thread.mode);
    if (thread.effort) args.push('--effort', thread.effort);
    args.push('--print=' + cleanPrompt);

    let child;
    try {
      child = spawn(exe.cmd, exe.pre.concat(args), { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      thread.status = 'error';
      thread.error = String((e && e.message) || e);
      return { ok: false, error: 'spawn_failed' };
    }

    const proc = { child, timer: null };
    proc.timer = setTimeout(() => {
      if (_activeProcs.get(tid) === proc && thread.status === 'running') {
        thread.status = 'error';
        thread.error = 'timeout';
        try { child.kill(); } catch { /* gone */ }
      }
    }, RUN_TIMEOUT_MS);
    _activeProcs.set(tid, proc);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    let buf = '', errBuf = '';
    const handleLine = (line) => {
      let e;
      try { e = JSON.parse(line); } catch { return; }
      if (!e || typeof e !== 'object') return;
      if (e.conversation_id && !thread.conversationId) {
        thread.conversationId = String(e.conversation_id);
      }
      if (e.event === 'step_update' && e.step_update) {
        if (typeof e.step_update.text_delta === 'string') agentMsg.text += e.step_update.text_delta;
        if (e.step_update.tool_name && !agentMsg.tools.includes(e.step_update.tool_name)) {
          agentMsg.tools.push(String(e.step_update.tool_name));
        }
        thread.updatedAt = Date.now();
      } else if (e.event === 'result' && e.result) {
        if (e.result.status === 'SUCCESS') {
          if (typeof e.result.response === 'string' && e.result.response.trim()) agentMsg.text = e.result.response.trim();
          thread.status = 'done';
        } else {
          thread.status = 'error';
          thread.error = String(e.result.error || e.result.status || 'failed');
        }
        thread.updatedAt = Date.now();
      }
    };

    child.stdout.on('data', (d) => {
      if (_activeProcs.get(tid) !== proc) return;
      buf += d;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line) handleLine(line);
      }
    });
    child.stderr.on('data', (d) => {
      if (_activeProcs.get(tid) !== proc) return;
      if (errBuf.length < 4096) errBuf += d;
    });
    child.on('error', (e) => {
      clearTimeout(proc.timer);
      if (_activeProcs.get(tid) !== proc) return;
      _activeProcs.delete(tid);
      if (thread.status === 'running') {
        thread.status = 'error';
        thread.error = String((e && e.message) || e);
      }
    });
    child.on('close', (code) => {
      clearTimeout(proc.timer);
      if (_activeProcs.get(tid) !== proc) return;
      _activeProcs.delete(tid);
      if (buf.trim()) handleLine(buf.trim());
      if (thread.status === 'running') {
        if (code === 0 && agentMsg.text.trim()) thread.status = 'done';
        else {
          thread.status = 'error';
          thread.error = errBuf.trim().slice(-200) || `exit ${code}`;
        }
      }
      thread.updatedAt = Date.now();
    });

    return { ok: true, threadId: tid, conversationId: thread.conversationId };
  }).finally(() => { if (lockKey) _starting.delete(lockKey); });
}

function cancelRun(id) {
  const key = String(id || '');
  const thread = _threads.get(key);
  const proc = _activeProcs.get(key);
  if (!thread || thread.status !== 'running') return { ok: false };
  thread.status = 'cancelled';
  if (proc) {
    clearTimeout(proc.timer);
    try { proc.child.kill(); } catch { /* gone */ }
    _activeProcs.delete(key);
  }
  return { ok: true };
}

function listRuns() {
  return Array.from(_threads.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

module.exports = { startRun, cancelRun, listRuns };

'use strict';
// Turns the Antigravity tile starts: a new conversation, or the next turn of one agy already has
// (--conversation). agy runs headless (https://antigravity.google/docs/cli/headless/) with argv
// only, no shell; the prompt goes on stdin, never on the command line where other programs could
// read it. Always in agy's terminal sandbox. A conversation continues in the folder its own hooks
// reported (bridge.cwdFor); anything else runs in the empty private folder of ai/cli-places.js
// workDir(), so a turn from the tile never lands in Xenon's own install or a folder nobody chose.
// The mode is never left to agy's own setting, which may be one that runs every command unasked:
// accept-edits (it asks before a command; with the hooks linked the tile's card answers, without
// them headless agy refuses it) or plan. A flag an older agy lacks is dropped once it says so,
// the sandbox never (the same rule as ai/cli-antigravity.js).

const crypto = require('node:crypto');
const fsp = require('node:fs').promises;
const path = require('node:path');
const { spawn } = require('node:child_process');
const { resolveAntigravity, workDir } = require('../ai/cli-places.js');
const { childEnv, UNKNOWN_FLAG_RE } = require('../ai/cli-run.js');
const { antigravityInput, AGY_OPTIONAL } = require('../ai/cli-antigravity.js');

const MAX_PROMPT = 8000;
const MAX_THREADS = 12;
const MAX_MESSAGES = 40;
const MAX_RUNNING = 3;
const EXIT_WAIT_MS = 5000;
const MAX_TEXT = 20000;
const RUN_TIMEOUT_MS = 15 * 60 * 1000;
const PUSH_EVERY_MS = 300;
const ID_RE = /^[0-9A-Za-z-]{8,64}$/;
const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._:[\]-]{0,63}$/;
const MODES = new Set(['accept-edits', 'plan']);
const EFFORTS = new Set(['low', 'medium', 'high']);
const BASE_ARGS = Object.freeze(['--input-format', 'stream-json', '--output-format', 'stream-json', '--sandbox']);
const skipped = new Set();   // optional flags this PC's agy said it does not know

function argsFor({ conversationId, model, mode, effort }, skip = skipped) {
  const a = BASE_ARGS.concat('--mode=' + (MODES.has(mode) ? mode : 'accept-edits'));
  if (!skip.has('--disable-slash-commands')) a.push('--disable-slash-commands');
  if (conversationId) a.push('--conversation', conversationId);
  if (model) a.push('--model', model);
  if (effort && !skip.has('--effort')) a.push('--effort', effort);
  return a;
}

const lastLine = (text) => String(text || '').trim().split(/\r?\n/).pop().trim().slice(0, 200);

/** Calls onLine for each whole line of a stream; `rest()` is what came after the last newline. */
function lines(stream, onLine) {
  let buf = '';
  stream.setEncoding('utf8');
  stream.on('data', (d) => {
    buf += d;
    for (let nl = buf.indexOf('\n'); nl >= 0; nl = buf.indexOf('\n')) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line) onLine(line);
    }
    if (buf.length > 4 * 1024 * 1024) buf = '';
  });
  return { rest: () => buf.trim() };
}

async function isDir(p) {
  try { return (await fsp.stat(p)).isDirectory(); } catch { return false; }
}

/** One line of agy's stream-json into the thread; true when something the tile shows changed. */
function applyLine(thread, reply, line) {
  let e;
  try { e = JSON.parse(line); } catch { return false; }
  if (!e || typeof e !== 'object') return false;
  const conv = e.conversation_id || e.init?.conversation_id;
  if (typeof conv === 'string' && ID_RE.test(conv) && !thread.conversationId) thread.conversationId = conv;
  const step = e.event === 'step_update' && e.step_update && typeof e.step_update === 'object' ? e.step_update : null;
  if (step) {
    if (typeof step.text_delta === 'string') reply.text = (reply.text + step.text_delta).slice(-MAX_TEXT);
    const tool = typeof step.tool_name === 'string' ? step.tool_name.slice(0, 60) : '';
    if (tool && !reply.tools.includes(tool) && reply.tools.length < 12) reply.tools.push(tool);
    return true;
  }
  const r = e.event === 'result' && e.result && typeof e.result === 'object' ? e.result : null;
  if (!r) return false;
  if (r.status === 'SUCCESS') {
    if (typeof r.response === 'string' && r.response.trim()) reply.text = r.response.trim().slice(0, MAX_TEXT);
    thread.status = 'done';
  } else Object.assign(thread, { status: 'error', error: 'failed', note: lastLine(r.error || r.status) });
  return true;
}

/**
 * @param {{ bridge: { cwdFor: (id: string) => string }, loadHistory?: (id: string) => Promise<object[]>,
 *   onChange?: () => void, resolve?: () => Promise<{ cmd: string, pre: string[] } | null>, home?: () => Promise<string> }} deps
 */
function createRunner({ bridge, loadHistory = async () => [], onChange = () => {}, resolve = resolveAntigravity, home = workDir }) {
  const threads = new Map();
  const running = new Map();
  let pushTimer = null;
  const push = () => { if (!pushTimer) pushTimer = setTimeout(() => { pushTimer = null; onChange(); }, PUSH_EVERY_MS); };

  function trim() {
    for (const [id, t] of threads) {
      if (threads.size <= MAX_THREADS) break;
      if (t.status !== 'running') threads.delete(id);
    }
  }

  async function threadFor({ threadId, conversationId, prompt }) {
    const known = threads.get(threadId) || (conversationId && [...threads.values()].find((t) => t.conversationId === conversationId));
    if (known) return known;
    const prior = conversationId ? (await loadHistory(conversationId)).slice(-(MAX_MESSAGES - 2)) : [];
    const t = { id: 't' + crypto.randomBytes(6).toString('hex'), conversationId, title: prompt.slice(0, 80), folder: '', status: 'idle', error: '', messages: prior, updatedAt: Date.now() };
    threads.set(t.id, t);
    trim();
    return t;
  }

  /** Starts one turn; answers at once, the reply arrives through onChange. */
  async function start(body = {}) {
    const prompt = String(body.prompt || '').trim().slice(0, MAX_PROMPT);
    if (!prompt) return { ok: false, error: 'empty_prompt' };
    const conversationId = ID_RE.test(String(body.conversationId || '')) ? String(body.conversationId) : '';
    const model = MODEL_RE.test(String(body.model || '')) ? String(body.model) : '';
    const mode = MODES.has(body.mode) ? body.mode : 'accept-edits';
    const effort = EFFORTS.has(body.effort) ? body.effort : '';
    if (running.size >= MAX_RUNNING) return { ok: false, error: 'busy' };
    const exe = await resolve();
    if (!exe) return { ok: false, error: 'not_installed' };
    const thread = await threadFor({ threadId: String(body.threadId || ''), conversationId, prompt });
    // agy's answer is in a moment before its process exits: a turn sent then waits for that exit.
    const ending = running.get(thread.id);
    if (ending && thread.status !== 'running') await Promise.race([ending.closed, new Promise((r) => setTimeout(r, EXIT_WAIT_MS))]);
    if (running.has(thread.id) || thread.status === 'running') return { ok: false, error: 'busy' };
    const known = bridge.cwdFor(thread.conversationId);
    const cwd = known && await isDir(known) ? known : await home();
    thread.folder = cwd === known ? path.basename(cwd).slice(0, 60) : '';
    run(exe, thread, prompt, { conversationId: thread.conversationId, model, mode, effort }, cwd);
    return { ok: true, threadId: thread.id };
  }

  function run(exe, thread, prompt, opts, cwd) {
    const reply = { role: 'agent', text: '', tools: [] };
    thread.messages.push({ role: 'user', text: prompt }, reply);
    thread.messages = thread.messages.slice(-MAX_MESSAGES);
    Object.assign(thread, { status: 'running', error: '', note: '', updatedAt: Date.now() });
    attempt(exe, thread, reply, prompt, opts, cwd);
  }

  function attempt(exe, thread, reply, prompt, opts, cwd) {
    let child;
    try {
      child = spawn(exe.cmd, exe.pre.concat(argsFor(opts)), { cwd, env: childEnv('antigravity'), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch {
      Object.assign(thread, { status: 'error', error: 'spawn_failed' });
      push();
      return;
    }
    /** @type {{ child: import('node:child_process').ChildProcess, cancelled: boolean, timedOut: boolean, timer?: NodeJS.Timeout, exited?: () => void, closed?: Promise<void> }} */
    const job = { child, cancelled: false, timedOut: false };
    job.closed = new Promise((r) => { job.exited = r; });
    job.timer = setTimeout(() => { job.timedOut = true; child.kill(); }, RUN_TIMEOUT_MS);
    running.set(thread.id, job);
    let err = '';
    const out = lines(child.stdout, (line) => { if (applyLine(thread, reply, line)) { thread.updatedAt = Date.now(); push(); } });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (d) => { if (err.length < 4096) err += d; });
    child.stdin.on('error', () => { /* agy closed its input early: its exit says why */ });
    child.stdin.end(antigravityInput('', prompt));
    const finish = (code) => {
      if (running.get(thread.id) !== job) return;
      running.delete(thread.id);
      job.exited?.();
      clearTimeout(job.timer);
      const flag = code !== 0 && !reply.text && !job.cancelled && (UNKNOWN_FLAG_RE.exec(err) || [])[1];
      if (flag && AGY_OPTIONAL.includes(flag) && !skipped.has(flag)) {
        skipped.add(flag);
        attempt(exe, thread, reply, prompt, opts, cwd);
        return;
      }
      if (out.rest()) applyLine(thread, reply, out.rest());
      settleThread(thread, reply, job, code, err);
      push();
    };
    child.on('error', () => finish(-1));
    child.on('close', finish);
  }

  function settleThread(thread, reply, job, code, err) {
    thread.updatedAt = Date.now();
    if (thread.status !== 'running') return;
    if (job.cancelled) thread.status = 'cancelled';
    else if (job.timedOut) Object.assign(thread, { status: 'error', error: 'timeout' });
    else if (code === 0 && reply.text.trim()) thread.status = 'done';
    else Object.assign(thread, { status: 'error', error: 'failed', note: lastLine(err) });
  }

  function cancel(threadId) {
    const job = running.get(String(threadId));
    if (!job) return false;
    job.cancelled = true;
    job.child.kill();
    return true;
  }

  function snapshot() {
    return [...threads.values()].sort((a, b) => b.updatedAt - a.updatedAt).map((t) => ({
      id: t.id, conversationId: t.conversationId, title: t.title, folder: t.folder,
      status: t.status, error: t.error, note: t.note || '', messages: t.messages, updatedAt: t.updatedAt,
    }));
  }

  return {
    start, cancel, snapshot,
    stop: () => { clearTimeout(pushTimer); for (const id of [...running.keys()]) cancel(id); },
    get activeCount() { return running.size; },
  };
}

module.exports = { createRunner, argsFor, applyLine, BASE_ARGS };

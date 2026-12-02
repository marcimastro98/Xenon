'use strict';
// What Antigravity sessions on this PC are doing, and the tool calls waiting on a person, fed by
// the hooks link.js installs (through hook.js). The twin of codex/codex-bridge.js, with the same
// promises: a card answers only with an explicit tap; every other way out (the wait running out,
// too many waiting, nobody looking, a closed socket, shutdown) is NO decision, which agy treats
// as if Xenon were not there. Only short, clamped words leave this file: a folder's name, never
// its path; a command in full or not at all.

const crypto = require('node:crypto');
const path = require('node:path');
const { DESTRUCTIVE_RE, PUBLISH_RE, NETWORK_RE } = require('../claude-code/bridge-risk.js');

const WAIT_MS = 80 * 1000;          // hook.js gives up at 95 s, agy at WAIT_MS + 15 s
const MAX_PENDING = 8;
const MAX_SESSIONS = 16;
const IDLE_AFTER_MS = 20 * 1000;
const STALE_MS = 10 * 60 * 1000;
// Tools that only read this PC's files, and agy's question to the user: no card, agy decides.
const NO_CARD = new Set(['read_file', 'view_file', 'view_file_outline', 'view_code_item',
  'find_by_name', 'grep_search', 'list_dir', 'ask_question']);
const ARG_KEYS = ['CommandLine', 'command', 'TargetFile', 'AbsolutePath', 'Path', 'path', 'file_path', 'Url', 'url', 'Query', 'query'];
// What a card shows is exactly what it asks about, never rewritten. A cut command would show a
// harmless start while the rest ran unseen, so a longer one, one with more lines than a card draws,
// one padded with blank lines or long runs of spaces or tabs (they could push the rest out of
// sight), or one whose argument the card cannot name, gets no card: agy asks in its own terminal.
const MAX_DETAIL = 800;
const MAX_LINES = 8;
const PADDING_RE = /\n[ \t]*\n|[ \t]{9,}|\t\t/;
// What the card draws as itself is a list, so the card reads as what runs: printable ASCII, line
// breaks and tabs, letters, digits, punctuation and symbols of any script, and up to two marks on a
// letter (an accent, as a Mac folder name spells it). Everything else is drawn as its code: other
// spaces, controls, formats, unassigned or private code points, piled-up marks, and what Unicode
// says renders as nothing (fillers, tag letters, selectors) or the blank braille cell.
const SHOWN_RE = /^[\x20-\x7e\n\t\p{L}\p{N}\p{P}\p{S}]$/u;
const BLANK_RE = /^[\p{Default_Ignorable_Code_Point}\u2800]$/u;
const MARK_RE = /^\p{M}$/u;
const MAX_MARKS = 2;
const codeOf = (c) => {
  const hex = c.codePointAt(0).toString(16);
  return hex.length > 4 ? '\\u{' + hex + '}' : '\\u' + hex.padStart(4, '0');
};
function visible(text) {
  let out = '';
  let marks = -1;   // marks drawn on the letter before; -1 when the last thing drawn was no letter
  for (const c of text) {
    const mark = MARK_RE.test(c);
    const draw = !BLANK_RE.test(c) && (mark ? marks >= 0 && marks < MAX_MARKS : SHOWN_RE.test(c));
    out += draw ? c : codeOf(c);
    if (mark) marks = draw ? marks + 1 : -1;
    else marks = draw && /^\p{L}$/u.test(c) ? 0 : -1;
  }
  return out;
}

const clamp = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
/** The command as the card draws it, or '' when the card must not (see above). */
function shown(v) {
  const text = v.trim();
  if (text.length > MAX_DETAIL || text.split('\n').length > MAX_LINES || PADDING_RE.test(text)) return '';
  const out = visible(text);
  return out.length > MAX_DETAIL ? '' : out;
}

function toolOf(ev) {
  const tc = typeof ev?.toolCall === 'object' && ev.toolCall ? ev.toolCall : {};
  const args = tc.args && typeof tc.args === 'object' ? tc.args : {};
  const key = ARG_KEYS.find((k) => typeof args[k] === 'string' && args[k].trim());
  // The risk words read every text argument, not only the one shown.
  const all = Object.values(args).filter((v) => typeof v === 'string').join('\n');
  return { name: clamp(tc.name || ev?.toolName, 60), detail: key ? shown(args[key]) : '', all };
}

/** What the card says about a call, from its tool and argument only. It describes, never decides. */
function riskOf(name, detail) {
  const out = [];
  if (name === 'run_command' && DESTRUCTIVE_RE.test(detail)) out.push('irreversible');
  if (name === 'run_command' && PUBLISH_RE.test(detail)) out.push('publish');
  else if (name === 'read_url_content' || name === 'search_web' || (name === 'run_command' && NETWORK_RE.test(detail))) out.push('network');
  return out;
}

/** @param {{ wanted?: () => boolean, onChange?: () => void, now?: () => number }} [deps] */
function createBridge({ wanted = () => false, onChange = () => {}, now = Date.now } = {}) {
  const sessions = new Map();
  const pending = new Map();

  function folderOf(ev) {
    const ws = Array.isArray(ev.workspacePaths) ? ev.workspacePaths.find((p) => typeof p === 'string' && p) : '';
    const dir = typeof ev.cwd === 'string' && ev.cwd ? ev.cwd : ws || '';
    return path.isAbsolute(dir) ? dir : '';
  }

  function applyHook(ev) {
    const id = ev && typeof ev.conversationId === 'string' ? ev.conversationId.trim() : '';
    if (!/^[0-9A-Za-z-]{8,64}$/.test(id)) return;
    const event = String(ev.hookEventName || '');
    const prev = sessions.get(id) || { id, cwd: '', model: '', tool: '', state: 'working', updatedAt: 0 };
    const cwd = folderOf(ev) || prev.cwd;
    const tool = event === 'PreToolUse' ? toolOf(ev).name : event === 'Stop' || event === 'SessionStart' ? '' : prev.tool;
    sessions.delete(id);
    sessions.set(id, { id, cwd, model: clamp(ev.modelName, 60) || prev.model, tool, state: event === 'Stop' ? 'idle' : 'working', updatedAt: now() });
    while (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
    onChange();
  }

  function settle(id, behavior) {
    const p = pending.get(id);
    if (!p) return false;
    pending.delete(id);
    clearTimeout(p.timer);
    p.resolve(behavior);
    onChange();
    return true;
  }

  /** A tool call that waits on a person, or null: agy then goes on as if Xenon were not there. */
  function requestPermission(ev) {
    applyHook(ev);
    const { name, detail, all } = toolOf(ev);
    if (!name || NO_CARD.has(name) || !wanted() || pending.size >= MAX_PENDING) return null;
    if (!detail) return null;
    const id = crypto.randomBytes(8).toString('hex');
    const s = sessions.get(String(ev.conversationId || '').trim());
    const card = {
      id, tool: name, detail, risk: riskOf(name, all),
      project: s?.cwd ? path.basename(s.cwd).slice(0, 60) : '', model: s?.model || '',
      createdAt: now(), expiresAt: now() + WAIT_MS,
    };
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    pending.set(id, { card, resolve, timer: setTimeout(() => settle(id, null), WAIT_MS) });
    onChange();
    return { id, promise };
  }

  /** A tap: allow, deny, or handback ("answer in agy": no decision, at once). */
  function decide(id, behavior) {
    if (!['allow', 'deny', 'handback'].includes(behavior)) return false;
    return settle(String(id), behavior === 'handback' ? null : behavior);
  }

  function snapshot() {
    const t = now();
    for (const [id, s] of sessions) if (t - s.updatedAt > STALE_MS) sessions.delete(id);
    const list = [...sessions.values()].reverse().map((s) => ({
      id: s.id, project: s.cwd ? path.basename(s.cwd).slice(0, 60) : '', model: s.model, tool: s.tool,
      state: s.state === 'working' && !s.tool && t - s.updatedAt > IDLE_AFTER_MS ? 'idle' : s.state,
      updatedAt: s.updatedAt,
    }));
    return { sessions: list, approvals: [...pending.values()].map((p) => p.card) };
  }

  return {
    applyHook, requestPermission, decide, snapshot,
    cancel: (id) => settle(String(id), null),
    cwdFor: (id) => sessions.get(String(id))?.cwd || '',
    knows: (id) => sessions.has(String(id)),
    stop: () => { for (const id of [...pending.keys()]) settle(id, null); },
    get pendingCount() { return pending.size; },
  };
}

/** What hook.js prints for agy: a person's yes or no, or nothing at all. */
function toHookOutput(behavior) {
  if (behavior === 'allow') return { decision: 'auto_approve' };
  if (behavior === 'deny') return { decision: 'deny', reason: 'Refused from Xenon' };
  return {};
}

module.exports = { createBridge, toHookOutput, riskOf, WAIT_MS, NO_CARD };

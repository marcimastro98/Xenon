'use strict';
/**
 * Reads saved Antigravity conversation transcripts from
 * `~/.gemini/<app>/brain/<id>/.system_generated/logs/transcript.jsonl` so clicking a chat
 * in the Chats tab restores its message history in Live.
 */

const fs = require('node:fs');
const fsp = fs.promises;
const os = require('node:os');
const path = require('node:path');

const CONV_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;
const MAX_HISTORY_MESSAGES = 40;
const _metaCache = new Map();

/** Strips system-injected metadata tags and extracts the user's prompt text. */
function extractUserText(raw) {
  const s = String(raw || '');
  const m = s.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i);
  if (m) return m[1].trim();
  return s
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, '')
    .replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/gi, '')
    .trim();
}

/**
 * Parses `transcript.jsonl` into `{ role, text, tools }` turns.
 * Consecutive `PLANNER_RESPONSE` steps (e.g. tool call followed by reply) are merged
 * into a single agent turn so the chat thread stays compact.
 */
function parseTranscriptJsonl(raw) {
  const messages = [];
  for (const line of String(raw || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (!entry || typeof entry !== 'object') continue;

    if (entry.type === 'USER_INPUT') {
      const text = extractUserText(entry.content);
      if (text) messages.push({ role: 'user', text });
    } else if (entry.type === 'PLANNER_RESPONSE') {
      const tools = Array.isArray(entry.tool_calls)
        ? entry.tool_calls.map((tc) => tc && tc.name).filter(Boolean).map(String)
        : [];
      const text = typeof entry.content === 'string' ? entry.content.trim() : '';
      if (!text && !tools.length) continue;
      const last = messages[messages.length - 1];
      if (last && last.role === 'agent') {
        for (const t of tools) {
          if (!last.tools.includes(t)) last.tools.push(t);
        }
        if (text) last.text = last.text ? `${last.text}\n\n${text}` : text;
      } else {
        messages.push({ role: 'agent', text, tools: Array.from(new Set(tools)) });
      }
    }
  }
  return messages.slice(-MAX_HISTORY_MESSAGES);
}

/** Loads and parses the transcript for `conversationId`, returning `[]` if missing or invalid. */
async function loadHistory(conversationId, { baseDirs } = {}) {
  const id = String(conversationId || '').trim();
  if (!CONV_ID_RE.test(id)) return [];
  const roots = Array.isArray(baseDirs) && baseDirs.length ? baseDirs : [
    path.join(os.homedir(), '.gemini', 'antigravity-cli', 'brain'),
    path.join(os.homedir(), '.gemini', 'antigravity', 'brain'),
  ];
  for (const root of roots) {
    const file = path.join(root, id, '.system_generated', 'logs', 'transcript.jsonl');
    try {
      const raw = await fs.promises.readFile(file, 'utf8');
      return parseTranscriptJsonl(raw);
    } catch { /* try next root */ }
  }
  return [];
}

function fmtLocalDate(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Lists CLI brain transcripts with cached first-prompt titles so `Chats` matches `agy` CLI. */
async function listBrainConversations({ baseDirs } = {}) {
  const roots = Array.isArray(baseDirs) && baseDirs.length ? baseDirs : [
    path.join(os.homedir(), '.gemini', 'antigravity-cli', 'brain'),
    path.join(os.homedir(), '.gemini', 'antigravity', 'brain'),
  ];
  const out = [];
  for (const root of roots) {
    const dirs = await fsp.readdir(root, { withFileTypes: true }).catch(() => []);
    for (const dir of dirs) {
      if (!dir.isDirectory() || !CONV_ID_RE.test(dir.name)) continue;
      const file = path.join(root, dir.name, '.system_generated', 'logs', 'transcript.jsonl');
      const st = await fsp.stat(file).catch(() => null);
      if (!st || !st.isFile()) continue;
      const prev = _metaCache.get(file);
      let title = prev && prev.mtimeMs === st.mtimeMs && prev.size === st.size ? prev.title : null;
      if (title == null) {
        const raw = await fsp.readFile(file, 'utf8').catch(() => '');
        const first = parseTranscriptJsonl(raw).find((m) => m.role === 'user');
        title = first ? first.text.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
        _metaCache.set(file, { mtimeMs: st.mtimeMs, size: st.size, title });
      }
      out.push({
        id: dir.name,
        title,
        modified: fmtLocalDate(st.mtimeMs),
        size: st.size >= 1048576 ? `${(st.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(st.size / 1024))} KB`,
        status: 'idle',
      });
    }
  }
  return out;
}

module.exports = { parseTranscriptJsonl, loadHistory, listBrainConversations };

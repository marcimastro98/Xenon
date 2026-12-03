'use strict';
// Antigravity's own records on this PC, read and never written: the transcript of each
// conversation, at <app data>/brain/<id>/.system_generated/logs/transcript.jsonl (the path agy
// hands its hooks, https://antigravity.google/docs/hooks/; the CLI's app data is
// ~/.gemini/antigravity-cli, the desktop app's ~/.gemini/antigravity). Their line format is not
// documented, so every reader here takes what it recognises and skips the rest: an unknown shape
// shows less, never breaks the tile. An id is checked against a strict shape before any path is
// built, and only a bounded part of a file is read.

const fs = require('node:fs');
const fsp = fs.promises;
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');

const ID_RE = /^[0-9A-Za-z-]{8,64}$/;
const HISTORY_TAIL_BYTES = 2 * 1024 * 1024;
const MAX_MESSAGES = 40;
const MAX_TEXT = 20000;
const MAX_DIRS = 400;
const DAY_MS = 86400000;

function brainRoots(home = os.homedir()) {
  return [path.join(home, '.gemini', 'antigravity-cli', 'brain'), path.join(home, '.gemini', 'antigravity', 'brain')];
}
const transcriptOf = (root, id) => path.join(root, id, '.system_generated', 'logs', 'transcript.jsonl');

/** The person's words, without the tags agy wraps around them. */
function userText(raw) {
  const s = String(raw || '');
  const m = /<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i.exec(s);
  if (m) return m[1].trim();
  return s.replace(/<(ADDITIONAL_METADATA|USER_SETTINGS_CHANGE)>[\s\S]*?<\/\1>/gi, '').trim();
}

/** Transcript lines into turns; a reply split over steps reads as one. */
function parseTurns(raw) {
  const out = [];
  for (const line of String(raw || '').split(/\r?\n/)) {
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (!e || typeof e !== 'object') continue;
    if (e.type === 'USER_INPUT') {
      const text = userText(e.content).slice(0, MAX_TEXT);
      if (text) out.push({ role: 'user', text });
    } else if (e.type === 'PLANNER_RESPONSE') {
      const tools = Array.isArray(e.tool_calls) ? e.tool_calls.map((t) => t && typeof t.name === 'string' ? t.name.slice(0, 60) : '').filter(Boolean) : [];
      const text = typeof e.content === 'string' ? e.content.trim() : '';
      if (!text && !tools.length) continue;
      const last = out[out.length - 1];
      if (last && last.role === 'agent') {
        for (const t of tools) if (!last.tools.includes(t) && last.tools.length < 12) last.tools.push(t);
        if (text) last.text = (last.text ? last.text + '\n\n' + text : text).slice(0, MAX_TEXT);
      } else out.push({ role: 'agent', text: text.slice(0, MAX_TEXT), tools: [...new Set(tools)].slice(0, 12) });
    }
  }
  return out.slice(-MAX_MESSAGES);
}

async function readTail(file, bytes) {
  const fh = await fsp.open(file, 'r');
  try {
    const { size } = await fh.stat();
    const start = Math.max(0, size - bytes);
    const buf = Buffer.alloc(size - start);
    await fh.read(buf, 0, buf.length, start);
    const text = buf.toString('utf8');
    return start > 0 ? text.slice(text.indexOf('\n') + 1) : text;
  } finally { await fh.close(); }
}

/** The last turns of one conversation, or [] for an unknown id or an unreadable file. */
/** @param {string} id @param {{ home?: string }} [where] */
async function loadHistory(id, { home } = {}) {
  if (!ID_RE.test(String(id || ''))) return [];
  for (const root of brainRoots(home)) {
    try { return parseTurns(await readTail(transcriptOf(root, id), HISTORY_TAIL_BYTES)); } catch { /* next */ }
  }
  return [];
}

// ── usage ────────────────────────────────────────────────────────────────────
// Tokens per local day and model, summed once per file and kept while its size and time stay.
const sums = new Map();

async function sumsOf(file, st) {
  const prev = sums.get(file);
  if (prev && prev.mtimeMs === st.mtimeMs && prev.size === st.size) return prev.rows;
  const rows = new Map();
  const lines = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.includes('output_tokens')) continue;
    let j;
    try { j = JSON.parse(line); } catch { continue; }
    const input = Number(j?.input_tokens) || 0;
    const cache = Number(j?.cache_read_tokens) || 0;
    const output = Number(j?.output_tokens) || 0;
    const at = Date.parse(j?.created_at);
    if (input + cache + output <= 0 || !Number.isFinite(at)) continue;
    const d = new Date(at);
    const key = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() + '|' + String(j.model || '').slice(0, 64);
    const r = rows.get(key) || { input: 0, cache: 0, output: 0 };
    r.input += input; r.cache += cache; r.output += output;
    rows.set(key, r);
  }
  sums.set(file, { mtimeMs: st.mtimeMs, size: st.size, rows });
  return rows;
}

const bucket = () => ({ total: 0, input: 0, cache: 0, output: 0 });
function add(b, r) { b.input += r.input; b.cache += r.cache; b.output += r.output; b.total += r.input + r.cache + r.output; }

const CHART_DAYS = 14;
const dayKey = (ms) => { const d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

/**
 * Today, 7 and 30 days (calendar days, local time), the four busiest models of the 30, and the
 * tokens of each of the last 14 days, oldest first, for the tile's chart.
 * @param {{ home?: string, now?: number }} [where]
 */
async function usage({ home, now = Date.now() } = {}) {
  const d = new Date(now);
  const today = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const from7 = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 6).getTime();
  const from30 = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 29).getTime();
  const out = { today: bucket(), sevenDays: bucket(), thirtyDays: bucket(), models: [], days: [] };
  const perDay = new Map(Array.from({ length: CHART_DAYS }, (_, i) => [dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - (CHART_DAYS - 1 - i)).getTime()), 0]));
  const byModel = new Map();
  const seen = new Set();
  for (const root of brainRoots(home)) {
    const dirs = await fsp.readdir(root, { withFileTypes: true }).catch(() => []);
    for (const dir of dirs.slice(0, MAX_DIRS)) {
      if (!dir.isDirectory() || !ID_RE.test(dir.name)) continue;
      const file = transcriptOf(root, dir.name);
      const st = await fsp.stat(file).catch(() => null);
      if (!st?.isFile() || now - st.mtimeMs > 31 * DAY_MS) continue;
      seen.add(file);
      for (const [key, r] of await sumsOf(file, st).catch(() => new Map())) {
        const [day, model] = [Number(key.slice(0, key.indexOf('|'))), key.slice(key.indexOf('|') + 1)];
        if (day < from30) continue;
        add(out.thirtyDays, r);
        if (day >= from7) add(out.sevenDays, r);
        if (day >= today) add(out.today, r);
        const k = dayKey(day);
        if (perDay.has(k)) perDay.set(k, perDay.get(k) + r.input + r.cache + r.output);
        if (model) { if (!byModel.has(model)) byModel.set(model, bucket()); add(byModel.get(model), r); }
      }
    }
  }
  for (const file of sums.keys()) if (!seen.has(file)) sums.delete(file);
  out.days = [...perDay].map(([date, tokens]) => ({ date, tokens }));
  out.models = [...byModel].map(([name, b]) => ({ name, ...b })).sort((a, b) => b.total - a.total).slice(0, 4);
  return out;
}

module.exports = { ID_RE, brainRoots, userText, parseTurns, loadHistory, usage };

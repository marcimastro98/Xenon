'use strict';
/**
 * Aggregates real Antigravity token usage (Today / 7d / 30d and per-model breakdown)
 * from local `transcript.jsonl` files, caching parsed file totals by `(mtimeMs, size)`.
 */

const fs = require('node:fs');
const fsp = fs.promises;
const os = require('node:os');
const path = require('node:path');

const DAY_MS = 86_400_000;
const _fileCache = new Map();

function emptyBucket() {
  return { total: 0, input: 0, cacheRead: 0, output: 0 };
}

function addEntry(bucket, e) {
  bucket.input += e.input;
  bucket.cacheRead += e.cacheRead;
  bucket.output += e.output;
  bucket.total += e.input + e.cacheRead + e.output;
}

function parseUsageLines(raw) {
  const entries = [];
  for (const line of String(raw || '').split(/\r?\n/)) {
    if (!line || !line.includes('output_tokens')) continue;
    let j;
    try { j = JSON.parse(line); } catch { continue; }
    if (!j || typeof j !== 'object') continue;
    const input = Number(j.input_tokens) || 0;
    const cacheRead = Number(j.cache_read_tokens) || 0;
    const output = Number(j.output_tokens) || 0;
    if (input + cacheRead + output <= 0) continue;
    const at = Date.parse(j.created_at || '');
    entries.push({
      at: Number.isFinite(at) ? at : 0,
      model: String(j.model || 'unknown').slice(0, 64),
      input,
      cacheRead,
      output,
    });
  }
  return entries;
}

async function readFileCached(file) {
  const st = await fsp.stat(file).catch(() => null);
  if (!st || !st.isFile()) return [];
  const prev = _fileCache.get(file);
  if (prev && prev.mtimeMs === st.mtimeMs && prev.size === st.size) return prev.entries;
  const raw = await fsp.readFile(file, 'utf8').catch(() => '');
  const entries = parseUsageLines(raw);
  _fileCache.set(file, { mtimeMs: st.mtimeMs, size: st.size, entries });
  return entries;
}

async function aggregateLocalUsage({ baseDirs, now = Date.now() } = {}) {
  const roots = Array.isArray(baseDirs) && baseDirs.length ? baseDirs : [
    path.join(os.homedir(), '.gemini', 'antigravity-cli', 'brain'),
    path.join(os.homedir(), '.gemini', 'antigravity', 'brain'),
  ];
  const d = new Date(now);
  const startOfToday = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const cutoff7 = now - 7 * DAY_MS;
  const cutoff30 = now - 30 * DAY_MS;

  const today = emptyBucket();
  const sevenDays = emptyBucket();
  const thirtyDays = emptyBucket();
  const byModel = new Map();

  for (const root of roots) {
    const dirs = await fsp.readdir(root, { withFileTypes: true }).catch(() => []);
    for (const dir of dirs) {
      if (!dir.isDirectory()) continue;
      const file = path.join(root, dir.name, '.system_generated', 'logs', 'transcript.jsonl');
      const entries = await readFileCached(file);
      for (const e of entries) {
        if (e.at && e.at < cutoff30) continue;
        addEntry(thirtyDays, e);
        if (!e.at || e.at >= cutoff7) addEntry(sevenDays, e);
        if (!e.at || e.at >= startOfToday) addEntry(today, e);
        let mb = byModel.get(e.model);
        if (!mb) { mb = emptyBucket(); byModel.set(e.model, mb); }
        addEntry(mb, e);
      }
    }
  }

  const models = Array.from(byModel.entries())
    .map(([name, b]) => ({ name, ...b }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 4);

  return { today, sevenDays, thirtyDays, models };
}

module.exports = { parseUsageLines, aggregateLocalUsage };

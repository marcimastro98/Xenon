'use strict';
/**
 * Antigravity hook forwarder: reads hook JSON from stdin and forwards it to Xenon's
 * `/api/antigravity/event` endpoint. For `PreToolUse`, waits for Xenon's Allow/Deny
 * decision and writes it to stdout. Always exits 0 so it never breaks `agy`.
 */

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const cfgPath = process.argv[2] || path.join(__dirname, '..', 'data', 'antigravity-hook.json');

const MAX_STDIN_BYTES = 4 * 1024 * 1024;
const chunks = [];
let totalBytes = 0;
let truncated = false;
process.stdin.on('data', (c) => {
  if (totalBytes + c.length <= MAX_STDIN_BYTES) {
    chunks.push(c);
    totalBytes += c.length;
  } else {
    truncated = true;
  }
});
process.stdin.on('end', () => {
  if (truncated) {
    const head = Buffer.concat(chunks, totalBytes).toString('utf8');
    if (/"PreToolUse"/.test(head)) {
      process.stdout.write(JSON.stringify({ decision: 'ask', reason: 'Hook payload exceeded 4 MiB' }));
    }
    process.exit(0);
  }
  const raw = Buffer.concat(chunks, totalBytes).toString('utf8');
  let cfg, ev;
  try { cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); } catch { process.exit(0); }
  if (!cfg || !cfg.port || !cfg.token) process.exit(0);
  try { ev = JSON.parse(raw || '{}'); } catch { ev = {}; }
  const isPre = (ev.hookEventName || ev.hook_event_name) === 'PreToolUse';

  const req = http.request({
    hostname: '127.0.0.1',
    port: Number(cfg.port),
    path: '/api/antigravity/event',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-xenon-agy-token': String(cfg.token),
    },
    timeout: isPre ? 115_000 : 800,
  }, (res) => {
    let body = '';
    res.setEncoding('utf8');
    res.on('data', (d) => { if (body.length < 16384) body += d; });
    res.on('end', () => {
      if (isPre && res.statusCode === 200 && body.trim()) process.stdout.write(body.trim());
      process.exit(0);
    });
  });
  req.on('error', () => process.exit(0));
  req.on('timeout', () => { req.destroy(); process.exit(0); });
  req.end(raw || '{}');
});

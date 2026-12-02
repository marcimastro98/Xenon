'use strict';
// The command Antigravity (`agy`) runs for Xenon's hooks, written into its hooks.json by
// antigravity/link.js: `node hook.js <bridge file>`. agy hands it one event as JSON on stdin
// (https://antigravity.google/docs/hooks/).
//
//   PreToolUse   forwarded to /api/antigravity/permission, and the hub's answer printed for agy
//                only when it is an explicit approve or refuse from a person.
//   anything else forwarded to /api/antigravity/event; nothing printed.
//
// It can never make agy worse. Hub down, wrong token, a timeout, a body that is not a decision:
// it prints NOTHING and exits 0, and agy goes on as if Xenon were not there (its own prompt in
// a terminal). Nothing here turns a non-answer into an approval. It never writes to stderr and
// never throws. The token and port come from the bridge file named on the command line, never
// from the command line itself, so they do not show in a process list. Node built-ins only:
// it starts once per hook.

const fs = require('node:fs');
const http = require('node:http');

const MAX_INPUT = 1024 * 1024;
const STDIN_IDLE_MS = 1500;     // agy writes the event at once: a stalled pipe is not an event
const CONNECT_MS = 400;         // the hub is on this machine: no answer this fast means it is off
const EVENT_TOTAL_MS = 3000;
// The hub's own wait (bridge.js WAIT_MS) and a margin; the hooks.json timeout is longer still.
const PERMISSION_TOTAL_MS = 95 * 1000;

function done() { process.exit(0); }

function readState(file) {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8'));
    const port = Number.isInteger(s.port) && s.port > 0 && s.port <= 65535 ? s.port : 0;
    return port && typeof s.token === 'string' && s.token.length >= 32 ? { token: s.token, port } : null;
  } catch { return null; }
}

function readStdin() {
  return new Promise((resolve) => {
    let buf = '';
    let timer = null;
    const finish = () => { clearTimeout(timer); resolve(buf); };
    const arm = () => { clearTimeout(timer); timer = setTimeout(finish, STDIN_IDLE_MS); };
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (d) => {
      buf += d;
      if (buf.length > MAX_INPUT) { buf = ''; finish(); return; }
      arm();
    });
    process.stdin.on('end', finish);
    process.stdin.on('error', finish);
    arm();
  });
}

// The only shapes ever printed back to agy, rebuilt from scratch: nothing else the hub's body
// held is passed through. `auto_approve` is what a person's yes is in agy's terms: approved where
// agy would have asked, while the user's own deny rules still win.
function decisionFrom(body) {
  let j;
  try { j = JSON.parse(body); } catch { return null; }
  if (!j || typeof j !== 'object') return null;
  if (j.decision === 'auto_approve') return { decision: 'auto_approve' };
  if (j.decision === 'deny') {
    const reason = typeof j.reason === 'string' && j.reason.trim() ? j.reason.trim().slice(0, 300) : 'Refused from Xenon';
    return { decision: 'deny', reason };
  }
  return null;
}

function post(state, route, payload, totalMs) {
  return new Promise((resolve) => {
    let settled = false;
    const end = (v) => { if (!settled) { settled = true; resolve(v); } };
    const req = http.request({
      host: '127.0.0.1', port: state.port, method: 'POST', path: '/api/antigravity/' + route,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload), 'X-Xenon-Bridge': state.token },
    }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { if (body.length < 64 * 1024) body += d; });
      res.on('end', () => end(res.statusCode === 200 ? body : ''));
      res.on('error', () => end(''));
    });
    const connect = setTimeout(() => { if (!req.socket || req.socket.connecting) { req.destroy(); end(''); } }, CONNECT_MS);
    const total = setTimeout(() => { req.destroy(); end(''); }, totalMs);
    req.on('socket', (s) => s.once('connect', () => clearTimeout(connect)));
    req.on('error', () => end(''));
    req.on('close', () => { clearTimeout(connect); clearTimeout(total); });
    req.end(payload);
  });
}

async function main() {
  const state = readState(String(process.argv[2] || ''));
  const input = await readStdin();
  if (!state || !input.trim()) return done();
  let ev;
  try { ev = JSON.parse(input); } catch { return done(); }
  const permission = ev && ev.hookEventName === 'PreToolUse';
  const body = await post(state, permission ? 'permission' : 'event', input, permission ? PERMISSION_TOTAL_MS : EVENT_TOTAL_MS);
  const d = permission ? decisionFrom(body) : null;
  if (d) process.stdout.write(JSON.stringify(d) + '\n', done);
  else done();
}

if (require.main === module) {
  process.on('uncaughtException', done);
  process.on('unhandledRejection', done);
  main().catch(done);
}

module.exports = { decisionFrom, _internal: { PERMISSION_TOTAL_MS } };

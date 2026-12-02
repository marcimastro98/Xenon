'use strict';
// Installs/removes Xenon's live hook entry in ~/.gemini/config/hooks.json and keeps the
// shared secret token in DATA_DIR/antigravity-hook.json.

const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = fs.promises;
const os = require('node:os');
const path = require('node:path');
const { DATA_DIR } = require('../engine/paths.js');
const { PORT } = require('../engine/port.js');

const HOOK_KEY = 'xenon-antigravity';
const CFG_FILE = path.join(DATA_DIR, 'antigravity-hook.json');
const CMD_WRAPPER = path.join(DATA_DIR, 'antigravity-hook.cmd');
const HOOK_SCRIPT = path.join(__dirname, 'agy-hook.js');
const HOOKS_JSON = path.join(os.homedir(), '.gemini', 'config', 'hooks.json');
const CMD_SAFE_PATH = /^[A-Za-z0-9_.:~\\/-]+$/;

let _token = '';

async function ensureConfig() {
  try {
    const cur = JSON.parse(await fsp.readFile(CFG_FILE, 'utf8'));
    if (cur && typeof cur.token === 'string' && cur.token.length >= 16) {
      _token = cur.token;
      if (Number(cur.port) !== PORT) {
        await fsp.writeFile(CFG_FILE, JSON.stringify({ port: PORT, token: _token }), 'utf8');
      }
      return _token;
    }
  } catch { /* create fresh */ }
  _token = crypto.randomBytes(24).toString('hex');
  await fsp.mkdir(DATA_DIR, { recursive: true });
  await fsp.writeFile(CFG_FILE, JSON.stringify({ port: PORT, token: _token }), 'utf8');
  return _token;
}

function validToken(req) {
  if (!_token) {
    try {
      const cur = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8'));
      if (cur && typeof cur.token === 'string') _token = cur.token;
    } catch { return false; }
  }
  const got = String((req && req.headers && req.headers['x-xenon-agy-token']) || '');
  return !!_token && got === _token;
}

async function readHooksFile() {
  try {
    const j = JSON.parse(await fsp.readFile(HOOKS_JSON, 'utf8'));
    return j && typeof j === 'object' && !Array.isArray(j) ? j : {};
  } catch {
    return {};
  }
}

async function isLinked() {
  const hooks = await readHooksFile();
  return !!(hooks[HOOK_KEY] && typeof hooks[HOOK_KEY] === 'object');
}

async function buildHookCommand() {
  if (process.platform === 'win32') {
    const pct = (s) => String(s).replace(/%/g, '%%');
    const body = `@echo off\r\n"${pct(process.execPath)}" "${pct(HOOK_SCRIPT)}" "${pct(CFG_FILE)}"\r\n`;
    await fsp.mkdir(DATA_DIR, { recursive: true });
    await fsp.writeFile(CMD_WRAPPER, body, 'utf8');
    if (CMD_SAFE_PATH.test(CMD_WRAPPER)) return CMD_WRAPPER;
    return `""${process.execPath}" "${HOOK_SCRIPT}" "${CFG_FILE}""`;
  }
  const q = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
  return `${q(process.execPath)} ${q(HOOK_SCRIPT)} ${q(CFG_FILE)}`;
}

async function link() {
  await ensureConfig();
  const cmd = await buildHookCommand();
  const handler = { type: 'command', command: cmd };
  const preHandler = { type: 'command', command: cmd, timeout: 120 };
  const hooks = await readHooksFile();
  hooks[HOOK_KEY] = {
    SessionStart: [handler],
    PreToolUse: [{ matcher: '*', hooks: [preHandler] }],
    PostToolUse: [{ matcher: '*', hooks: [handler] }],
  };
  await fsp.mkdir(path.dirname(HOOKS_JSON), { recursive: true });
  await fsp.writeFile(HOOKS_JSON, JSON.stringify(hooks, null, 2) + '\n', 'utf8');
  return { ok: true, linked: true };
}

async function unlink() {
  const hooks = await readHooksFile();
  if (Object.hasOwn(hooks, HOOK_KEY)) {
    delete hooks[HOOK_KEY];
    await fsp.writeFile(HOOKS_JSON, JSON.stringify(hooks, null, 2) + '\n', 'utf8');
  }
  return { ok: true, linked: false };
}

module.exports = { ensureConfig, validToken, isLinked, link, unlink };

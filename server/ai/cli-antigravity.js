'use strict';
// Antigravity (`agy`) CLI helpers: status, model catalog, and print-mode arguments.

const { MODELS_TTL_MS, STATUS_TIMEOUT_MS } = require('./cli-limits.js');
const { cliSession } = require('./cli-session.js');
const { resolveAntigravity, workDir } = require('./cli-places.js');
const { childEnv, run } = require('./cli-run.js');
const { parseAntigravityUsage, parseAntigravityModels, why } = require('./cli-status-text.js');

async function antigravityStatus(exe, version, ver) {
  const opts = { env: childEnv('antigravity'), timeoutMs: STATUS_TIMEOUT_MS, cwd: await workDir() };
  const auth = await run(exe, ['usage'], opts);
  const login = parseAntigravityUsage(auth);
  const value = { provider: 'antigravity', installed: true, version, loggedIn: login.loggedIn, method: login.method, plan: '' };
  if (value.loggedIn === null) value.detail = [!version ? why(ver, '--version') : '', why(auth, 'usage')].filter(Boolean).join(' | ');
  return value;
}

async function antigravityModels({ fresh = false } = {}) {
  if (!fresh && cliSession.antigravityModels.list && Date.now() - cliSession.antigravityModels.at < MODELS_TTL_MS) {
    return cliSession.antigravityModels.list;
  }
  const exe = await resolveAntigravity();
  if (!exe) return [];
  const r = await run(exe, ['models'], { env: childEnv('antigravity'), timeoutMs: 30000, cwd: await workDir() });
  const list = parseAntigravityModels(r.stdout);
  if (list.length) cliSession.antigravityModels = { at: Date.now(), list };
  return list;
}

function antigravityArgs(systemText, model, prompt, skip, effort = '') {
  const a = ['--output-format', 'json', '--sandbox'];
  if (!skip.has('--disable-slash-commands')) a.push('--disable-slash-commands');
  if (model !== 'default') a.push('--model', model);
  if (effort === 'low') a.push('--effort', 'low');
  let full = systemText ? systemText + '\n\n' + prompt : prompt;
  if (full.length > 24000) full = full.slice(-24000);
  a.push('--print=' + full);
  return a;
}

module.exports = { antigravityStatus, antigravityModels, antigravityArgs };

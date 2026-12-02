'use strict';
// The Antigravity program (`agy`) for the assistant: its status, its models, and one turn in
// headless mode (https://antigravity.google/docs/cli/headless/).

const { MODELS_TTL_MS, STATUS_TIMEOUT_MS } = require('./cli-limits.js');
const { cliSession } = require('./cli-session.js');
const { resolveAntigravity, workDir } = require('./cli-places.js');
const { childEnv, run } = require('./cli-run.js');
const { NOT_LOGGED_RE } = require('./cli-answers.js');
const { parseAntigravityModels, why } = require('./cli-status-text.js');

// It has no flag that turns its own tools off, so it runs in the mode that asks before any
// terminal command: in headless mode nobody can answer, so each one is refused (the docs call
// it a soft deny). `default`, which also asks before edits, cannot be chosen on the command
// line; edits are allowed only inside its workspace, the empty private folder of workDir().
// The sandbox is a second wall around commands (version 1.4.4 on). Neither is ever dropped:
// an agy too old for them fails with its own error instead of running without them.
const AGY_FLAGS = Object.freeze(['--input-format', 'stream-json', '--output-format', 'stream-json', '--mode=accept-edits', '--sandbox']);
// Optional: an older program without one of these still answers.
const AGY_OPTIONAL = Object.freeze(['--disable-slash-commands', '--effort']);

// The prompt goes on stdin, never on the command line, where other programs on the PC could
// read it: one `user` event, and closing stdin ends the run after the answer.
function antigravityInput(systemText, prompt) {
  const content = systemText ? systemText + '\n\n' + prompt : prompt;
  return JSON.stringify({ event: 'user', message: { content } }) + '\n';
}

function antigravityArgs(model, skip, effort = '') {
  const a = AGY_FLAGS.slice();
  if (!skip.has('--disable-slash-commands')) a.push('--disable-slash-commands');
  if (model !== 'default') a.push('--model', model);
  if (effort === 'low' && !skip.has('--effort')) a.push('--effort', 'low');
  return a;
}

// `agy models` asks the account for its list, so a list means signed in and a "sign in" or
// "authentication required" answer means not. The list is kept for the model picker.
async function antigravityStatus(exe) {
  const opts = { env: childEnv('antigravity'), timeoutMs: STATUS_TIMEOUT_MS, cwd: await workDir() };
  const [ver, list] = await Promise.all([run(exe, ['--version'], opts), run(exe, ['models'], opts)]);
  const version = (String(ver.stdout).match(/\d+\.\d+\.\d+/) || [''])[0];
  const models = list.code === 0 ? parseAntigravityModels(list.stdout) : [];
  if (models.length) cliSession.antigravityModels = { at: Date.now(), list: models };
  const said = String(list.stderr || '') + '\n' + String(list.stdout || '');
  const loggedIn = models.length ? true : (NOT_LOGGED_RE.test(said) ? false : null);
  const value = { provider: 'antigravity', installed: true, version, loggedIn, method: '', plan: '' };
  if (loggedIn === null) value.detail = [!version ? why(ver, '--version') : '', why(list, 'models')].filter(Boolean).join(' | ');
  return value;
}

async function antigravityModels({ fresh = false } = {}) {
  const cached = cliSession.antigravityModels;
  if (!fresh && cached.list && Date.now() - cached.at < MODELS_TTL_MS) return cached.list;
  const exe = await resolveAntigravity();
  if (!exe) return [];
  const opts = { env: childEnv('antigravity'), timeoutMs: STATUS_TIMEOUT_MS, cwd: await workDir() };
  const r = await run(exe, ['models'], opts);
  const list = r.code === 0 ? parseAntigravityModels(r.stdout) : [];
  if (list.length) cliSession.antigravityModels = { at: Date.now(), list };
  return list;
}

module.exports = { AGY_OPTIONAL, antigravityInput, antigravityArgs, antigravityStatus, antigravityModels };

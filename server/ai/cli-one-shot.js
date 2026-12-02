// One question to the Claude Code, Codex or Antigravity program with the model the user chose for it.

const aiCli = require('./ai-cli.js');
const { MODEL_KEYS } = require('./cli-limits.js');
const { readHubSettings } = require('../settings/read.js');

async function cliOneShot(provider, systemText, userText, settings) {
  const s = settings || (await readHubSettings().catch(() => null)) || {};
  const model = s[MODEL_KEYS[provider]];
  return aiCli.oneShot({ provider, model, systemText, userText });
}

module.exports = { cliOneShot };

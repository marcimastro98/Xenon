'use strict';
// Takes Xenon's hooks out of the AI tools it was connected to. Left behind, each of those tools
// would keep running a script that is gone. Run by all three uninstallers (uninstall.sh,
// uninstall.ps1, the app's own on Windows), each before it deletes this folder.
//
//   node server/uninstall/unlink-integrations.js

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const SERVER = path.join(__dirname, '..');

// claude-link.js and codex-link.js have a command of their own, which prints one word.
function runUnlink(file) {
  return new Promise((resolve) => {
    execFile(process.execPath, [path.join(SERVER, file), 'unlink'], { timeout: 20000, windowsHide: true },
      (error, stdout, stderr) => resolve(error ? `failed: ${String(stderr || error.message).trim()}` : String(stdout).trim()));
  });
}

async function unlinkAntigravity(options = {}) {
  const link = require('../antigravity/link.js');
  const file = link.hooksPath(options.home);
  if (!(await link.status(options)).linked) return 'not-linked';
  await link.unlink(options);
  // Our copy of their file as it was, named after us, in their folder.
  fs.rmSync(file + link.BACKUP_SUFFIX, { force: true });
  return 'unlinked';
}

async function main() {
  const results = [
    ['Claude Code', await runUnlink('claude-link.js')],
    ['Codex', await runUnlink('codex-link.js')],
    ['Antigravity', await unlinkAntigravity().catch((e) => `failed: ${e.message}`)],
  ];
  for (const [name, result] of results) console.log(`${name}: ${result}`);
  if (results.some(([, result]) => result.startsWith('failed'))) process.exitCode = 1;
}

if (require.main === module) main();

module.exports = { unlinkAntigravity };

#!/usr/bin/env node
// A Mac app to install by hand, from the working tree as it is now: the engine inside comes
// from a snapshot commit of the uncommitted work (tools/dev-install/snapshot.mjs, no branch
// moves, the real index untouched), the shell is compiled from the checkout. Unsigned, no
// updater artifacts. macOS only; needs the Rust toolchain (~/.cargo/bin is put on PATH).
//
//   node tools/mac-app/build.mjs [--arch arm64|x64]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { outputs, steps } from './plan.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

function main() {
  if (process.platform !== 'darwin') throw new Error('macOS only');
  const at = process.argv.indexOf('--arch');
  const arch = at > 0 ? process.argv[at + 1] : process.arch;
  const env = { ...process.env, PATH: `${join(homedir(), '.cargo', 'bin')}:${process.env.PATH}` };
  const sha = execFileSync(process.execPath, ['tools/dev-install/snapshot.mjs'], { cwd: repo, encoding: 'utf8' }).trim().split('\n').at(-1).trim();
  const noUpdater = join(mkdtempSync(join(tmpdir(), 'xenon-mac-app-')), 'no-updater.json');
  writeFileSync(noUpdater, JSON.stringify({ bundle: { createUpdaterArtifacts: false } }));
  for (const s of steps({ repo, sha, arch, noUpdater })) {
    console.log(`[mac-app] ${s.cmd} ${s.args.join(' ')}`);
    execFileSync(s.cmd, s.args, { cwd: s.cwd, env, stdio: 'inherit' });
  }
  const out = outputs(repo, arch);
  console.log(`[mac-app] snapshot ${sha}\n[mac-app] app: ${out.app}\n[mac-app] dmg in: ${out.dmgDir}`);
}

try { main(); } catch (err) { console.error(`[mac-app] ${err.message}`); process.exit(1); }

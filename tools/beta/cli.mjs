#!/usr/bin/env node
// Cuts the next beta of the version this branch is building.
//   npm run beta                         what it would do (the next tag, the changes), nothing changed
//   npm run beta -- --yes                stamp vX.Y.Z-beta.N, npm test, commit, tag, push
//   npm run beta -- --core 5.3.2 --yes   when the branch is not named after the version
//   --skip-tests                         only when the same commit just passed npm test
// The push starts release.yml: it builds and signs (the Windows signing waits for the
// approval on the phone), publishes the beta as a GitHub prerelease and tells
// #beta-testers on Discord. Nothing here posts anywhere by itself.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, planBeta, DEFAULT_REPO } from './lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const USAGE = 'usage: npm run beta [-- --core X.Y.Z] [--skip-tests] [--yes]';
// What tools/set-version.mjs writes, and so what the release commit holds.
const STAMPED = [
  'package.json', 'package-lock.json', 'packages/core/package.json', 'packages/design-system/package.json',
  'apps/native/package.json', 'apps/native/src-tauri/tauri.conf.json',
  'apps/native/src-tauri/Cargo.toml', 'apps/native/src-tauri/Cargo.lock',
];

const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const fail = (msg) => { console.error('beta: ' + msg); process.exit(1); };

const run = (cmd, args) => spawnSync(cmd, args, { cwd: root, stdio: 'inherit' }).status === 0;
// npm is npm.cmd on Windows, which only a shell starts: one fixed command line.
const npmTest = () => spawnSync('npm test', { cwd: root, stdio: 'inherit', shell: true }).status === 0;

function plan(opts) {
  if (git('status', '--porcelain')) fail('the working tree has changes: commit or stash them first, a beta is one clean commit');
  git('fetch', '--tags', '--quiet', 'origin');
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  if (branch === 'HEAD') fail('not on a branch: check out the version branch first');
  const tags = git('tag', '--list', 'v*').split('\n').filter(Boolean);
  const p = planBeta({ branch, core: opts.core, tags, changelog: fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8') });
  if (!p.ok) fail(p.error);
  return { ...p, branch };
}

function release(p, opts) {
  const before = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  if (!run(process.execPath, ['tools/set-version.mjs', p.version])) fail('set-version failed');
  if (!opts.skipTests && !npmTest()) {
    run(process.execPath, ['tools/set-version.mjs', before]);
    fail(`npm test failed, so nothing was committed (the version is back to ${before}). Fix it and run again.`);
  }
  git('add', '--', ...STAMPED.filter((f) => fs.existsSync(path.join(root, f))));
  git('commit', '--quiet', '-m', `chore(release): ${p.tag}`);
  git('tag', '-a', p.tag, '-m', `Xenon ${p.version}`);
  if (!run('git', ['push', 'origin', `refs/heads/${p.branch}`])) fail(`the push of ${p.branch} failed; the tag ${p.tag} is only local. Push both by hand.`);
  if (!run('git', ['push', 'origin', `refs/tags/${p.tag}`])) fail(`the push of the tag ${p.tag} failed. Push it by hand: git push origin refs/tags/${p.tag}`);
}

const opts = parseArgs(process.argv.slice(2));
if ('help' in opts) { console.log(USAGE); process.exit(0); }
if ('error' in opts) fail(opts.error + '\n' + USAGE);

const p = plan(opts);
console.log(`Next beta: ${p.tag} from ${p.branch} (${p.count} changes since ${p.since || 'the start'}).`);
if (!opts.yes) {
  console.log('Nothing changed. Run again with --yes to stamp, test, commit, tag and push it.');
  process.exit(0);
}
release(p, opts);
console.log(`\nPushed ${p.tag}. Approve the Windows signing on your phone when it asks.`);
console.log(`Build: https://github.com/${DEFAULT_REPO}/actions/workflows/release.yml`);
console.log('When it ends, the beta is a GitHub prerelease and #beta-testers has been told.');

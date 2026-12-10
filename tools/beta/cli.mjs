#!/usr/bin/env node
// Cuts the next beta of the version this branch is building.
//   npm run beta                         what it would do (the next tag, the changes), nothing changed
//   npm run beta -- --yes                push the branch, stamp vX.Y.Z-beta.N, npm test and
//                                        CI's engine checks, wait for CI green on the branch,
//                                        then commit, tag, push
//   npm run beta -- --core 5.3.2 --yes   when the branch is not named after the version
//   --skip-tests                         only when the same commit just passed them here
// CI must be green on the commit the beta stamps, or no tag is pushed. The tag starts release.yml: it builds and signs (the Windows signing waits for the
// approval on the phone), publishes the beta as a GitHub prerelease and tells
// #beta-testers on Discord. Nothing here posts anywhere by itself.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs, planBeta, engineChecks, ciVerdict, DEFAULT_REPO } from './lib.mjs';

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
// CI's checks on a real engine, which npm test does not run (ci.yml).
const engineChecksPass = () => engineChecks(os.tmpdir()).every((args) => run(process.execPath, args));
// A CI run appears a few seconds after the push; past that, CI never started for it.
const CI_APPEAR_MS = 180_000;
const CI_POLL_MS = 15_000;
const CI_RUN_MAX_MS = 60 * 60_000;

function ciRuns(sha) {
  const out = spawnSync('gh', ['run', 'list', '--workflow', 'ci.yml', '--commit', sha, '--json', 'databaseId,status,conclusion'], { cwd: root, encoding: 'utf8' });
  if (out.status !== 0) fail('gh could not list the CI runs: ' + String(out.stderr || '').trim());
  return JSON.parse(out.stdout || '[]');
}

/** Waits for CI on `sha` to end; true when it is green. */
async function ciGreen(sha) {
  const until = Date.now() + CI_APPEAR_MS;
  let v = ciVerdict(ciRuns(sha));
  while (v.state === 'none' && Date.now() < until) { await sleep(CI_POLL_MS); v = ciVerdict(ciRuns(sha)); }
  if (v.state === 'none') { console.error('beta: CI never started for ' + sha.slice(0, 9)); return false; }
  if (v.state === 'running') {
    console.log(`Waiting for CI on ${sha.slice(0, 9)}: https://github.com/${DEFAULT_REPO}/actions/runs/${v.id}`);
    // Polled, not `gh run watch`: on 10 Dec 2026 watch came back while the run was still going
    // and the beta stopped there. A run that outlasts CI_RUN_MAX_MS counts as not green.
    const end = Date.now() + CI_RUN_MAX_MS;
    while (v.state === 'running' && Date.now() < end) { await sleep(CI_POLL_MS); v = ciVerdict(ciRuns(sha)); }
  }
  if (v.state !== 'green') console.error(`beta: CI on ${sha.slice(0, 9)} ended ${v.conclusion || v.state}: https://github.com/${DEFAULT_REPO}/actions/runs/${v.id}`);
  return v.state === 'green';
}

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

async function release(p, opts) {
  const head = git('rev-parse', 'HEAD');
  // CI runs on the branch (never on a tag), so the commit the beta stamps goes up first.
  if (!run('git', ['push', 'origin', `refs/heads/${p.branch}`])) fail(`the push of ${p.branch} failed: nothing was stamped.`);
  const before = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  const undo = (why) => { run(process.execPath, ['tools/set-version.mjs', before]); fail(`${why}, so nothing was committed (the version is back to ${before}). Fix it and run again.`); };
  if (!run(process.execPath, ['tools/set-version.mjs', p.version])) fail('set-version failed');
  if (!opts.skipTests && !npmTest()) undo('npm test failed');
  if (!opts.skipTests && !engineChecksPass()) undo("CI's engine checks failed");
  if (!await ciGreen(head)) undo('CI is not green on this commit');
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
  console.log('Nothing changed. Run again with --yes to push, stamp, test, wait for CI, then commit, tag and push it.');
  process.exit(0);
}
await release(p, opts);
console.log(`\nPushed ${p.tag}. Approve the Windows signing on your phone when it asks.`);
console.log(`Build: https://github.com/${DEFAULT_REPO}/actions/workflows/release.yml`);
console.log('When it ends, the beta is a GitHub prerelease and #beta-testers has been told.');

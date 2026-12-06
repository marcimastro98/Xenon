#!/usr/bin/env node
// Moves a pull request opened against main onto the branch of the next version (vX.Y.Z),
// where the work for the next release happens: main only changes when a version ships, so a
// pull request based on it misses everything already done for the next one.
//   GITHUB_REPOSITORY=owner/repo node tools/github/pr-base.mjs [--dry-run]
// .github/workflows/pr-base.yml runs it once a day for the open pull requests from forks. It
// needs GH_TOKEN, calls only `gh` (argv, no shell) and never runs a pull request's code. With
// no branch newer than the last stable release the pull requests stay on main.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { latestStable } from '../beta/lib.mjs';

const require = createRequire(import.meta.url);
const releaseOrder = require('../../packages/core/src/release-order.js');

const VERSION = /^v\d+\.\d+\.\d+$/;

function above(a, b) {
  return releaseOrder.compare(a.slice(1), b.slice(1)) === 1;
}

// The highest vX.Y.Z branch above the newest stable tag, or null. Beta tags (vX.Y.Z-beta.N)
// do not count as released: their branch is still the one being worked on.
export function nextVersionBranch(branches, tags) {
  const released = latestStable(tags) || 'v0.0.0';
  let best = null;
  for (const name of branches) {
    if (VERSION.test(name) && above(name, released) && (!best || above(name, best))) best = name;
  }
  return best;
}

export function movedComment(branch) {
  return `Thanks for this! I moved the pull request to \`${branch}\`, the branch of the next version: `
    + '`main` only changes when a version is released, so work for the next one goes there. '
    + `If GitHub now shows conflicts, rebase your branch onto \`${branch}\`.`;
}

function gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}

function names(repo, what) {
  return gh(['api', `repos/${repo}/${what}`, '--paginate', '--jq', '.[].name']).split('\n').filter(Boolean);
}

// Open pull requests against main that come from a fork: the maintainer's own branches
// (a release merge included) stay where he opened them.
function forkPullRequestsOnMain(repo) {
  const jq = '.[] | select(.isCrossRepository) | .number';
  return gh(['pr', 'list', '--repo', repo, '--base', 'main', '--state', 'open', '--limit', '100',
    '--json', 'number,isCrossRepository', '--jq', jq]).split('\n').filter(Boolean);
}

function main() {
  const dryRun = process.argv.includes('--dry-run');
  const repo = process.env.GITHUB_REPOSITORY || '';
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    console.error('usage: GITHUB_REPOSITORY=owner/repo node tools/github/pr-base.mjs [--dry-run]');
    process.exit(1);
  }
  const prs = forkPullRequestsOnMain(repo);
  if (!prs.length) {
    console.log('No pull request from a fork is open against main.');
    return;
  }
  const branch = nextVersionBranch(names(repo, 'branches'), names(repo, 'tags'));
  if (!branch) {
    console.log(`No version branch is newer than the last release: ${prs.map((n) => '#' + n).join(' ')} stay on main.`);
    return;
  }
  let failed = 0;
  for (const pr of prs) {
    if (dryRun) {
      console.log(`Would move #${pr} from main to ${branch}.`);
      continue;
    }
    // One pull request that cannot be moved must not hold back the others.
    try {
      gh(['pr', 'edit', pr, '--repo', repo, '--base', branch]);
      gh(['pr', 'comment', pr, '--repo', repo, '--body', movedComment(branch)]);
      console.log(`Moved #${pr} from main to ${branch}.`);
    } catch (e) {
      failed++;
      console.log(`::error::#${pr} was not moved or not told (${String(e?.message || e).split('\n')[0]}).`);
    }
  }
  if (failed) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();

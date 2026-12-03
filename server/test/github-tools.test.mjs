// tools/github: the branch a pull request from a fork is moved to.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextVersionBranch, movedComment } from '../../tools/github/pr-base.mjs';

const TAGS = ['v5.2.0', 'v5.3.0', 'v5.3.1', 'v5.3.2-beta.1', 'v5.3.2-beta.2'];

test('a pull request goes to the version branch above the last stable release', () => {
  assert.equal(nextVersionBranch(['main', 'v5.3.1', 'v5.3.2', 'restructure'], TAGS), 'v5.3.2');
});

test('of two branches above the release, the highest wins, compared as numbers', () => {
  assert.equal(nextVersionBranch(['main', 'v5.3.2', 'v5.10.0', 'v5.9.0'], TAGS), 'v5.10.0');
});

test('a beta tag is not a release: its branch is still the next version', () => {
  assert.equal(nextVersionBranch(['v5.3.2'], ['v5.3.1', 'v5.3.2-beta.2']), 'v5.3.2');
});

test('with no branch above the last release the pull request stays on main', () => {
  assert.equal(nextVersionBranch(['main', 'v5.3.1', 'v5.3.2'], [...TAGS, 'v5.3.2']), null);
  assert.equal(nextVersionBranch(['main', 'feature/x', 'v5.3.2-hotfix'], TAGS), null);
});

test('the comment names the branch the pull request now targets', () => {
  assert.match(movedComment('v5.3.2'), /moved the pull request to `v5\.3\.2`/);
  assert.match(movedComment('v5.3.2'), /rebase your branch onto `v5\.3\.2`/);
});

// release.yml publishes a beta (a tag with a "-") by itself as a GitHub prerelease and
// tells #beta-testers once; a stable tag still stops at a draft for a person to publish.
// The beta step runs here in bash against a fake `gh`, like release-integrity-workflow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const read = (f) => fs.readFileSync(new URL(`../../.github/workflows/${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const RELEASE = read('release.yml');
const ANNOUNCE = read('discord-announce.yml');

function findBash() {
  if (process.platform !== 'win32') return 'bash';
  try {
    const gitExec = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim();
    const bash = path.resolve(gitExec, '..', '..', '..', 'bin', 'bash.exe');
    return fs.existsSync(bash) ? bash : null;
  } catch {
    return null;
  }
}
const BASH = findBash();
const needsBash = { skip: BASH ? false : 'no POSIX bash on this machine' };
const toPosix = (p) => p.replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`).replace(/\\/g, '/');

/** The step that starts with `- name: <name>`, up to the next step. */
function step(name) {
  const start = RELEASE.indexOf(`      - name: ${name}\n`);
  assert.ok(start > 0, `release.yml has no step "${name}"`);
  const next = RELEASE.indexOf('\n      - ', start + 1);
  return RELEASE.slice(start, next < 0 ? undefined : next);
}

/** The `run: |` body of a step, without its indent. */
function runBody(text) {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => /^\s*run: \|$/.test(l));
  const body = lines.slice(at + 1);
  const indent = body.find((l) => l.trim()).match(/^\s*/)[0].length;
  const end = body.findIndex((l) => l.trim() && l.match(/^\s*/)[0].length < indent);
  return body.slice(0, end < 0 ? undefined : end).map((l) => l.slice(indent)).join('\n');
}

// A gh that keeps the fake release in $STATE: whether it exists and is a draft.
const GH_STUB = `#!/usr/bin/env bash
echo "$*" >> "$STATE/log"
case "$1 $2" in
  "release view")
    [ -f "$STATE/exists" ] || exit 1
    case "$*" in *isDraft*) cat "$STATE/draft";; esac ;;
  "release create") touch "$STATE/exists"; echo true > "$STATE/draft" ;;
  "release upload") ;;
  "release edit") case "$*" in *--draft=false*) echo false > "$STATE/draft";; esac ;;
  *) echo "stub gh: $*" >&2; exit 2 ;;
esac
`;
const NODE_STUB = '#!/usr/bin/env bash\necho "notes for $2 by $1"\n';

function publishBeta({ exists, draft }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-beta-wf-'));
  try {
    const bin = path.join(root, 'bin');
    const state = path.join(root, 'state');
    fs.mkdirSync(bin);
    fs.mkdirSync(state);
    fs.writeFileSync(path.join(bin, 'gh'), GH_STUB, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'node'), NODE_STUB, { mode: 0o755 });
    if (exists) fs.writeFileSync(path.join(state, 'exists'), '');
    fs.writeFileSync(path.join(state, 'draft'), draft ? 'true\n' : 'false\n');
    const out = path.join(root, 'output');
    fs.writeFileSync(out, '');
    const env = { ...process.env, STATE: toPosix(state), STUB_BIN: toPosix(bin), TAG: 'v9.9.9-beta.2', GITHUB_REPOSITORY: 'owner/repo', GITHUB_OUTPUT: toPosix(out) };
    const script = 'export PATH="$STUB_BIN:$PATH"\n'
      + '[ "$(command -v gh)" = "$STUB_BIN/gh" ] && [ "$(command -v node)" = "$STUB_BIN/node" ] || exit 97\n'
      + runBody(step('Publish a beta as a prerelease'));
    const r = spawnSync(BASH, ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], { cwd: root, env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}${r.error || ''}`);
    return {
      calls: fs.readFileSync(path.join(state, 'log'), 'utf8').trim().split('\n'),
      output: fs.readFileSync(out, 'utf8'),
      notes: fs.readFileSync(path.join(root, 'beta-notes.md'), 'utf8'),
    };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('release.yml: a stable tag still stops at a draft; only a beta tag takes the beta steps', () => {
  assert.match(step('Stage everything on a draft release'), /if: \$\{\{ !contains\(env\.TAG, '-'\) \}\}/);
  assert.match(step('Publish a beta as a prerelease'), /if: \$\{\{ contains\(env\.TAG, '-'\) \}\}/);
  const tell = step('Tell the beta testers on Discord');
  assert.match(tell, /if: \$\{\{ contains\(env\.TAG, '-'\) && steps\.beta\.outputs\.first == 'true' \}\}/);
  assert.match(tell, /DISCORD_BETA_WEBHOOK: \$\{\{ secrets\.DISCORD_BETA_WEBHOOK \}\}/);
  assert.match(tell, /run: node tools\/beta\/announce\.mjs "\$TAG" assets\n/);
});

test('discord-announce.yml never posts a prerelease to #announcements', () => {
  assert.match(ANNOUNCE, /\n  announce:\n    runs-on: ubuntu-latest\n(?:    #.*\n)*    if: \$\{\{ !github\.event\.release\.prerelease \}\}\n/);
});

test('a new beta is created as a draft prerelease, filled, then published, and announced', needsBash, () => {
  const r = publishBeta({ exists: false });
  assert.equal(r.notes.trim(), 'notes for v9.9.9-beta.2 by tools/beta/notes.mjs');
  const verbs = r.calls.map((c) => c.split(' ').slice(0, 2).join(' '));
  assert.deepEqual(verbs, ['release view', 'release create', 'release upload', 'release view', 'release edit']);
  assert.match(r.calls[1], /--draft --prerelease --title Xenon 9\.9\.9-beta\.2 --notes-file beta-notes\.md/);
  assert.match(r.calls[4], /--draft=false --prerelease/);
  assert.equal(r.output.trim(), 'first=true');
});

test('a re-run of a published beta re-uploads and does not announce again', needsBash, () => {
  const r = publishBeta({ exists: true, draft: false });
  assert.ok(!r.calls.some((c) => /^release (create|edit)/.test(c)), r.calls.join('\n'));
  assert.ok(r.calls.some((c) => c.startsWith('release upload v9.9.9-beta.2 assets/* --clobber')));
  assert.equal(r.output.trim(), 'first=false');
});

test('a re-run after a run that stopped at the draft publishes it and announces once', needsBash, () => {
  const r = publishBeta({ exists: true, draft: true });
  assert.ok(!r.calls.some((c) => c.startsWith('release create')));
  assert.ok(r.calls.some((c) => c.startsWith('release edit v9.9.9-beta.2 --draft=false')));
  assert.equal(r.output.trim(), 'first=true');
});

// The POSIX updater's copies (backup, swap, rollback) go through copy_tree
// (server/updates/copy-tree.sh): rsync where there is one, tar where there is not. A Linux
// without rsync (a minimal Arch, for one) used to stop every update at its
// backup and roll it back. These tests run the real function, both ways, on a
// tree shaped like an install, with the patterns the backup leaves out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const COPY_TREE = fileURLToPath(new URL('../updates/copy-tree.sh', import.meta.url));
const BACKUP_SKIPS = ['node_modules/', 'node_modules.xenon-rollback/', '/node-runtime/', 'server/data/', '.git/'];
const posix = process.platform !== 'win32';
const which = (cmd) => spawnSync('/bin/sh', ['-c', `command -v ${cmd}`], { encoding: 'utf8' }).stdout.trim();

function tree(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-copy-tree-'));
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  return dir;
}

/** Runs copy_tree from -> into; `withRsync: false` leaves only find and tar on the PATH. */
function copyTree(from, into, skips, withRsync) {
  const env = { ...process.env };
  let bin = null;
  if (!withRsync) {
    bin = fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-copy-bin-'));
    for (const cmd of ['find', 'tar']) fs.symlinkSync(which(cmd), path.join(bin, cmd));
    env.PATH = bin;
  }
  const quoted = skips.map((s) => `'${s}'`).join(' ');
  const script = `set -uo pipefail\n. "$0"\ncopy_tree "$1" "$2" ${quoted}`;
  const r = spawnSync('/bin/bash', ['-c', script, COPY_TREE, from, into], { env, encoding: 'utf8' });
  if (bin) fs.rmSync(bin, { recursive: true, force: true });
  return r;
}

const INSTALL = {
  'server/server.js': 'engine',
  'server/js/app.js': 'app',
  'server/data/settings.json': 'the user',
  'node_modules/ws/index.js': 'dep',
  'packages/mcp/node_modules/a.js': 'dep',
  'node-runtime/bin/node': 'node',
  'tools/node-runtime/keep.txt': 'only the top node-runtime is left out',
  '.git/HEAD': 'ref',
};

for (const withRsync of [true, false]) {
  const how = withRsync ? 'with rsync' : 'with tar, no rsync';
  const skip = !posix ? 'POSIX only' : withRsync && !which('rsync') ? 'no rsync here' : false;

  test(`backup ${how}: the install without its data, dependencies, runtime and git`, { skip }, () => {
    const from = tree(INSTALL);
    const into = tree({});
    try {
      const r = copyTree(from, into, BACKUP_SKIPS, withRsync);
      assert.equal(r.status, 0, r.stderr);
      const has = (rel) => fs.existsSync(path.join(into, rel));
      assert.ok(has('server/server.js') && has('server/js/app.js'));
      assert.ok(has('tools/node-runtime/keep.txt'), 'a nested node-runtime is copied');
      for (const out of ['server/data', 'node_modules', 'packages/mcp/node_modules', 'node-runtime', '.git']) {
        assert.equal(has(out), false, out);
      }
    } finally {
      fs.rmSync(from, { recursive: true, force: true });
      fs.rmSync(into, { recursive: true, force: true });
    }
  });

  test(`swap and rollback ${how}: merged over the install, nothing there deleted, links kept`, { skip }, () => {
    const from = tree({ 'server/server.js': 'new', 'server/js/new.js': 'added', 'server/data/x.json': 'never' });
    // A staged file is newer than the one it replaces; rsync skips a file of the
    // same size and the same time, which two files written in one second are.
    const later = new Date(Date.now() + 60_000);
    fs.utimesSync(path.join(from, 'server/server.js'), later, later);
    fs.symlinkSync('../packages/core', path.join(from, 'server', 'shared'));
    const into = tree({ 'server/server.js': 'old', 'server/data/settings.json': 'the user', 'README.md': 'kept' });
    try {
      const r = copyTree(from, into, ['server/data/'], withRsync);
      assert.equal(r.status, 0, r.stderr);
      const copied = (rel) => fs.readFileSync(path.join(into, rel), 'utf8');
      assert.equal(copied('server/server.js'), 'new');
      assert.equal(copied('server/js/new.js'), 'added');
      assert.equal(copied('README.md'), 'kept');
      assert.equal(copied('server/data/settings.json'), 'the user');
      assert.equal(fs.existsSync(path.join(into, 'server/data/x.json')), false);
      assert.equal(fs.readlinkSync(path.join(into, 'server', 'shared')), '../packages/core');
    } finally {
      fs.rmSync(from, { recursive: true, force: true });
      fs.rmSync(into, { recursive: true, force: true });
    }
  });
}

test('a copy that fails says so, with or without rsync', { skip: !posix && 'POSIX only' }, () => {
  const into = tree({});
  try {
    assert.notEqual(copyTree('/nonexistent-xenon-tree', into, [], false).status, 0);
    if (which('rsync')) assert.notEqual(copyTree('/nonexistent-xenon-tree', into, [], true).status, 0);
  } finally {
    fs.rmSync(into, { recursive: true, force: true });
  }
});

// "after the switch it somehow lost access to my disk": on Linux the Disk space tab showed
// "Xenon Helper needed" and told the user to run the installer again. Linux has no helper:
// the index is built in Node and is pointed at its folders a few seconds after the engine
// starts. A tile that asked before then was told a helper was missing, and nothing told it
// to ask again once the index had its folders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';
import { namesOf } from './source-names.mjs';

const require = createRequire(import.meta.url);
const { createDiskSpace } = require('../disk/diskspace.js');

const WIDGET = readFileSync(new URL('../js/disk-widget/disk-widget.js', import.meta.url), 'utf8');

async function linuxStatus(indexAvailable) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'xenon-disk-linux-'));
  const dataDir = path.join(dir, 'data');
  await fs.mkdir(dataDir);
  const ds = createDiskSpace({
    dataDir,
    appRoot: dir,
    helperExe: path.join(dir, 'no-helper'),
    platform: 'linux',
    getSettings: async () => ({}),
    getIndexRoots: async () => ['/home/someone'],
    livingIndex: { available: () => indexAvailable, stats: async () => ({ on: indexAvailable }) },
  });
  return ds.status();
}

test('on Linux the tile is never told a helper is missing, before or after the index starts', async () => {
  assert.equal((await linuxStatus(false)).helper, true, 'no folders yet is not a missing helper');
  assert.equal((await linuxStatus(true)).helper, true);
});

test('pointing an index without folders at some tells the open tiles to ask again', () => {
  const { livingIndex } = require('../search/living-index-engine.js');
  const { sseClients } = require('../http/sse-clients.js');
  const { hub } = require('../settings/current.js');
  const { refreshLivingIndex } = require('../search/living-index-roots.js');

  const sent = [];
  const client = { writableLength: 0, write: (p) => sent.push(p) };
  const saved = { setRoots: livingIndex.setRoots, available: livingIndex.available, settings: hub.settings };
  let roots = [];
  livingIndex.setRoots = (next) => { roots = next; };
  livingIndex.available = () => roots.length > 0;
  hub.settings = { searchSettings: { indexRoots: ['/home/someone'] } };
  sseClients.add(client);
  try {
    refreshLivingIndex();
    assert.deepEqual(sent, ['event: disk_update\ndata: {"indexOn":true}\n\n']);
    refreshLivingIndex();
    assert.equal(sent.length, 1, 'an index that already had folders says nothing new');
  } finally {
    sseClients.delete(client);
    Object.assign(livingIndex, { setRoots: saved.setRoots, available: saved.available });
    hub.settings = saved.settings;
  }
});

function onDiskUpdate(status) {
  const calls = { refresh: 0, overview: 0 };
  const fn = new Function('diskState', 'refresh', 'loadOverview',
    namesOf(WIDGET, 'disk-widget.js').one('onDiskUpdate') + '\nreturn onDiskUpdate;')(
    { status, overview: null },
    () => { calls.refresh++; },
    () => { calls.overview++; });
  return { fn, calls };
}

test('the tile asks again when the index starts, only if it was still waiting for it', () => {
  const waiting = onDiskUpdate({ helper: true, index: { on: false } });
  waiting.fn({ indexOn: true });
  assert.equal(waiting.calls.refresh, 1);

  const running = onDiskUpdate({ helper: true, index: { on: true } });
  running.fn({ indexOn: true });
  assert.equal(running.calls.refresh, 0);

  const neverLoaded = onDiskUpdate(null);
  neverLoaded.fn({ indexOn: true });
  assert.equal(neverLoaded.calls.refresh, 0, 'a tile not shown yet loads fresh when it is');

  const helperArrived = onDiskUpdate({ helper: false });
  helperArrived.fn({ helper: true });
  assert.equal(helperArrived.calls.refresh, 1, 'the Windows helper download still reloads the tile');
});

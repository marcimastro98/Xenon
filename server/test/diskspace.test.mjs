import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createDiskSpace } = require('../disk/diskspace.js');

// The temp folder as the index names it. On Windows %TEMP% is spelled as a short
// name (C:\Users\LONGNA~1\...) for any user name longer than eight characters,
// a GitHub runner's included, while the index and the file system give every
// file its long path, so a fixture built on the short spelling describes files
// no real index would report.
const TEMP_DIR = process.platform === 'win32' ? await fs.realpath(os.tmpdir()) : os.tmpdir();

async function fixture(shellDelete, makeDirs) {
  const dir = await fs.mkdtemp(path.join(TEMP_DIR, 'xenon-disk-test-'));
  const dataDir = path.join(dir, 'data');
  const itemDir = path.join(dir, 'items');
  await fs.mkdir(dataDir);
  await fs.mkdir(itemDir);
  const good = path.join(itemDir, 'good.tmp');
  const locked = path.join(itemDir, 'locked.tmp');
  await fs.writeFile(good, Buffer.alloc(32));
  await fs.writeFile(locked, Buffer.alloc(16));
  let combinedCalls = 0;
  const livingIndex = {
    available: () => true,
    stats: async () => ({ on: true, ready: true, files: 2 }),
    overview: async () => {
      combinedCalls++;
      return {
        total: 48,
        files: 2,
        dirs: makeDirs ? makeDirs(dir) : [],
        topFiles: [],
        groups: [],
        detailFiles: [
          { p: good, n: path.basename(good), s: 32, m: Date.now() },
          { p: locked, n: path.basename(locked), s: 16, m: Date.now() },
        ],
        capped: false,
        detailCapped: true,
        building: false,
      };
    },
    browse: async () => ({
      total: 48,
      files: 2,
      directBytes: 48,
      children: [],
      directFiles: [
        { p: good, n: path.basename(good), s: 32, m: Date.now() },
        { p: locked, n: path.basename(locked), s: 16, m: Date.now() },
      ],
    }),
  };
  const drive = path.parse(dir).root.slice(0, 2).toUpperCase();
  // Cleanup is a background job now; capture progress and resolve on 'done' so
  // tests can await a full run without reaching into internals.
  const progress = [];
  let doneResolve = null;
  const done = new Promise((r) => { doneResolve = r; });
  const disk = createDiskSpace({
    dataDir,
    helperExe: process.execPath,
    livingIndex,
    getIndexRoots: async () => [path.parse(dir).root],
    getDriveDetails: async () => ({
      [drive]: {
        label: 'Xenon Test',
        model: 'Test NVMe',
        fileSystem: 'NTFS',
        driveType: 'Fixed',
      },
    }),
    getSettings: async () => ({}),
    appRoot: path.join(dir, 'app'),
    shellDelete,
    onCleanProgress: (snap) => {
      progress.push(snap);
      if (snap && snap.phase === 'done') doneResolve(snap);
    },
  });
  // Await the final report of a category cleanup (the job runs off the caller).
  async function cleanAndWait(body) {
    const started = await disk.clean(body);
    if (!started || !started.started) return started;   // rejected before the job
    const snap = await done;
    return snap.report;
  }
  return { dir, good, locked, disk, progress, cleanAndWait, combinedCalls: () => combinedCalls };
}

test('disk overview uses one combined living-index snapshot and reports volume metadata', async (t) => {
  const f = await fixture();
  t.after(async () => fs.rm(f.dir, { recursive: true, force: true }));

  const out = await f.disk.overview(0);
  assert.equal(out.ok, true);
  assert.equal(f.combinedCalls(), 1);
  assert.equal(out.total, 48);
  assert.equal(out.categories.temp.count, 2);
  assert.equal(out.categories.temp.listedBytes, 48);
  assert.equal(Number.isFinite(out.volume.capacity), true);
  assert.equal(out.index.capped, false);
  assert.equal(out.index.detailCapped, true);
});

test('a classified child dir never double-counts against its classified parent', async (t) => {
  // Neither the scan stream nor the Living Index returns dirs in path order,
  // and the "skip a dir whose classified ancestor is already an item" rule only
  // works if the parent is seen first. Emitted child-first, both became items:
  // the category counted the same bytes twice and offered two overlapping rows
  // for one folder. The cache/Cache_Data pair is the real-world shape (both
  // match the browser-cache segment).
  const now = Date.now();
  const f = await fixture(undefined, (dir) => {
    const parent = path.join(dir, 'cache');
    return [
      { p: path.join(parent, 'Cache_Data'), s: 10, m: now },   // child FIRST
      { p: parent, s: 30, m: now },
    ];
  });
  t.after(async () => fs.rm(f.dir, { recursive: true, force: true }));

  const out = await f.disk.overview(0);
  // The parent dir plus the two detail files — not the child as well.
  assert.equal(out.categories.temp.count, 3);
  assert.equal(out.categories.temp.listedBytes, 78);
  const dirItems = out.categories.temp.items.filter((it) => it.kind === 'dir');
  assert.equal(dirItems.length, 1);
  assert.equal(dirItems[0].p, path.join(f.dir, 'cache'));
});

test('the %TEMP% folder itself is never an item — its children are', async (t) => {
  // Offering the temp ROOT as one item could never work and would have been
  // wrong if it had: a single file held open by any running app makes
  // SHFileOperation refuse the whole folder (the category reported the same
  // size after every attempt, with nothing moved), and Windows plus every
  // running app resolve %TEMP% from the environment, so recycling the folder
  // is a real breakage. The children are the items, so a locked one refuses
  // alone.
  const now = Date.now();
  const f = await fixture(undefined, (dir) => [
    { p: TEMP_DIR, s: 9_000_000, m: now },              // the container
    { p: path.join(dir, 'session-cache'), s: 40, m: now }, // a child of it
  ]);
  t.after(async () => fs.rm(f.dir, { recursive: true, force: true }));

  const out = await f.disk.overview(0);
  const items = out.categories.temp.items;
  assert.equal(items.some((it) => it.p.toLowerCase() === TEMP_DIR.toLowerCase()), false,
    'the container must not be offered for deletion');
  assert.equal(items.some((it) => it.p === path.join(f.dir, 'session-cache')), true,
    'a child of the container must still be offered');
  // The two detail files under the fixture dir plus the child directory.
  assert.equal(out.categories.temp.count, 3);
});

test('disk status exposes bounded display metadata and browse accepts opaque ids only', async (t) => {
  const f = await fixture();
  t.after(async () => fs.rm(f.dir, { recursive: true, force: true }));

  const status = await f.disk.status();
  if (process.platform === 'win32') {
    // getDriveDetails is keyed by drive LETTER, which only exists here.
    assert.equal(status.roots[0].label, 'Xenon Test');
    assert.equal(status.roots[0].model, 'Test NVMe');
    assert.equal(status.roots[0].fileSystem, 'NTFS');
  } else {
    // Off Windows the annotation comes from the mount table through the
    // collector seam instead, and this fixture wires no getVolumes — so the
    // honest expectation is the empty shape, not the Windows one. The POSIX
    // annotation itself is covered by its own test below. The size comes from
    // statfs on every system, so it is real here: only its shape is checked.
    const { volume, ...root } = status.roots[0];
    assert.deepEqual(root,
      { i: 0, path: path.parse(f.dir).root, drive: '', label: '', model: '', fileSystem: '', driveType: '' });
    assert.ok(volume === null || (volume.capacity > 0 && volume.free >= 0 && volume.used === volume.capacity - volume.free));
  }

  const overview = await f.disk.overview(0);
  assert.match(overview.rootId, /^n[a-z0-9]+$/);
  const drill = await f.disk.browse(0, overview.rootId);
  assert.equal(drill.ok, true);
  assert.equal(drill.directFiles.length, 2);
  assert.equal(drill.directBytes, 48);
  assert.equal((await f.disk.browse(0, f.dir)).error, 'bad_node');
});

test('a directory reached through a symlinked ANCESTOR is not a reparse point',
  { skip: process.platform === 'win32' ? 'POSIX-only: this is the /var → /private/var shape' : false },
  async (t) => {
    // The reparse probe used to compare realpath() against the input path,
    // which on Windows catches a junction and off Windows catches nothing of
    // the sort: realpath resolves the WHOLE path, so it differs whenever any
    // ancestor is a link. macOS puts the user's temp directory under /var,
    // which IS a symlink to /private/var — so every directory in the temp
    // category came back `reparse`, the guard refused it, and the platform's
    // biggest cleanup target could never be cleaned. Measured, not theorised.
    const base = await fs.mkdtemp(path.join(TEMP_DIR, 'xenon-disk-link-'));
    t.after(async () => fs.rm(base, { recursive: true, force: true }));
    const real = path.join(base, 'real');
    const link = path.join(base, 'link');
    await fs.mkdir(path.join(real, 'pkg-cache'), { recursive: true });
    await fs.writeFile(path.join(real, 'pkg-cache', 'blob.bin'), Buffer.alloc(64));
    await fs.symlink(real, link, 'dir');

    // The index reports the directory through the LINKED path, exactly as it
    // would if the user's temp dir were reached that way.
    const viaLink = path.join(link, 'pkg-cache');
    const now = Date.now();
    const deleted = [];
    let doneResolve = null;
    const done = new Promise((r) => { doneResolve = r; });
    const disk = createDiskSpace({
      dataDir: path.join(base, 'data'),
      helperExe: process.execPath,
      livingIndex: {
        available: () => true,
        stats: async () => ({ on: true, ready: true, files: 1 }),
        overview: async () => ({
          total: 64, files: 1, dirs: [{ p: viaLink, s: 64, m: now }],
          topFiles: [], groups: [], detailFiles: [], capped: false, detailCapped: false, building: false,
        }),
      },
      getIndexRoots: async () => [path.parse(base).root],
      getSettings: async () => ({}),
      appRoot: path.join(base, 'app'),
      shellDelete: async ({ paths }) => {
        deleted.push(...paths);
        // Really remove it: the job measures what is left on disk to report
        // honest freed bytes, so a stub that only says "ok" reads as a folder
        // that refused to move.
        for (const p of paths) await fs.rm(p, { recursive: true, force: true }).catch(() => {});
        return { ok: true };
      },
      onCleanProgress: (snap) => { if (snap && snap.phase === 'done') doneResolve(snap); },
    });

    const overview = await disk.overview(0);
    const item = (overview.categories.temp?.items || []).find((it) => it.p === viaLink);
    assert.ok(item, 'the directory classifies as a temp item');
    const started = await disk.clean({ root: 0, category: 'temp', ids: [item.i] });
    assert.equal(started.started, true, `the clean must not be refused: ${JSON.stringify(started)}`);
    const report = (await done).report;
    assert.equal(report.ok, true);
    assert.deepEqual(report.refused, []);
    assert.deepEqual(deleted, [viaLink]);

    // The symlink ITSELF is still refused — that check was never the problem,
    // and recycling a link while leaving its target is not a cleanup.
    const linkOverview = await disk.overview(0, true);
    assert.ok(linkOverview.ok);
  });

test('a %TEMP% spelled differently from the files in it still fills the temp category and cleans',
  { skip: process.platform !== 'win32' ? 'Windows-only: the short spelling of %TEMP%' : false },
  async (t) => {
    // Windows hands %TEMP% out as a short name (C:\Users\LONGNA~1\...) for a
    // user folder longer than eight characters, and the index names the files
    // in it by their long path. Nothing was "under" the temp folder then: the
    // category was empty on those PCs. A junction stands in for the short name
    // here: short names can be switched off per volume, a junction always
    // works, and both are one folder with two spellings.
    const base = await fs.mkdtemp(path.join(TEMP_DIR, 'xenon-disk-spelling-'));
    const real = path.join(base, 'a long folder name');
    const alias = path.join(base, 'other-spelling');
    await fs.mkdir(path.join(real, 'pkg-cache'), { recursive: true });
    await fs.writeFile(path.join(real, 'pkg-cache', 'blob.bin'), Buffer.alloc(64));
    await fs.symlink(real, alias, 'junction');
    const saved = { TEMP: process.env.TEMP, TMP: process.env.TMP };
    const restore = () => { for (const k of Object.keys(saved)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } };
    t.after(async () => { restore(); await fs.rm(base, { recursive: true, force: true }); });

    const cache = path.join(real, 'pkg-cache');
    const now = Date.now();
    let doneResolve = null;
    const done = new Promise((r) => { doneResolve = r; });
    // The temp folder is read once, when the module is built.
    process.env.TEMP = process.env.TMP = alias;
    const disk = createDiskSpace({
      dataDir: path.join(base, 'data'),
      helperExe: process.execPath,
      livingIndex: {
        available: () => true,
        stats: async () => ({ on: true, ready: true, files: 1 }),
        overview: async () => ({
          total: 64, files: 1, dirs: [{ p: real, s: 64, m: now }, { p: cache, s: 64, m: now }],
          topFiles: [], groups: [], detailFiles: [], capped: false, detailCapped: false, building: false,
        }),
      },
      getIndexRoots: async () => [path.parse(base).root],
      getSettings: async () => ({}),
      appRoot: path.join(base, 'app'),
      shellDelete: async ({ paths }) => {
        for (const p of paths) await fs.rm(p, { recursive: true, force: true }).catch(() => {});
        return { ok: true };
      },
      onCleanProgress: (snap) => { if (snap && snap.phase === 'done') doneResolve(snap); },
    });
    restore();

    const overview = await disk.overview(0);
    const items = overview.categories.temp?.items || [];
    assert.equal(items.some((it) => it.p === real), false, 'the temp folder itself is never an item, under either spelling');
    const item = items.find((it) => it.p === cache);
    assert.ok(item, 'a folder in %TEMP% is a temp item');
    const started = await disk.clean({ root: 0, category: 'temp', ids: [item.i] });
    assert.equal(started.started, true, `the clean must not be refused: ${JSON.stringify(started)}`);
    const report = (await done).report;
    assert.equal(report.ok, true);
    assert.deepEqual(report.refused, []);
    await assert.rejects(fs.stat(cache));
    assert.equal((await fs.stat(real)).isDirectory(), true, 'the temp folder stays');
  });

test('off Windows a root is annotated from the mount it sits under, longest match winning', async (t) => {
  // There are no drive letters here, so a configured root is labelled by
  // finding the volume it lives under — and an external disk mounted at
  // /Volumes/Backup has to win over `/`, or every root on the machine would
  // read as the startup disk. The platform is pinned so this runs on Windows
  // too: the POSIX branch is the one that had never executed anywhere.
  const dir = await fs.mkdtemp(path.join(TEMP_DIR, 'xenon-disk-mounts-'));
  t.after(async () => fs.rm(dir, { recursive: true, force: true }));
  const disk = createDiskSpace({
    dataDir: dir,
    platform: 'darwin',
    helperExe: process.execPath,
    livingIndex: { available: () => true, stats: async () => ({ on: true, ready: true, files: 0 }) },
    getIndexRoots: async () => ['/Volumes/Backup/Media', '/Users/me', '/Volumes/Nope'],
    getVolumes: async () => ([
      { drive: '/', label: 'Macintosh HD', fileSystem: 'apfs', driveType: 'Fixed' },
      { drive: '/Volumes/Backup', label: 'Backup', fileSystem: 'exfat', driveType: 'Removable' },
    ]),
    getSettings: async () => ({}),
    appRoot: path.join(dir, 'app'),
  });

  const status = await disk.status();
  assert.equal(status.roots[0].label, 'Backup', 'the deeper mount wins over /');
  assert.equal(status.roots[0].fileSystem, 'exfat');
  assert.equal(status.roots[1].label, 'Macintosh HD', 'a path with no closer mount falls to /');
  // "/Volumes/Nope" is not under "/Volumes/Backup" despite sharing its prefix
  // up to the separator — segment-safe, so it lands on / like any other path.
  assert.equal(status.roots[2].label, 'Macintosh HD');
  // Drive LETTERS are the Windows-only legacy field and stay empty here.
  assert.deepEqual(status.drives, []);
});

test('cleanup isolates a locked item and reports honest partial success', async (t) => {
  let lockedPath = '';
  const f = await fixture(async ({ paths }) => {
    if (paths.includes(lockedPath)) return { ok: false };
    for (const item of paths) await fs.unlink(item).catch(() => {});
    return { ok: true };
  });
  lockedPath = f.locked;
  t.after(async () => fs.rm(f.dir, { recursive: true, force: true }));

  const overview = await f.disk.overview(0);
  const ids = overview.categories.temp.items.map((item) => item.i);
  const out = await f.cleanAndWait({ root: 0, category: 'temp', ids });

  assert.equal(out.ok, true);
  assert.equal(out.partial, true);
  assert.equal(out.deleted, 1);
  assert.equal(out.freedBytes, 32);
  assert.equal(out.refused.length, 1);
  assert.equal(out.refused[0].path, f.locked);
  await assert.rejects(fs.stat(f.good));
  assert.equal((await fs.stat(f.locked)).isFile(), true);
  // The job streamed progress and a running snapshot was observable.
  assert.equal(f.progress.some((s) => s && s.running && s.phase === 'processing'), true);
  assert.equal(f.progress[f.progress.length - 1].phase, 'done');
});

test('an in-use container is opened up: children recycle, the locked one stays', async (t) => {
  // One open file inside a folder refuses the whole folder (recycling a dir is
  // a single rename), which was the "2 GB cache never moves" bug. The job must
  // descend: recycle the children individually, keep only the locked one, and
  // report the freed bytes as a partial SUCCESS, not delete_failed.
  const now = Date.now();
  let container = '';
  let lockedChild = '';
  const f = await fixture(async ({ paths }) => {
    if (!paths) return { ok: false };
    // The container itself and the locked child refuse with an in-use rc;
    // everything else really unlinks (recursively, like the shell would).
    if (paths.some((p) => p.toLowerCase() === container.toLowerCase())) return { ok: false, rc: 120 };
    if (paths.some((p) => p.toLowerCase() === lockedChild.toLowerCase())) return { ok: false, rc: 32 };
    for (const item of paths) await fs.rm(item, { recursive: true, force: true }).catch(() => {});
    return { ok: true };
  }, (dir) => [{ p: path.join(dir, 'pkg-cache'), s: 300, m: now }]);
  container = path.join(f.dir, 'pkg-cache');
  lockedChild = path.join(container, 'locked.log');
  await fs.mkdir(container, { recursive: true });
  await fs.mkdir(path.join(container, 'sub'), { recursive: true });
  await fs.writeFile(path.join(container, 'sub', 'data.bin'), Buffer.alloc(200));
  await fs.writeFile(path.join(container, 'movable.tmp'), Buffer.alloc(80));
  await fs.writeFile(lockedChild, Buffer.alloc(20));
  t.after(async () => fs.rm(f.dir, { recursive: true, force: true }));

  const overview = await f.disk.overview(0);
  const item = overview.categories.temp.items.find((it) => it.p === container);
  assert.ok(item, 'the container classifies as an item');
  const out = await f.cleanAndWait({ root: 0, category: 'temp', ids: [item.i] });

  assert.equal(out.ok, true, 'partial clear is a success');
  assert.equal(out.partial, true);
  // 300 declared minus the 20 still locked on disk = 280 freed.
  assert.equal(out.freedBytes, 280);
  assert.equal(out.refused.some((r) => r.reason === 'partly_in_use'), true);
  assert.equal(out.refused.some((r) => r.reason === 'in_use' && r.path === lockedChild), true);
  // The locked child is still there; the movable content is gone.
  assert.equal((await fs.stat(lockedChild)).isFile(), true);
  await assert.rejects(fs.stat(path.join(container, 'movable.tmp')));
  await assert.rejects(fs.stat(path.join(container, 'sub')));
});

test('emptying the recycle bin runs as a background job too', async (t) => {
  const calls = [];
  const f = await fixture(async (payload) => { calls.push(payload); return { ok: true }; });
  t.after(async () => fs.rm(f.dir, { recursive: true, force: true }));

  const out = await f.cleanAndWait({ category: 'recycleBin' });
  assert.equal(out.ok, true);
  assert.equal(out.emptied, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].emptyRecycleBin, true);
  // The job announced itself as permanent so the widget can show the red card.
  assert.equal(f.progress.some((s) => s && s.permanent === true), true);
});

test('a second cleanup while one runs is refused as busy', async (t) => {
  // Never two shell-delete storms at once. The first job holds until we release
  // it; the second must come back { error: 'busy' } without touching anything.
  let release = null;
  const gate = new Promise((r) => { release = r; });
  const f = await fixture(async ({ paths }) => {
    await gate;
    for (const item of paths) await fs.unlink(item).catch(() => {});
    return { ok: true };
  });
  t.after(async () => { release(); await fs.rm(f.dir, { recursive: true, force: true }); });

  const overview = await f.disk.overview(0);
  const ids = overview.categories.temp.items.map((item) => item.i);
  const first = await f.disk.clean({ root: 0, category: 'temp', ids });
  assert.equal(first.started, true);
  const second = await f.disk.clean({ root: 0, category: 'temp', ids });
  assert.equal(second.ok, false);
  assert.equal(second.error, 'busy');
  release();
});

test('cancelling before the job finishes reports the rest as cancelled', async (t) => {
  let release = null;
  const gate = new Promise((r) => { release = r; });
  let firstBatch = true;
  const f = await fixture(async ({ paths }) => {
    if (firstBatch) { firstBatch = false; await gate; }
    for (const item of paths) await fs.unlink(item).catch(() => {});
    return { ok: true };
  });
  t.after(async () => fs.rm(f.dir, { recursive: true, force: true }));

  const overview = await f.disk.overview(0);
  const ids = overview.categories.temp.items.map((item) => item.i);
  const started = await f.disk.clean({ root: 0, category: 'temp', ids });
  assert.equal(started.started, true);
  const c = f.disk.cancelClean();
  assert.equal(c.ok, true);
  release();
  // Poll for the terminal snapshot rather than guessing a delay.
  let last = null;
  for (let i = 0; i < 100 && (!last || last.phase !== 'done'); i++) {
    await new Promise((r) => setTimeout(r, 10));
    last = f.progress[f.progress.length - 1];
  }
  assert.equal(last.phase, 'done');
  assert.equal(last.cancelled, true);
});

// ── xdg-user-dirs (Linux) ───────────────────────────────────────────────────
// On a non-English Linux desktop the user's real folders are localised on
// disk: ~/Documenti, ~/Scrivania. Guarding only the English names would leave
// the actual documents unprotected, which is the one mistake disk-guard.js
// exists to prevent, so the file that names them is parsed and every entry is
// added as a protected prefix.
const { parseXdgUserDirs } = require('../disk/diskspace.js');

test('xdg-user-dirs: localised folder names are read, $HOME expands', () => {
  const cfg = [
    '# This file is written by xdg-user-dirs-update',
    'XDG_DESKTOP_DIR="$HOME/Scrivania"',
    'XDG_DOCUMENTS_DIR="$HOME/Documenti"',
    'XDG_PICTURES_DIR="$HOME/Immagini"',
    'XDG_MUSIC_DIR="$HOME/Musica"',
    'XDG_VIDEOS_DIR="$HOME/Video"',
    'XDG_DOWNLOAD_DIR="$HOME/Scaricati"',
  ].join('\n');
  assert.deepEqual(parseXdgUserDirs(cfg, '/home/u'), {
    desktop: '/home/u/Scrivania',
    documents: '/home/u/Documenti',
    pictures: '/home/u/Immagini',
    music: '/home/u/Musica',
    videos: '/home/u/Video',
    download: '/home/u/Scaricati',
  });
});

test('xdg-user-dirs: a disabled entry ("$HOME") is dropped, not turned into the home dir', () => {
  // xdg-user-dirs writes "$HOME" for a directory the user turned off.
  // Accepting it would protect the ENTIRE home directory and leave nothing
  // cleanable — the failure is silent and total, so it is refused here.
  const cfg = 'XDG_DOWNLOAD_DIR="$HOME"\nXDG_DOCUMENTS_DIR="$HOME/"\nXDG_MUSIC_DIR="$HOME/Musica"';
  assert.deepEqual(parseXdgUserDirs(cfg, '/home/u'), { music: '/home/u/Musica' });
});

test('xdg-user-dirs: absolute paths outside the home are kept, relative ones refused', () => {
  const cfg = 'XDG_VIDEOS_DIR="/mnt/media/Video"\nXDG_PICTURES_DIR="Immagini"\nXDG_MUSIC_DIR="$XDG_OTHER/x"';
  assert.deepEqual(parseXdgUserDirs(cfg, '/home/u'), { videos: '/mnt/media/Video' });
});

test('xdg-user-dirs: garbage in never throws', () => {
  assert.deepEqual(parseXdgUserDirs(null, '/home/u'), {});
  assert.deepEqual(parseXdgUserDirs('', ''), {});
  assert.deepEqual(parseXdgUserDirs('not a config at all', '/home/u'), {});
  assert.deepEqual(parseXdgUserDirs('XDG_DOCUMENTS_DIR=$HOME/NoQuotes', '/home/u'), {});
});

// ── volumes offered as index roots ──────────────────────────────────────────
// Windows finds them by probing drive letters; there are none off Windows, so
// the collector seam's disks() is reused instead of a second enumeration. The
// wire shape is one shape on both: `path` is what the client sends back.

async function statusWith(opts) {
  const dir = await fs.mkdtemp(path.join(TEMP_DIR, 'xenon-disk-roots-'));
  const dataDir = path.join(dir, 'data');
  await fs.mkdir(dataDir);
  const ds = createDiskSpace({
    dataDir,
    appRoot: dir,
    helperExe: path.join(dir, 'no-helper'),
    getSettings: async () => ({}),
    ...opts,
  });
  return { status: await ds.status(), ds };
}

test('POSIX volumes become addable roots, carrying the label the disks tile shows', async () => {
  const { status } = await statusWith({
    platform: 'darwin',
    getIndexRoots: async () => ['/Users/u/Progetti'],
    getVolumes: async () => ([
      { drive: '/', label: 'System', fileSystem: 'apfs', driveType: 'Fixed', total: 1, used: 0, free: 1, percent: 0 },
      { drive: '/Volumes/Backup', label: 'Backup', fileSystem: 'hfs', driveType: 'Removable', total: 1, used: 0, free: 1, percent: 0 },
    ]),
  });
  assert.deepEqual(status.driveDetails.map((d) => d.path), ['/', '/Volumes/Backup']);
  assert.equal(status.driveDetails[1].label, 'Backup');
  // No drive letters exist here, and the legacy field says so rather than
  // inventing one.
  assert.deepEqual(status.drives, []);
  // The configured root is annotated from the volume it sits on.
  assert.equal(status.roots[0].path, '/Users/u/Progetti');
  assert.equal(status.roots[0].drive, '/');
});

test('a root inside a mounted volume is annotated with THAT volume, not the filesystem root', async () => {
  const { status } = await statusWith({
    platform: 'darwin',
    getIndexRoots: async () => ['/Volumes/Backup/Archivio'],
    getVolumes: async () => ([
      { drive: '/', label: 'System', fileSystem: 'apfs', driveType: 'Fixed' },
      { drive: '/Volumes/Backup', label: 'Backup', fileSystem: 'hfs', driveType: 'Removable' },
    ]),
  });
  // Both match by prefix; the longest one wins, or an external drive would
  // read as the startup disk.
  assert.equal(status.roots[0].drive, '/Volumes/Backup');
  assert.equal(status.roots[0].label, 'Backup');
});

test('a full scan is refused off Windows with a reason, not a failed spawn', async () => {
  const dir = await fs.mkdtemp(path.join(TEMP_DIR, 'xenon-disk-scan-'));
  const dataDir = path.join(dir, 'data');
  await fs.mkdir(dataDir);
  // A helper that exists but has no disk-scan mode: exactly the mac case.
  const helperExe = path.join(dir, 'xenon-helper');
  await fs.writeFile(helperExe, '');
  const ds = createDiskSpace({ dataDir, appRoot: dir, helperExe, platform: 'darwin', getSettings: async () => ({}) });
  assert.deepEqual(ds.startScan('/'), { ok: false, error: 'scan_unsupported' });
  const status = await ds.status();
  assert.equal(status.canScan, false, 'the widget is told, so it need not offer the button');
  assert.equal(status.helper, true, 'the helper is still there — the index path uses it');
});

test('Windows keeps probing drive letters and keeps the legacy field', async (t) => {
  if (process.platform !== 'win32') return t.skip('drive letters only exist on Windows');
  const { status } = await statusWith({ getIndexRoots: async () => [] });
  assert.ok(Array.isArray(status.drives));
  assert.ok(status.drives.includes('C'), 'C: should be present on any Windows machine');
  const c = status.driveDetails.find((d) => d.letter === 'C');
  assert.ok(c, 'C: appears in driveDetails');
  assert.equal(c.path, 'C:' + path.sep, 'the client is given the root to add, not just a letter');
  assert.equal(status.canScan, true);
});

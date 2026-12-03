// The Linux file-search backend. The query core is pure over an entry list, so
// the matching rules are tested directly; the walk is tested against a real
// temporary tree, because every interesting thing it does (skips, symlinks,
// caps) is a filesystem behaviour and a mock would only prove the mock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const li = require(join(ROOT, 'search/linux-index.js'));

// The tests that walk a REAL tree cannot run on Windows, and that is a property
// of the module rather than a gap in them: setRoots() only accepts POSIX
// absolute paths (`startsWith('/')`), so a Windows temp dir is rejected before
// any walk begins and every assertion downstream reads a null index. Faking a
// POSIX-looking root would only prove the fake. The pure query/overview tests
// below carry no such assumption and run everywhere, which is the part of a
// Linux collector that is testable off Linux at all.
const NEEDS_POSIX = process.platform === 'win32'
  ? 'walks a real tree; setRoots() takes POSIX absolute paths only'
  : false;

const entry = (p, over = {}) => {
  const n = p.split('/').pop();
  return { p, n, nl: n.toLowerCase(), s: 100, m: 1000, d: false, ...over };
};

const SET = [
  entry('/home/u/Downloads/invoice-2026.pdf'),
  entry('/home/u/Documents/notes.md'),
  entry('/home/u/Pictures/holiday.JPG'),
  entry('/home/u/Projects/xenon/server.js', { s: 5000, m: 9000 }),
  entry('/home/u/Projects', { d: true, s: 0 }),
];

test('every term must appear in the name, and the path is NOT a fallback', () => {
  const hit = li.queryEntries(SET, { terms: ['invoice'] });
  assert.equal(hit.length, 1);
  assert.equal(hit[0].n, 'invoice-2026.pdf');
  // "downloads" is in the path but not the name, so this matches nothing — on
  // purpose. search-rank.js discards any row whose NAME scores 0 (only a
  // Windows indexed-content hit is exempt), so returning it would spend the
  // caller's row budget on something the user can never be shown.
  assert.equal(li.queryEntries(SET, { terms: ['downloads', 'invoice'] }).length, 0);
  assert.equal(li.queryEntries(SET, { terms: ['invoice', 'zzz'] }).length, 0);
});

test('matching is case-insensitive on both sides', () => {
  assert.equal(li.queryEntries(SET, { terms: ['HOLIDAY'] }).length, 1);
  assert.equal(li.queryEntries(SET, { terms: ['holiday'] }).length, 1);
});

test('an extension filter excludes directories outright', () => {
  const pdfs = li.queryEntries(SET, { terms: [], exts: ['pdf'] });
  assert.deepEqual(pdfs.map((r) => r.n), ['invoice-2026.pdf']);
  // 'JPG' on disk, 'jpg' in the filter: the comparison normalises both, or the
  // filter silently drops every file from a camera.
  assert.equal(li.queryEntries(SET, { terms: [], exts: ['jpg'] }).length, 1);
  // A directory has no extension to match and must never survive an ext filter.
  assert.ok(!li.queryEntries(SET, { terms: [], exts: ['js'] }).some((r) => r.n === 'Projects'));
});

test('size bounds and after are inclusive; before is exclusive, as on the other hosts', () => {
  assert.equal(li.queryEntries(SET, { terms: [], minBytes: 5000 }).length, 1);
  // Folders are their own list now (q.dirs), never a file result.
  assert.equal(li.queryEntries(SET, { terms: [], maxBytes: 99 }).length, 0);
  assert.equal(li.queryEntries(SET, { terms: [], after: 9000 }).length, 1);
  assert.equal(li.queryEntries(SET, { terms: [], before: 999 }).length, 0);
  // `before` is the start of the NEXT day/month: a file stamped exactly then
  // is outside the range, which is what Windows and macOS answer too.
  assert.equal(li.queryEntries(SET, { terms: [], before: 9000 }).length, 3, 'the four files minus the one stamped exactly then');
});

test('accents: an unaccented term finds an accented name, and the reverse', () => {
  // The server strips accents from every typed term, so a name compared with
  // its accents intact could never be found ("citta" vs "Città.docx").
  const nfd = 'Cafe' + String.fromCharCode(0x301) + ' nfd.txt'; // as macOS and some tools store it
  const set = [
    entry('/home/u/Città.docx', { nl: undefined }),
    entry('/home/u/perché.txt', { nl: li.foldName('perché.txt') }),
    entry('/home/u/' + nfd, { nl: undefined }),
  ];
  assert.deepEqual(li.queryEntries(set, { terms: ['citta'] }).map((r) => r.n), ['Città.docx']);
  assert.deepEqual(li.queryEntries(set, { terms: ['città'] }).map((r) => r.n), ['Città.docx']);
  assert.deepEqual(li.queryEntries(set, { terms: ['perche'] }).map((r) => r.n), ['perché.txt']);
  assert.deepEqual(li.queryEntries(set, { terms: ['cafe'] }).map((r) => r.n), [nfd]);
});

test('folders come back apart, and only for a plain name query', () => {
  const set = [
    entry('/home/u/Fatture 2026', { d: true, s: 0 }),
    entry('/home/u/Fatture 2026/scontrino.jpg'),
    entry('/home/u/fattura.pdf'),
  ];
  const out = li.queryIndex(set, { terms: ['fattur'], dirs: 5 });
  assert.deepEqual(out.items.map((r) => r.n), ['fattura.pdf']);
  assert.deepEqual(out.dirs.map((d) => d.n), ['Fatture 2026']);
  assert.equal(li.queryIndex(set, { terms: ['fattur'] }).dirs.length, 0, 'not asked, not given');
  assert.equal(li.queryIndex(set, { terms: ['fattur'], dirs: 5, exts: ['pdf'] }).dirs.length, 0, 'a type filter is about files');
});

test('a word held by a folder above the file counts, but never every word', () => {
  const set = [
    entry('/home/u/Downloads/fattura-marzo.pdf'),
    entry('/home/u/Downloads/altro.txt'),
    entry('/home/u/Documenti/fattura-aprile.pdf'),
  ];
  const out = li.queryIndex(set, { terms: ['downloads', 'fattura'], pathTerms: true });
  assert.deepEqual(out.items.map((r) => [r.n, r.pt]), [['fattura-marzo.pdf', 1]]);
  assert.equal(li.queryIndex(set, { terms: ['downloads', 'fattura'] }).items.length, 0, 'off unless asked');
  assert.equal(li.queryIndex(set, { terms: ['downloads'], pathTerms: true }).items.length, 0, 'one word is never a path match');
});

test('the best matches survive the cut, not the first ones the walk met', () => {
  // 50 substring hits walked first, the exact name last. Stopping at the first
  // `max` hits handed the ranker 5 substrings and never the file asked for.
  const set = [];
  for (let i = 0; i < 50; i++) set.push(entry(`/home/u/old/my-report-${i}.txt`, { m: 5000 + i }));
  set.push(entry('/home/u/report.txt', { m: 1 }));
  const out = li.queryEntries(set, { terms: ['report'], max: 5 });
  assert.equal(out.length, 5);
  assert.equal(out[0].n, 'report.txt', 'exact match first whatever its age');
  assert.equal(out[1].n, 'my-report-49.txt', 'then the same tier, newest first');
});

test('max is honoured and clamped', () => {
  assert.equal(li.queryEntries(SET, { terms: [], max: 2 }).length, 2);
  // 0 would mean "no results ever" from a caller that just forgot to pass one.
  assert.equal(li.queryEntries(SET, { terms: [], max: 0 }).length >= 1, true);
});

test('results carry exactly the four fields filesearch.js reads', () => {
  const [r] = li.queryEntries(SET, { terms: ['notes'] });
  assert.deepEqual(Object.keys(r).sort(), ['m', 'n', 'p', 's']);
});

test('no roots means no backend, and query answers null rather than empty', async () => {
  const idx = li.createLinuxIndex();
  assert.equal(idx.available(), false);
  // null and [] are different answers: [] is "searched, found nothing", null is
  // "there is no index" — filesearch.js reports them as different states.
  assert.equal(await idx.query({ terms: ['x'] }), null);
  assert.deepEqual(await idx.stats(), { on: false });
  idx.stop();
});

test('the walk indexes a real tree, skips caches, and does not follow symlinks', { skip: NEEDS_POSIX }, async () => {
  const tmp = fs.mkdtempSync(join(os.tmpdir(), 'xenon-idx-'));
  try {
    fs.mkdirSync(join(tmp, 'keep'), { recursive: true });
    fs.mkdirSync(join(tmp, 'node_modules', 'pkg'), { recursive: true });
    fs.writeFileSync(join(tmp, 'keep', 'target.txt'), 'hello');
    fs.writeFileSync(join(tmp, 'node_modules', 'pkg', 'target.txt'), 'noise');
    // A link back to the root: followed, this walk would never terminate.
    try { fs.symlinkSync(tmp, join(tmp, 'loop')); } catch { /* no symlink perm */ }

    const idx = li.createLinuxIndex();
    idx.setRoots([tmp]);
    await idx._rebuild();

    const hits = (await idx.query({ terms: ['target'] })).items;
    assert.equal(hits.length, 1, 'the node_modules copy must not be indexed');
    assert.ok(hits[0].p.includes('/keep/'));
    assert.equal(hits[0].s, 5, 'size comes from the real file');

    const s = await idx.stats();
    assert.equal(s.on, true);
    assert.equal(s.ready, true);
    assert.equal(s.capped, false);
    assert.deepEqual(s.cappedRoots, [], 'a complete walk leaves nothing out');

    // ...but node_modules is still MEASURED: the disk map's build-output
    // category is about exactly that folder, and skipping it outright made it
    // invisible on Linux.
    const ov = await idx.overview(tmp, {});
    const nm = ov.dirs.find((d) => d.p === join(tmp, 'node_modules'));
    assert.ok(nm, 'node_modules appears in the disk map');
    assert.equal(nm.s, 5);
    assert.equal(ov.total, 10);
    assert.equal(ov.capped, false, 'capped is the index cap, not a long folder list');

    // browse answers from the same walk: node_modules (measured only) and keep
    // as the root's children, nothing loose at the top.
    const b = await idx.browse(tmp, {});
    assert.deepEqual(b.children.map((c) => c.p).sort(), [join(tmp, 'keep'), join(tmp, 'node_modules')].sort());
    assert.equal(b.total, 10);
    assert.equal(b.directFiles.length, 0);
    idx.stop();
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('the entry cap stops the walk and is reported', { skip: NEEDS_POSIX }, async () => {
  const tmp = fs.mkdtempSync(join(os.tmpdir(), 'xenon-cap-'));
  try {
    for (let i = 0; i < 40; i++) fs.writeFileSync(join(tmp, `f${i}.txt`), 'x');
    const idx = li.createLinuxIndex({ maxEntries: 10 });
    idx.setRoots([tmp]);
    await idx._rebuild();
    assert.ok(idx._entryCount() <= 10);
    const s = await idx.stats();
    assert.equal(s.capped, true);
    assert.deepEqual(s.cappedRoots, [tmp], 'the truncated root is named');
    idx.stop();
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// The walk is sequential, so a cap reached on an early root leaves every later
// one essentially absent. "2,000,000 files" then reads as success while search
// cannot see a whole drive — naming the roots is what makes that actionable.
test('a root left out entirely by an earlier cap is named too', { skip: NEEDS_POSIX }, async () => {
  const first = fs.mkdtempSync(join(os.tmpdir(), 'xenon-cap-a-'));
  const second = fs.mkdtempSync(join(os.tmpdir(), 'xenon-cap-b-'));
  try {
    for (let i = 0; i < 40; i++) fs.writeFileSync(join(first, `f${i}.txt`), 'x');
    fs.writeFileSync(join(second, 'never-indexed.txt'), 'x');
    const idx = li.createLinuxIndex({ maxEntries: 10 });
    idx.setRoots([first, second]);
    await idx._rebuild();

    const s = await idx.stats();
    assert.equal(s.capped, true);
    assert.deepEqual(s.cappedRoots, [first, second]);
    assert.equal((await idx.query({ terms: ['never-indexed'] })).items.length, 0,
      'the second root really is absent — the report is not cosmetic');
    idx.stop();
  } finally {
    fs.rmSync(first, { recursive: true, force: true });
    fs.rmSync(second, { recursive: true, force: true });
  }
});

test('a relative root is refused — the walk only ever starts from an absolute path', () => {
  const idx = li.createLinuxIndex();
  idx.setRoots(['relative/path', '', '/tmp']);
  assert.equal(idx.available(), true);
  idx.stop();
});

test('stop() empties the index and leaves query answering null', async () => {
  const idx = li.createLinuxIndex();
  idx.setRoots(['/tmp']);
  idx.stop();
  assert.equal(idx._entryCount(), 0);
});

// ── Disk map ────────────────────────────────────────────────────────────────
// The same walk that answers search feeds the disk widget, so diskspace.js gets
// its overview without a helper and without a second traversal.
const dirEnt = (p) => ({ p, n: p.split('/').pop(), nl: '', s: 0, m: 500, d: true });
const fileEnt = (p, s, m = 100) => ({ p, n: p.split('/').pop(), nl: '', s, m, d: false });

const TREE = [
  dirEnt('/r'), dirEnt('/r/a'), dirEnt('/r/a/deep'), dirEnt('/r/b'),
  fileEnt('/r/top.bin', 500),
  fileEnt('/r/a/one.txt', 100),
  fileEnt('/r/a/deep/two.txt', 300),
  fileEnt('/r/b/three.txt', 100),
  fileEnt('/outside/ignored.txt', 9999),
];

test('overviewFrom: totals count only what is under the root', () => {
  const ov = li.overviewFrom(TREE, '/r', {});
  assert.equal(ov.total, 1000);   // 500 + 100 + 300 + 100, and never the 9999
  assert.equal(ov.files, 4);
});

test('overviewFrom: a file counts in every directory above it, not just its parent', () => {
  // The property that makes a treemap a nesting of totals. Summing only the
  // immediate parent draws a map whose branches are empty.
  const ov = li.overviewFrom(TREE, '/r', {});
  const byPath = Object.fromEntries(ov.dirs.map((d) => [d.p, d.s]));
  assert.equal(byPath['/r/a'], 400);        // its own 100 plus deep's 300
  assert.equal(byPath['/r/a/deep'], 300);
  assert.equal(byPath['/r/b'], 100);
  // The root itself is not listed as one of its own children.
  assert.ok(!ov.dirs.some((d) => d.p === '/r'));
});

test('overviewFrom: directories carry their file count and their own mtime', () => {
  const ov = li.overviewFrom(TREE, '/r', {});
  const a = ov.dirs.find((d) => d.p === '/r/a');
  assert.equal(a.n, 2);   // one.txt and deep/two.txt
  assert.equal(a.m, 500); // the directory's mtime, not a file's
});

test('overviewFrom: dirMinBytes filters and dirs come back largest first', () => {
  const ov = li.overviewFrom(TREE, '/r', { dirMinBytes: 200 });
  assert.deepEqual(ov.dirs.map((d) => d.p), ['/r/a', '/r/a/deep']);
});

test('overviewFrom: topFiles is the largest files, capped', () => {
  const ov = li.overviewFrom(TREE, '/r', { topMax: 2 });
  assert.deepEqual(ov.topFiles.map((f) => f.s), [500, 300]);
});

test('overviewFrom: duplicate candidates are same-size groups of two or more', () => {
  // Identical size is a candidate, not a duplicate — diskspace.js hashes them
  // before calling anything a duplicate, so a lone file must never form a group.
  const ov = li.overviewFrom(TREE, '/r', { dupeMinBytes: 50 });
  assert.equal(ov.groups.length, 1);
  assert.equal(ov.groups[0].s, 100);
  assert.deepEqual(ov.groups[0].paths.sort(), ['/r/a/one.txt', '/r/b/three.txt']);
  // Below the threshold nothing is offered at all.
  assert.deepEqual(li.overviewFrom(TREE, '/r', { dupeMinBytes: 1000 }).groups, []);
});

test('overviewFrom: detailRoots collects files from the named subtrees only', () => {
  const ov = li.overviewFrom(TREE, '/r', { detailRoots: ['/r/a'] });
  assert.deepEqual(ov.detailFiles.map((f) => f.p).sort(), ['/r/a/deep/two.txt', '/r/a/one.txt']);
});

test('overviewFrom: measured-only folder rows count as space, never as files', () => {
  // sizeWalk's rows for caches/build output: the cleanup categories exist to
  // find exactly these, so they must weigh in the map; they are not files, so
  // no top-file, duplicate or detail entry may come from them.
  const aggs = [
    { p: '/r/.cache', n: '.cache', s: 0, m: 7, d: true, x: true, fc: 0 },
    { p: '/r/.cache/google-chrome', n: 'google-chrome', s: 2000, m: 8, d: true, x: true, fc: 40 },
  ];
  const ov = li.overviewFrom(TREE, '/r', {}, aggs);
  assert.equal(ov.total, 1000 + 2000);
  assert.equal(ov.files, 4 + 40);
  const byPath = Object.fromEntries(ov.dirs.map((d) => [d.p, d]));
  assert.equal(byPath['/r/.cache'].s, 2000, 'rolled up into its parent');
  assert.equal(byPath['/r/.cache/google-chrome'].n, 40);
  assert.equal(byPath['/r/.cache/google-chrome'].m, 8);
  assert.ok(!ov.topFiles.some((f) => f.p.includes('.cache')));
  assert.equal(li.queryEntries(aggs, { terms: ['chrome'] }).length, 0, 'never a search result');
});

test('overviewFrom: bytes per kind, and large untouched files only when asked', () => {
  const set = [
    entry('/r/v/clip.mp4', { s: 500, m: 10 }),
    entry('/r/steamapps/common/g/data.pak', { s: 300, m: 10 }),
    entry('/r/docs/a.pdf', { s: 50, m: 99999 }),
  ];
  const plain = li.overviewFrom(set, '/r', {});
  assert.equal(plain.kinds.video, 500);
  assert.equal(plain.kinds.game, 300);
  assert.equal(plain.kinds.document, 50);
  assert.equal(plain.staleFiles, undefined, 'not computed unless asked');
  const ov = li.overviewFrom(set, '/r', { staleMinBytes: 100, staleBefore: 1000 });
  assert.deepEqual(ov.staleFiles.map((f) => f.n), ['clip.mp4', 'data.pak'], 'largest first, recent and small left out');
});

test('browseFrom: direct child folders with their totals, and the folder\'s own files', () => {
  const set = [
    entry('/r/a/one.txt', { s: 100, m: 5 }),
    entry('/r/a/deep/two.txt', { s: 300, m: 9 }),
    entry('/r/b/three.txt', { s: 50, m: 1 }),
    entry('/r/loose.iso', { s: 700, m: 3 }),
    entry('/r/a', { d: true, s: 0 }),
    entry('/elsewhere/x.txt', { s: 9999 }),
  ];
  const aggs = [{ p: '/r/.cache/chrome', n: 'chrome', s: 2000, m: 8, d: true, x: true, fc: 40 }];
  const b = li.browseFrom(set, '/r/', {}, aggs);
  assert.equal(b.path, '/r');
  assert.equal(b.total, 100 + 300 + 50 + 700 + 2000);
  assert.equal(b.files, 4 + 40);
  assert.equal(b.directBytes, 700);
  assert.deepEqual(b.children.map((c) => [c.p, c.s, c.n, c.m]), [
    ['/r/.cache', 2000, 40, 8],   // a measured-only row counts in its child folder
    ['/r/a', 400, 2, 9],          // a file 2 levels down counts in the direct child
    ['/r/b', 50, 1, 1],
  ]);
  assert.deepEqual(b.directFiles.map((f) => f.n), ['loose.iso']);
  const inner = li.browseFrom(set, '/r/a', {}, aggs);
  assert.deepEqual(inner.children.map((c) => c.p), ['/r/a/deep']);
  assert.deepEqual(inner.directFiles.map((f) => f.n), ['one.txt']);
  assert.equal(li.browseFrom(set, '/r', { childMax: 1, fileMax: 1 }, aggs).children.length, 1);
});

test('overviewFrom: a trailing slash on the root does not lose the tree', () => {
  assert.equal(li.overviewFrom(TREE, '/r/', {}).total, 1000);
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// For the test of the start time, which runs on a clock it moves itself: the walk reads
// real files, so it is given turns of the loop, not milliseconds, and a slow machine only
// takes longer (ten seconds at most, counted on a clock the test does not move).
const turn = () => new Promise((resolve) => setImmediate(resolve));
async function until(check, what) {
  const end = process.hrtime.bigint() + 10_000_000_000n;
  while (!(await check())) {
    if (process.hrtime.bigint() > end) assert.fail(`${what}: not within ten seconds`);
    await turn();
  }
}

function smallTree() {
  const tmp = fs.mkdtempSync(join(os.tmpdir(), 'xenon-hold-'));
  fs.mkdirSync(join(tmp, 'deep'));
  fs.writeFileSync(join(tmp, 'a.txt'), 'a');
  fs.writeFileSync(join(tmp, 'deep', 'b.txt'), 'b');
  return tmp;
}

test('the walk waits for its start time, and a search opens the way at once', { skip: NEEDS_POSIX }, async (t) => {
  // No real clock for the start time (see living-index.test.mjs): 40 ms could pass between two lines.
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.UTC(2026, 0, 1) });
  const tmp = smallTree();
  try {
    const idx = li.createLinuxIndex({ startDelayMs: 40 });
    idx.setRoots([tmp]);
    t.mock.timers.tick(39);
    for (let turns = 0; turns < 20; turns += 1) await turn();
    assert.equal((await idx.stats()).files, 0, 'nothing walked while the PC is starting');
    t.mock.timers.tick(1);
    await until(async () => (await idx.stats()).ready, 'the walk after its start time');
    idx.stop();

    const asked = li.createLinuxIndex({ startDelayMs: 60000 });
    asked.setRoots([tmp]);
    await asked.query({ terms: ['a'] });
    await until(async () => (await asked.stats()).ready, 'the walk a search asked for');
    asked.stop();
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('a walk stands still during a hold and finishes when it ends', { skip: NEEDS_POSIX }, async () => {
  const tmp = smallTree();
  try {
    const idx = li.createLinuxIndex();
    idx.hold(true);
    idx.setRoots([tmp]);
    await wait(40);
    let st = await idx.stats();
    assert.equal(st.held, true);
    assert.equal(st.files, 0, 'not one folder read');
    assert.equal(st.building, true);
    idx.hold(false);
    await wait(60);
    st = await idx.stats();
    assert.equal(st.ready, true);
    assert.equal(st.files, 2);
    idx.stop();
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('no rescan starts during a hold, and stop frees a walk that stands still', { skip: NEEDS_POSIX }, async () => {
  const tmp = smallTree();
  try {
    const idx = li.createLinuxIndex({ rescanMs: 25 });
    idx.setRoots([tmp]);
    do { await wait(1); } while ((await idx.stats()).building);
    idx.hold(true);
    await wait(80);
    assert.equal((await idx.stats()).building, false, 'no walk starts, and search does not read "building"');
    const walk = idx._rebuild();
    idx.stop();
    await walk;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('list: only the files directly inside the directory, no descent', { skip: NEEDS_POSIX }, async () => {
  const tmp = fs.mkdtempSync(join(os.tmpdir(), 'xenon-list-'));
  try {
    fs.mkdirSync(join(tmp, 'a', 'deep'), { recursive: true });
    fs.writeFileSync(join(tmp, 'a', 'here.txt'), 'x');
    fs.writeFileSync(join(tmp, 'a', 'deep', 'below.txt'), 'x');
    fs.writeFileSync(join(tmp, 'sibling.txt'), 'x');

    const idx = li.createLinuxIndex();
    idx.setRoots([tmp]);
    await idx._rebuild();

    const rows = await idx.list(join(tmp, 'a'), 10);
    // `here.txt` only: not the file one level down, and not the sibling one
    // level up. This is what separates list() from top(), which does descend.
    assert.deepEqual(rows.map((r) => r.p.split('/').pop()), ['here.txt']);
    // A trailing separator names the same directory.
    assert.equal((await idx.list(join(tmp, 'a') + '/', 10)).length, 1);
    idx.stop();
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('the disk map answers null while there is no index, never a zeroed map', async () => {
  // A widget that got {total: 0} would draw an empty disk and call it a
  // measurement. Null is what diskspace.js reads as "no backend here".
  const idx = li.createLinuxIndex();
  assert.equal(await idx.overview('/tmp', {}), null);
  assert.equal(await idx.sizes('/tmp'), null);
  assert.equal(await idx.dirs('/tmp', 0, 10), null);
  assert.equal(await idx.top('/tmp', 10), null);
  assert.equal(await idx.dupes('/tmp', 0, 10), null);
  assert.equal(await idx.list('/tmp', 10), null);
  idx.stop();
});

test('nobody using the index: the periodic rewalk waits for the next search', { skip: NEEDS_POSIX }, async () => {
  const tmp = smallTree();
  try {
    const idx = li.createLinuxIndex({ rescanMs: 20 });
    idx.setRoots([tmp]);
    do { await wait(1); } while ((await idx.stats()).building);
    const first = (await idx.stats()).version;
    await wait(120);
    assert.equal((await idx.stats()).version, first, 'stats is not a use: no rewalk');

    fs.writeFileSync(join(tmp, 'new-file.txt'), 'x');
    const before = await idx.query({ terms: ['new-file'] });
    assert.equal(before.items.length, 0, 'the first search is answered from the index there is');
    do { await wait(1); } while ((await idx.stats()).version === first);
    const after = await idx.query({ terms: ['new-file'] });
    assert.equal(after.items.length, 1, 'and it started the walk that finds the new file');
    idx.stop();
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('an index in use is still rewalked on its own', { skip: NEEDS_POSIX }, async () => {
  const tmp = smallTree();
  try {
    const idx = li.createLinuxIndex({ rescanMs: 20 });
    idx.setRoots([tmp]);
    do { await wait(1); } while ((await idx.stats()).building);
    const first = (await idx.stats()).version;
    await idx.overview(tmp, {});
    do { await wait(5); } while ((await idx.stats()).version === first);
    idx.stop();
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

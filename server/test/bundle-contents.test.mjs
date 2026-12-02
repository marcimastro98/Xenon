// What a package holds (server/js/presets/bundle-contents.js): counted from its data the same
// way for the import window, the Store card and the creators' build, and read back from a
// catalog entry key by key. The new parts (icons, sounds, desktop, pump, outfit) are read
// here before the paths that check them again on the server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const requireCjs = createRequire(import.meta.url);
const BC = requireCjs('../js/presets/bundle-contents.js');
const { normalizeEntry } = requireCjs('../store-catalog/catalog-entry-clean.js');

const FULL = {
  theme: { accent: '#ff0055' },
  wallpaper: { name: 'x.png', data: 'data:image/png;base64,AAAA' },
  bg: { name: 'Rain', code: 'draw()' },
  topbar: { style: 'full' },
  pages: [{ name: 'Home', data: { items: [] } }, { name: 'Bad' }],
  widgets: [{ id: 'a', surface: 'tile', payload: {} }, { id: 'b', payload: {} }, { id: 'c', surface: 'ambient', payload: {} }],
  decks: [{ name: 'Stream' }],
  icons: { manifest: { id: 'neon-icons' }, icons: [{ id: 'one' }] },
  sounds: { manifest: { id: 'neon-sounds' }, clips: [{ id: 'one' }] },
  desktop: [{ widget: 'weather' }, { widget: 'neon-clock', surface: 'overlay', position: 'bottom', size: 'large', show: 'gaming' }, { widget: '../x' }],
  pump: { base: { face: 'clock', style: 'digital' }, moments: [] },
  outfit: ['topHat', 'topHat', 'cape', 'Bad-id'],
};

test('a package is counted part by part, in the order it is said', () => {
  const c = BC.count(FULL);
  assert.deepEqual(c, { theme: 1, wallpaper: 1, bg: 1, topbar: 1, pages: 1, widgets: 2, scenes: 1, decks: 1, icons: 1, sounds: 1, desktop: 2, pump: 1, outfit: 2 });
  assert.deepEqual(Object.keys(c), BC.PARTS.filter((p) => c[p]));
  assert.deepEqual(BC.count({}), {});
  assert.deepEqual(BC.count(null), {});
  assert.deepEqual(BC.count({ bg: { code: '  ' }, icons: { manifest: {}, icons: [] }, pump: { moments: [] } }), {});
});

test('the new parts are read field by field, with the choices the app knows', () => {
  assert.deepEqual(BC.readDesktop(FULL.desktop), [
    { widget: 'weather', surface: 'desktop', position: 'top-right', size: 'medium', show: 'always' },
    { widget: 'neon-clock', surface: 'overlay', position: 'bottom', size: 'large', show: 'gaming' },
  ]);
  assert.equal(BC.readDesktop(Array.from({ length: 40 }, () => ({ widget: 'weather' }))).length, BC.MAX_DESKTOP);
  assert.deepEqual(BC.readOutfit(FULL.outfit), ['topHat', 'cape']);
  assert.deepEqual(BC.readOutfit('topHat'), []);
  // A picture of the author's is not in the package: only Xenon's own art travels.
  const pump = BC.readPump({ base: { face: 'picture', items: ['art:aurora', '/uploads/pump-1.png'] }, moments: [{ when: {}, show: { face: 'picture', items: ['/uploads/x.png'] } }], name: 'Pump 1', extra: 1 });
  assert.deepEqual(pump.base.items, ['art:aurora']);
  assert.deepEqual(pump.moments[0].show.items, []);
  assert.equal('name' in pump, false);
  assert.equal('extra' in pump, false);
  assert.equal(BC.readPump({ base: { face: 'clock', note: 'x'.repeat(9000) } }), null);
});

test('words: one template for one, another for more, through the caller\'s translations', () => {
  assert.deepEqual(BC.words({ widgets: 3, theme: 1, pages: 1 }), ['Theme', '1 page', '3 widgets']);
  const it = { bundle_has_theme: 'Tema', bundle_has_widgets_many: '{n} widget' };
  assert.deepEqual(BC.words({ theme: 1, widgets: 2 }, (k, f) => it[k] || f), ['Tema', '2 widget']);
});

test('the Store catalog keeps a package\'s contents, known parts only, and nothing on other kinds', () => {
  const contents = { widgets: 3, theme: 1, junk: 2, pages: -1, icons: 1.5 };
  const bundle = normalizeEntry({ id: 'neon-pack', kind: 'bundle', name: 'Neon', code: 'x', contents });
  assert.deepEqual(bundle.contents, { theme: 1, widgets: 3 });
  assert.equal(normalizeEntry({ id: 'neon', kind: 'theme', name: 'Neon', code: 'x', contents }).contents, undefined);
  assert.equal(normalizeEntry({ id: 'neon-pack', kind: 'bundle', name: 'Neon', code: 'x' }).contents, undefined);
});

test('the parts are the hub\'s, in the same order', () => {
  const hub = path.join(import.meta.dirname, '..', '..', '..', 'xenon-supporter-hub', 'src', 'bundle-contents.js');
  if (!fs.existsSync(hub)) return;   // the hub is a sibling checkout, not always there
  const list = fs.readFileSync(hub, 'utf8').match(/BUNDLE_PARTS = Object\.freeze\(\[([^\]]+)\]/)[1];
  assert.deepEqual(list.match(/'([a-z]+)'/g).map((s) => s.slice(1, -1)), [...BC.PARTS]);
});

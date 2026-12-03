// The browser, second screen, smart home and UniFi tiles each watch the whole page for their
// tile appearing, moving or being re-mounted. The page changes all the time (the clock every
// second, every other widget's paint), so each one only rescans for a change in, or of, a tile
// of its own kind. These tests run the real filter lines of each module against the changes
// that must, and must not, wake it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODULES = {
  browser: 'server/js/browser-tile/browser-tile.js',
  secondscreen: 'server/js/second-screen-tile/second-screen-tile.js',
  smarthome: 'server/js/smart-home/smart-home.js',
  unifi: 'server/js/unifi-widget/unifi-widget.js',
};

/** The module's own `SEL`, `holdsTile` and `touches` lines, run on their own. */
function filterOf(file) {
  const src = readFileSync(join(ROOT, file), 'utf8');
  const lines = ['SEL', 'holdsTile', 'touches'].map((name) => {
    const m = new RegExp(`^\\s*const ${name} = .*$`, 'm').exec(src);
    assert.ok(m, `${file}: no "const ${name}" line`);
    return m[0];
  });
  return vm.runInNewContext(`${lines.join('\n')}\n({ SEL, touches })`);
}

/** A fake element: which selector it matches, which ancestor tile it sits in, which tile it holds. */
function el({ is = false, inside = false, holds = false } = {}) {
  return {
    nodeType: 1,
    matches: () => is,
    closest: () => (is || inside ? {} : null),
    querySelector: () => (holds ? {} : null),
  };
}
const text = { nodeType: 3 };
const rec = (target, added = [], removed = []) => ({ target, addedNodes: added, removedNodes: removed });

for (const [kind, file] of Object.entries(MODULES)) {
  const { SEL, touches } = filterOf(file);

  test(`${kind}: the filter looks for its own tile`, () => {
    assert.equal(SEL, `[data-dashboard-widget="${kind}"]`);
  });

  test(`${kind}: the clock and other widgets repainting do not wake it`, () => {
    assert.equal(touches(rec(el(), [text], [text])), false);
    assert.equal(touches(rec(el(), [el()], [el()])), false);
  });

  test(`${kind}: a change on a container that holds the tile is not a change of the tile`, () => {
    // The body or a page holds every tile; asking IT for a tile would wake on everything.
    assert.equal(touches(rec(el({ holds: true }), [el()], [])), false);
  });

  test(`${kind}: its tile added, moved or removed wakes it`, () => {
    assert.equal(touches(rec(el(), [el({ is: true })])), true);
    assert.equal(touches(rec(el(), [], [el({ is: true })])), true);
    assert.equal(touches(rec(el(), [], [el({ holds: true })])), true, 'a removed page that held the tile');
  });

  test(`${kind}: a change inside its tile wakes it (a re-mounted, emptied mount repaints)`, () => {
    assert.equal(touches(rec(el({ inside: true }), [], [text])), true);
    assert.equal(touches(rec(el({ inside: true }), [el()], [])), true);
  });
}

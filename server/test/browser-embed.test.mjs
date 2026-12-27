// Discord's own page inside the Discord tile: how large it is laid out, which part of it shows
// (js/browser-tile/embed.js), and what the server says of it (windows-tiles/browser-page-area.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { makePageArea, toArea } = require('../windows-tiles/browser-page-area.js');
const window = {};
vm.runInNewContext(readFileSync(new URL('../js/browser-tile/embed.js', import.meta.url), 'utf8'), { window });
const { pageSize, framing } = window.BrowserTileEmbed({});
const plain = (value) => JSON.parse(JSON.stringify(value));

// Discord as measured: 375 of servers and channels at the left, 82 of header above, members at the right.
const discord = (page, open = []) => {
  const members = page.w > 1000 ? 264 : 0;
  return { w: page.w, h: page.h, main: { x: 375, y: 82, w: page.w - 375 - members, h: page.h - 82 }, open };
};

function settle(space) {
  let page = pageSize(space, null);
  for (let i = 0; i < 8; i++) {
    const next = pageSize(space, discord(page));
    if (next.w === page.w && next.h === page.h) return { page, area: discord(page), rounds: i };
    page = next;
  }
  return assert.fail('the size never settles');
}

for (const space of [{ w: 700, h: 620 }, { w: 353, h: 655 }, { w: 1200, h: 340 }, { w: 780, h: 175 }, { w: 300, h: 220 }]) {
  test(`the chat alone fills a space of ${space.w} by ${space.h}`, () => {
    const { area } = settle(space);
    const seen = framing(space, area);
    assert.ok(Math.abs(seen.x - 375) <= 1 && Math.abs(seen.y - 82) <= 1, JSON.stringify(seen));
    assert.ok(Math.abs(area.main.w * seen.scale - space.w) <= 1.5, 'as wide as the space');
    assert.ok(Math.abs(area.main.h * seen.scale - space.h) <= 1.5, 'as high as the space');
    assert.ok(area.main.w >= 339 && area.main.h >= 199, 'never laid out too small to be used');
  });
}

test('in a tile half an Edge high the words stay large enough to read', () => {
  const space = { w: 780, h: 175 };
  assert.ok(framing(space, settle(space).area).scale > 0.85);
});

test('a menu open over the chat never moves it', () => {
  const page = { w: 900, h: 700 };
  const space = { w: 525, h: 618 };
  assert.deepEqual(plain(framing(space, discord(page, [{ x: 40, y: 140, w: 498, h: 486 }]))), plain(framing(space, discord(page))));
});

test('a page that is not a chat, as the sign-in, shows whole and wide enough for its code', () => {
  assert.deepEqual(plain(pageSize({ w: 980, h: 631 }, null)), { w: 994, h: 640 });
  assert.deepEqual(plain(framing({ w: 980, h: 631 }, { w: 994, h: 640, main: null, open: [] })), { scale: 980 / 994, x: 0, y: 640 - 631 * (994 / 980), cut: [0, 0, 0, 0] });
});

test('what the page answers is checked: only a path, sizes and boxes pass', () => {
  const good = { site: 'https://discord.com', path: '/channels/@me/1', view: [900, 600], main: [375, 82, 525, 518], open: [[1, 2, 30, 40], ['a', 0, 1, 1], [0, 0, 0, 0]] };
  assert.deepEqual(toArea(good), { site: 'https://discord.com', path: '/channels/@me/1', w: 900, h: 600, main: { x: 375, y: 82, w: 525, h: 518 }, open: [{ x: 1, y: 2, w: 30, h: 40 }] });
  assert.equal(toArea({ ...good, path: 'blank' }), null);          // about:blank: nothing loaded yet
  for (const bad of [null, undefined, 'x', {}, { ...good, view: [NaN, 1] }, { ...good, path: 5 }, { ...good, view: [1e9, 600] }]) assert.equal(toArea(bad), null);
  assert.equal(toArea({ ...good, main: { x: 1 } }).main, null);
  assert.equal(toArea({ ...good, open: Array(50).fill([0, 0, 10, 10]) }).open.length, 6);
});

test('a page that does not answer has no area, and one that is gone says so', async () => {
  const tiles = new Map([['a', { sessionId: 's' }]]);
  const area = (send) => makePageArea({ tiles, activeSession: (tile) => tile.sessionId, send });
  assert.equal(await area(async () => { throw new Error('timeout'); })('a'), null);
  await assert.rejects(area(async () => assert.fail('never asked'))('b'), /no_tile/, 'so that the tile opens it again');
  const asked = [];
  await area(async (method, params, session) => { asked.push([method, session, params.returnByValue]); return {}; })('a');
  assert.deepEqual(asked, [['Runtime.evaluate', 's', true]]);
});

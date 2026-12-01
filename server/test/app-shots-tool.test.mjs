// tools/app-shots: the dashboard copy serves the working tree read-only and the
// shooter only knows its own scenes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, appFile } from '../../tools/app-shots/serve.mjs';
import { pickScenes, cropTarget, viewportsFor, launchArgs, langsFrom } from '../../tools/app-shots/shoot.mjs';
import { SCENES } from '../../tools/app-shots/scenes.mjs';
import { parseArgs, frameTimes, sheetHtml } from '../../tools/app-shots/strip.mjs';

test('"/" is the dashboard and data/ is never served', () => {
  assert.match(appFile('/'), /server[\\/]index\.html$/);
  assert.match(appFile('/js/store-supporters/sparks-mail.js?v=1'), /server[\\/]js[\\/]store-supporters[\\/]sparks-mail\.js$/);
  assert.equal(appFile('/data/settings.json'), null);
  assert.equal(appFile('/../package.json'), null);
});

test('the copy answers APIs empty and writes nothing', async () => {
  const app = await startApp(0);
  try {
    const base = `http://127.0.0.1:${app.port}`;
    assert.match(await (await fetch(`${base}/`)).text(), /<script src="js\/store-supporters\/sparks-mail\.js"><\/script>/);
    assert.deepEqual(await (await fetch(`${base}/settings`)).json(), {});
    assert.equal((await fetch(`${base}/api/ai/xenon/balance`)).status, 404);
    assert.equal((await fetch(`${base}/data/settings.json`)).status, 404);
    assert.deepEqual(await (await fetch(`${base}/settings`, { method: 'POST', body: '{"x":1}' })).json(), { ok: false });
    const ctl = new AbortController();
    const live = await fetch(`${base}/events`, { signal: ctl.signal });
    assert.equal(live.headers.get('content-type'), 'text/event-stream');
    ctl.abort();
  } finally {
    await app.stop();
  }
});

test('a run by hand gets the answers it was given, and still writes nothing', async () => {
  const app = await startApp(0, { '/api/community/catalog': { ok: true, entries: [{ id: 'a', topic: 'weather' }] } });
  try {
    const base = `http://127.0.0.1:${app.port}`;
    assert.deepEqual(await (await fetch(`${base}/api/community/catalog`)).json(), { ok: true, entries: [{ id: 'a', topic: 'weather' }] });
    assert.deepEqual(await (await fetch(`${base}/api/community/catalog`, { method: 'POST' })).json(), { ok: false });
    assert.equal((await fetch(`${base}/api/community/trial`)).status, 404);
  } finally {
    await app.stop();
  }
});

test('scenes are picked by name, an unknown one is an error, none means all', () => {
  assert.deepEqual(pickScenes([]), Object.keys(SCENES));
  assert.deepEqual(pickScenes(['sparks-mail', '--out', 'x']), ['sparks-mail']);
  assert.deepEqual(pickScenes(['sparks-mail', '--lang', 'it,ja']), ['sparks-mail'], 'the languages are not scenes');
  assert.deepEqual(langsFrom(['--lang', 'it, ja,']), ['it', 'ja']);
  assert.deepEqual(langsFrom(['sparks-mail']), [''], 'one pass in the language of the scene');
  assert.throws(() => pickScenes(['nope']), /unknown scene: nope/);
  for (const [name, s] of Object.entries(SCENES)) assert.equal(typeof s.open, 'function', name);
});

test('a crop scene is shot as its box, the others as the whole page', () => {
  assert.equal(cropTarget('bit-chat', '.chat-panel'), '.chat-panel');
  assert.equal(cropTarget('bit-chat', undefined), null, 'no box named: whole page');
  assert.equal(cropTarget('sparks-mail', '.bm-card'), null);
  assert.equal(cropTarget('nope', '.x'), null);
});

test('a scene is shot at the computer and the phone, and sideways only when it asks', () => {
  const names = (scene) => viewportsFor(scene).map((v) => v.name);
  assert.deepEqual(names('sparks-mail'), ['desk', 'phone']);
  assert.deepEqual(names('call'), ['desk', 'phone', 'phone-side', 'small-side']);
  for (const v of viewportsFor('call').slice(2)) assert.ok(v.width > v.height, v.name + ' lies down');
});

test('--gpu draws with the graphics card, and is not taken for a scene name', () => {
  assert.deepEqual(launchArgs(['look-card']), []);
  assert.ok(launchArgs(['look-card', '--gpu']).includes('--enable-gpu'));
  assert.deepEqual(pickScenes(['look-card', '--gpu']), ['look-card']);
});

test('the Store home is shot on every screen it sells on, from the public catalog with invented authors', async () => {
  const names = (scene) => viewportsFor(scene).map((v) => v.name);
  assert.deepEqual(names('store-home'), ['desk', 'phone', 'edge', 'monitor']);
  const monitor = viewportsFor('store-home').find((v) => v.name === 'monitor');
  assert.deepEqual([monitor.width, monitor.height], [1920, 1080]);
  const catalog = SCENES['store-home'].routes['/api/community/catalog'];
  assert.ok(catalog.entries.some((e) => e.featured === 'main'), 'a hero to lead with');
  // Community makers' names never ship in a fixture: Xenon's own, or the invented studio.
  for (const e of catalog.entries) assert.ok(['xenon', 'Xenon', 'Studio North'].includes(e.author), e.id);
  assert.equal(SCENES['store-home'].routes['/api/community/supporter'].saved, false);
  assert.equal(SCENES['store-home-supporter'].routes['/api/community/supporter'].saved, true);
});

test('strip.mjs: a scene, a size, a span and a step; a bad one is an error, and the sheet says the time of each frame', () => {
  const opt = parseArgs(['bit-birth-play', '--size', 'phone', '--from', '2600', '--to', '2700', '--step', '50', '--clip', '1,2,30,40', '--cols', '3']);
  assert.equal(opt.scene, 'bit-birth-play');
  assert.equal(opt.size, 'phone');
  assert.deepEqual(opt.clip, { x: 1, y: 2, width: 30, height: 40 });
  assert.deepEqual(frameTimes(opt), [2600, 2650, 2700]);
  assert.throws(() => parseArgs(['nope']), /unknown scene/);
  assert.throws(() => parseArgs(['bit-birth-play', '--size', 'tv']), /unknown size/);
  assert.throws(() => parseArgs(['bit-birth-play', '--step', '0']), /out of range/);
  assert.throws(() => parseArgs(['bit-birth-play', '--clip', '1,2']), /x,y,w,h/);
  assert.throws(() => parseArgs(['bit-birth-play', '--to', '100000', '--step', '1']), /more than/);
  assert.throws(() => parseArgs(['bit-birth-play', '--fast', '1']), /unknown option/);
  const html = sheetHtml([{ ms: 0, src: 'data:image/png;base64,AA' }, { ms: 50, src: 'data:image/png;base64,AB' }], 2);
  assert.match(html, /repeat\(2,1fr\)/);
  assert.match(html, /<figcaption>50 ms<\/figcaption>/);
});

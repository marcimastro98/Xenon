// A widget Bit makes with the person's Bit in it: the page loads bit-kit.js and Xenon puts the file in. On 28 Dec 2026
// the AI had no way to get it, and drew a look-alike by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { bitKit, withBitKit } = require('../bit/kit.js');
const { readOwn } = require('../ai/ai-my-widgets.js');
const { validateWidgetPayload } = require('../sdk-widgets.js');
const { getSdkReference } = require('../ai/ai-knowledge.js');

const file = (path, text) => ({ path, data: Buffer.from(text).toString('base64') });
const manifest = file('manifest.json', JSON.stringify({ api: 1, name: 'Hop', version: '1.0.0', streams: ['bit'] }));
const page = file('index.html', '<!doctype html><script src="bit-kit.js" defer></script><script src="hop.js" defer></script>');

test('a page that loads the kit gets today\'s, whatever was sent under its name', async () => {
  const files = await withBitKit([manifest, page, file('bit-kit.js', 'old')]);
  assert.deepEqual(files.map((f) => f.path), ['manifest.json', 'index.html', 'bit-kit.js']);
  assert.equal(Buffer.from(files[2].data, 'base64').toString('utf8'), await bitKit());
  assert.equal(validateWidgetPayload({ id: 'hop', files }).ok, true, 'and it still passes the install checks');
});

test('any other widget is left alone', async () => {
  const plain = [manifest, file('index.html', '<p>bit-kit.js</p>')];
  assert.equal(await withBitKit(plain), plain);
});

test('the kit is named to the AI that edits the widget, never read out', async () => {
  const out = readOwn({ id: 'hop', files: await withBitKit([manifest, page]) });
  assert.equal(out.ok, true, 'the kit alone is over what a read may hand back');
  assert.deepEqual(out.files.map((f) => f.path), ['manifest.json', 'index.html']);
  assert.deepEqual(out.assets.map((f) => f.path), ['bit-kit.js']);
});

test('the section the AI is sent to exists, and says how to draw it', async () => {
  assert.match(JSON.stringify(await getSdkReference('your own bit')), /XenonBit\.mount/);
});

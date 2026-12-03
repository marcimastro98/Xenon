// The site's copies of the app's pump screen and light effects (tools/site-kits.mjs): they are
// the app's own files, never edited by hand, and the pump page on the site reaches nothing
// outside the site.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { siteKits } from '../../tools/site-kits.mjs';

const root = new URL('../../', import.meta.url);
const disk = (rel) => readFileSync(new URL(rel, root));
const kits = await siteKits();
const text = (rel) => String(kits.get(rel));

test('every copy on the site is what the app\'s files make now', () => {
  assert.ok(kits.size >= 5);
  for (const [rel, made] of kits) {
    assert.ok(disk(rel).equals(Buffer.from(made)), `${rel} is stale: run node tools/site-kits.mjs`);
  }
});

test('the pump page is kept out of search and loads only its own files', () => {
  const page = text('docs/pump-live/index.html');
  assert.match(page, /<meta name="robots" content="noindex">/);
  assert.match(page, /default-src 'self'; script-src 'self';[^"]*connect-src 'self'/);
  const loads = [...page.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(loads.sort(), ['pump-live.css', 'pump-live.js']);
});

test('the stand-in for Xenon comes after the rules it uses and before the face starts', () => {
  const script = text('docs/pump-live/pump-live.js');
  const at = (file) => {
    const i = script.indexOf(`/* ── ${file} ── */`);
    assert.ok(i >= 0, `${file} is in the page`);
    return i;
  };
  assert.ok(at('server/js/pump/pump-model.js') < at('tools/site-kits/pump-boot.js'));
  assert.ok(at('tools/site-kits/pump-boot.js') < at('server/js/pump/pump-face.js'));
  assert.ok(script.trimEnd().endsWith('})();'), 'the face script closes the page');
  assert.doesNotMatch(script, /server\/js\/streaming\/live-stream\.js/, 'no WebSocket stream on the site');
});

test('the stand-in answers only the site\'s own addresses and listens only to its own page', () => {
  const shim = readFileSync(new URL('tools/site-kits/pump-boot.js', root), 'utf8');
  assert.doesNotMatch(shim, /https?:\/\//, 'no outside address');
  assert.doesNotMatch(shim, /new WebSocket|XMLHttpRequest|sendBeacon/);
  assert.match(shim, /if \(url\.origin === location\.origin && route\) return route\(init\);/);
  assert.match(shim, /return reply\(\{ ok: false, error: 'site_demo' \}, 404\);/);
  assert.match(shim, /e\.origin !== location\.origin \|\| e\.source !== parent/);
  assert.match(shim, /parent\.postMessage\([^)]*, location\.origin\)/);
});

test('a picture from the visitor is an image of a known kind', () => {
  const shim = readFileSync(new URL('tools/site-kits/pump-boot.js', root), 'utf8');
  const rule = /const OWN_PICTURE = (\/.+\/);/.exec(shim);
  assert.ok(rule, 'the picture rule');
  const re = new RegExp(rule[1].slice(1, -1));
  assert.ok(re.test('data:image/png;base64,iVBORw0KGgo='));
  assert.ok(re.test('data:image/webp;base64,UklGRg=='));
  assert.ok(!re.test('data:image/svg+xml;base64,PHN2Zz4='), 'no SVG: it can hold script');
  assert.ok(!re.test('data:text/html;base64,PGI+'));
  assert.ok(!re.test('https://example.com/a.png'));
});

test('a picture the page takes is one the screens take', () => {
  // The page reads the file into a data URL, which base64 makes 4/3 as long, plus its prefix.
  const shim = readFileSync(new URL('tools/site-kits/pump-boot.js', root), 'utf8');
  const page = readFileSync(new URL('docs/pump-lights.js', root), 'utf8');
  const bytes = (src, name) => {
    const m = new RegExp(`const ${name} = ([0-9 *]+);`).exec(src);
    assert.ok(m, name);
    return m[1].split('*').reduce((n, f) => n * Number(f), 1);
  };
  const longest = Math.max(...['png', 'jpeg', 'gif', 'webp'].map((k) => `data:image/${k};base64,`.length));
  const sent = longest + 4 * Math.ceil(bytes(page, 'PICTURE_MAX') / 3);
  assert.ok(sent <= bytes(shim, 'OWN_PICTURE_MAX'), `${sent} characters is more than the screens take`);
});

// A picture picked for a tile (background, frame, sticker): what is sent to the server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const SRC = readFileSync(new URL('../js/dashboard-layout/tile-tokens-and-assets.js', import.meta.url), 'utf8');
const from = SRC.indexOf('async function _tileDownscaleImage(');
const CODE = SRC.slice(from);

// `drawable`: whether the browser can draw the file.
function load(drawable) {
  const sent = [];
  const ctx = {
    t: (key) => key,
    rasterToCanvas: async () => (drawable ? { toBlob: (cb, type) => cb({ type }) } : null),
    FormData: class { append(_, blob, name) { sent.push({ type: blob.type, name }); } },
    fetch: async () => ({ ok: true, json: async () => ({ url: '/uploads/x' }) }),
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx);
  return { upload: ctx.uploadTileAsset, sent };
}

test('a file the browser cannot draw is refused with the reason, and nothing is sent', async () => {
  const { upload, sent } = load(false);
  await assert.rejects(() => upload({ type: 'image/png' }, 512), /decor_picture_unreadable/);
  assert.equal(sent.length, 0);
});

test('only a photo becomes a JPEG: everything else keeps what is see-through', async () => {
  for (const [type, name] of [['image/svg+xml', 'tile.webp'], ['image/avif', 'tile.webp'], ['image/png', 'tile.png'], ['image/webp', 'tile.webp'], ['image/jpeg', 'tile.jpg']]) {
    const { upload, sent } = load(true);
    await upload({ type }, 512);
    assert.equal(sent[0].name, name, type);
  }
});

test('a GIF goes as it is, so it keeps moving', async () => {
  const { upload, sent } = load(false);
  await upload({ type: 'image/gif' }, 512);
  assert.equal(sent[0].name, 'tile.gif');
});

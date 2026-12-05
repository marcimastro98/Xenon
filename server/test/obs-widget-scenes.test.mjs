// The OBS tile asked OBS for its scenes once. When OBS was not up yet at that moment, its
// live state still arrived later over the stream, so Go live and Record worked while the
// scenes card kept "No scenes" until the page was loaded again (asked on Discord, Dec 2026).
// A scene added in OBS never showed either.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../js/streaming/obs-widget.js', import.meta.url), 'utf8');

// Just enough of an element for the tile: class lookups, children, text.
class FakeEl {
  constructor(cls, text) {
    this.className = cls || ''; this.textContent = text || ''; this.children = []; this.dataset = {};
    this.style = { setProperty() {} }; this.hidden = false;
    const own = () => new Set(this.className.split(/\s+/).filter(Boolean));
    this.classList = {
      add: (...c) => { const s = own(); c.forEach((x) => s.add(x)); this.className = [...s].join(' '); },
      remove: (...c) => { const s = own(); c.forEach((x) => s.delete(x)); this.className = [...s].join(' '); },
      toggle: (c, on) => { const s = own(); if (on ?? !s.has(c)) s.add(c); else s.delete(c); this.className = [...s].join(' '); },
      contains: (c) => own().has(c),
    };
  }
  get firstChild() { return this.children[0] || null; }
  append(...c) { this.children.push(...c.flatMap((x) => (x.isFragment ? x.children : [x]))); }
  appendChild(c) { this.append(c); return c; }
  replaceChildren(...c) { this.children = []; this.append(...c); }
  addEventListener() {}
  removeAttribute() {}
  setAttribute() {}
  closest() { return {}; }
  querySelector(sel) {
    const m = /^\.([\w-]+)$/.exec(sel);
    if (!m) return null;
    for (const c of this.children) {
      if (c.classList.contains(m[1])) return c;
      const deep = c.querySelector(sel);
      if (deep) return deep;
    }
    return null;
  }
}

function loadTile(answers) {
  const mount = new FakeEl('obs-widget-mount');
  const tile = new FakeEl('tile'); tile.append(mount);
  const calls = [];
  const ctx = {
    window: {}, setTimeout, clearTimeout,
    makeEl: (_tag, cls, text) => new FakeEl(cls, text),
    apiJson: async (path) => { calls.push(path); return answers[path](); },
    document: {
      querySelectorAll: () => [tile],
      createElement: () => new FakeEl(),
      createDocumentFragment: () => Object.assign(new FakeEl(), { isFragment: true }),
    },
    openSettingsCategory() {},
  };
  vm.runInNewContext(SRC, ctx);
  const sceneNames = () => mount.querySelector('.obs-scene-list').children.map((c) => c.textContent);
  return { widget: ctx.window.ObsWidget, calls, sceneNames, disconnected: () => mount.querySelector('.obs-wrap').classList.contains('obs-disconnected') };
}

const settle = () => new Promise((r) => setTimeout(r, 0));
const catalog = () => ({ capabilities: { obsConfigured: true } });

test('OBS opened after the tile asked: its scenes show as soon as its state arrives', async () => {
  let obs = { ok: false, scenes: [] };
  const tile = loadTile({ '/obs/scenes': () => obs, '/actions/catalog': catalog });
  tile.widget.renderWidgets();
  await settle();
  assert.equal(tile.disconnected(), true, 'OBS closed: the tile says so');
  obs = { ok: true, scenes: ['Main', 'BRB'] };
  tile.widget.onObs({ obsStreaming: false, obsRecording: false, obsScene: 'Main', obsMutes: {}, obsVolumes: {}, obsInputs: [] });
  await settle();
  assert.deepEqual(tile.sceneNames(), ['Main', 'BRB']);
  assert.equal(tile.disconnected(), false);
});

test('a scene added in OBS shows once it is on air', async () => {
  let obs = { ok: true, scenes: ['Main'] };
  const tile = loadTile({ '/obs/scenes': () => obs, '/actions/catalog': catalog });
  tile.widget.renderWidgets();
  await settle();
  obs = { ok: true, scenes: ['Main', 'Gaming'] };
  tile.widget.onObs({ obsScene: 'Gaming' });
  await settle();
  assert.deepEqual(tile.sceneNames(), ['Main', 'Gaming']);
});

test('state for a scene it already lists asks OBS for nothing more', async () => {
  const tile = loadTile({ '/obs/scenes': () => ({ ok: true, scenes: ['Main'] }), '/actions/catalog': catalog });
  tile.widget.renderWidgets();
  await settle();
  const asked = tile.calls.filter((p) => p === '/obs/scenes').length;
  for (let i = 0; i < 5; i++) tile.widget.onObs({ obsScene: 'Main', obsVolumes: { Mic: i } });
  await settle();
  assert.equal(tile.calls.filter((p) => p === '/obs/scenes').length, asked);
});

test('a tile showing "OBS is not answering" asks again when the layout is drawn again', async () => {
  let obs = { ok: false, scenes: [] };
  const tile = loadTile({ '/obs/scenes': () => obs, '/actions/catalog': catalog });
  tile.widget.renderWidgets();
  await settle();
  obs = { ok: true, scenes: ['Main'] };
  tile.widget.renderWidgets();
  await settle();
  assert.deepEqual(tile.sceneNames(), ['Main']);
  assert.equal(tile.disconnected(), false);
});

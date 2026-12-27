import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// A sound Discord refuses (another server's sound without Nitro answers 4018) used to flash the tile red and
// say nothing. The Soundboard tab now shows why, until the next tap.

const __dirname = dirname(fileURLToPath(import.meta.url));
const SOURCE = readFileSync(join(__dirname, '..', 'js', 'discord-widget', 'sound-tiles.js'), 'utf8');

// Just enough of an element for sound-tiles.js: children, listeners, closest() and querySelector() by class.
function node(cls = '') {
  const n = {
    className: cls, children: [], parent: null, hidden: false, title: '', type: '', innerHTML: '', listeners: {}, dataset: {}, attrs: {},
    setAttribute(k, v) { n.attrs[k] = v; },
    classList: { toggle() {} },
    before(k) { k.parent = n.parent; n.parent.children.splice(n.parent.children.indexOf(n), 0, k); },
    contains: () => false,
    append(...kids) { for (const k of kids) { k.parent = n; n.children.push(k); } },
    appendChild(k) { n.append(k); return k; },
    replaceChildren(...kids) { for (const k of n.children) k.parent = null; n.children = []; n.append(...kids.flatMap((k) => (k.fragment ? k.children : [k]))); },
    addEventListener(type, fn) { n.listeners[type] = fn; },
    has(c) { return n.className.split(' ').includes(c); },
    closest(sel) { const c = sel.slice(1); for (let p = n; p; p = p.parent) if (p.has(c)) return p; return null; },
    querySelector(sel) {
      const c = sel.slice(1);
      for (const k of n.children) { if (k.has(c)) return k; const deep = k.querySelector(sel); if (deep) return deep; }
      return null;
    },
  };
  return n;
}

const TWO = [{ id: '5', guildId: '9', name: 'Okaaaayyy' }, { id: '1', guildId: '', name: 'quack' }];

function rig(answer, { sounds = TWO.slice(0, 1), favs = [] } = {}) {
  const panel = node('dc-panel dc-panel--soundboard');
  const note = node('dc-sound-note'); note.hidden = true;
  const grid = node('dc-sound-grid');
  panel.append(node('dc-sound-hint'), note, grid);
  const mount = node('mount'); mount.append(panel);
  const window = {
    DiscordWidgetTabs: { t: (_k, fallback) => fallback },
    DiscordWidgetIcons: { ICONS: { deafOn: '<svg></svg>', star: '<svg></svg>' } },
  };
  const document = { documentElement: { lang: 'en' } };
  const context = vm.createContext({ window, document, hubSettings: { discordFavSounds: favs }, saveTileSetting: async (patch) => { Object.assign(context.hubSettings, patch); return true; } });
  vm.runInContext(SOURCE, context);
  const el = (_tag, cls, text) => Object.assign(node(cls), { textContent: text || '' });
  const sent = [];
  let tiles = null;
  // Like the widget's own runAction, it paints again before answering.
  const runAction = async (_btn, action) => { sent.push(action); tiles.paintSoundboard(mount); return answer(); };
  tiles = window.DiscordWidgetSoundTiles({ el, discordState: { connected: true, voice: { ok: true, channel: { id: '1' } }, sounds }, runAction, previewSound: () => {}, paint: () => tiles.paintSoundboard(mount) });
  tiles.paintSoundboard(mount);
  return { note, sent, grid, context, mount, choose: () => panel.querySelector('.dc-sound-choose').listeners.click(), paint: () => tiles.paintSoundboard(mount), tap: () => grid.children[0].children[0].listeners.click() };
}

test('a sound Discord refuses says why under the hint, and the next sound that plays clears it', async () => {
  let reply = { ok: false, error: 'sound_refused' };
  const r = rig(() => reply);
  await r.tap();
  assert.deepEqual({ ...r.sent[0] }, { type: 'discordSoundboard', sound: '9|5' });
  assert.equal(r.note.hidden, false, 'refused: the reason shows');
  reply = { ok: true };
  await r.tap();
  assert.equal(r.note.hidden, true, 'played: the reason goes');
});

test('another failure (Discord closed) does not blame Nitro', async () => {
  const r = rig(() => ({ ok: false, error: 'not_connected' }));
  await r.tap();
  assert.equal(r.note.hidden, true);
});

test('the private preview is headphones named as such, so it is not taken for the button that plays into the call', () => {
  const r = rig(() => ({ ok: true }));
  const prev = r.grid.children[0].children[1];
  assert.equal(prev.innerHTML, '<svg></svg>', 'the headphones glyph, not a play arrow');
  assert.equal(prev.attrs['aria-label'], 'Preview: only you hear it');
  assert.equal(prev.title, 'Preview: only you hear it');
});

const names = (r) => r.grid.children.map((k) => k.querySelector('.dc-sound-name')?.textContent || k.textContent);

test('the favourite sounds come first, the others under their own heading', () => {
  const r = rig(() => ({ ok: true }), { sounds: TWO, favs: ['1', '404'] });
  assert.deepEqual(names(r), ['quack', 'All sounds', 'Okaaaayyy'], 'one that is no longer there is left out');
  assert.equal(r.mount.querySelector('.dc-sound-bar-lbl').textContent, 'Favourites');
});

test('while choosing, a tap stars the sound, plays nothing and moves no tile', () => {
  const r = rig(() => ({ ok: true }), { sounds: TWO });
  r.choose();
  r.grid.children[1].listeners.click();
  assert.deepEqual([...r.context.hubSettings.discordFavSounds], ['1']);
  assert.deepEqual(names(r), ['Okaaaayyy', 'quack']);
  assert.equal(r.grid.children[1].attrs['aria-pressed'], 'true');
  assert.deepEqual(r.sent, []);
  r.choose();
  assert.deepEqual(names(r), ['quack', 'All sounds', 'Okaaaayyy']);
});

test('painting again with nothing changed keeps the same tiles', () => {
  const r = rig(() => ({ ok: true }), { sounds: TWO });
  const before = r.grid.children[0];
  r.paint();
  assert.equal(r.grid.children[0], before);
});

test('with the list full, favourites no longer in Discord make room for a new one', () => {
  const gone = Array.from({ length: 200 }, (_, i) => String(1000 + i));
  const r = rig(() => ({ ok: true }), { sounds: TWO, favs: gone });
  r.choose();
  r.grid.children[1].listeners.click();
  assert.deepEqual([...r.context.hubSettings.discordFavSounds], ['1']);
});

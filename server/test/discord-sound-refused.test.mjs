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
    className: cls, children: [], parent: null, hidden: false, title: '', type: '', innerHTML: '', listeners: {},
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

function rig(answer) {
  const panel = node('dc-panel dc-panel--soundboard');
  const note = node('dc-sound-note'); note.hidden = true;
  const grid = node('dc-sound-grid');
  panel.append(node('dc-sound-hint'), note, grid);
  const mount = node('mount'); mount.append(panel);
  const window = {
    DiscordWidgetTabs: { t: (_k, fallback) => fallback },
    DiscordWidgetIcons: { ICONS: { deafOn: '<svg></svg>' } },
  };
  const document = { createDocumentFragment: () => Object.assign(node(), { fragment: true }) };
  vm.runInNewContext(SOURCE, { window, document });
  const el = (_tag, cls, text) => Object.assign(node(cls), { textContent: text || '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } });
  const sent = [];
  let tiles = null;
  // Like the widget's own runAction, it paints again before answering: the tile tapped is gone by then.
  const runAction = async (_btn, action) => { sent.push(action); tiles.paintSoundboard(mount); return answer(); };
  tiles = window.DiscordWidgetSoundTiles({ el, discordState: { connected: true, voice: { ok: true, channel: { id: '1' } }, sounds: [{ id: '5', guildId: '9', name: 'Okaaaayyy' }] }, runAction, previewSound: () => {} });
  tiles.paintSoundboard(mount);
  return { note, sent, grid, tap: () => grid.children[0].children[0].listeners.click() };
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

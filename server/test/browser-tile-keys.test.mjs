// The keyboard of a Browser tab (js/browser-tile/keys.js), with a canvas made of a plain object.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CODE = ['measures.js', 'keys.js'].map((file) => readFileSync(new URL(`../js/browser-tile/${file}`, import.meta.url), 'utf8')).join('\n');

function tab({ streaming = true, field = false } = {}) {
  const heard = {};
  const sent = [];
  const window = {};
  vm.runInNewContext(CODE, { window });
  const { wireKeys } = window.BrowserTileKeys({ cdpModifiers: window.BrowserTileMeasures.cdpModifiers, relaySend: (message) => sent.push({ ...message.event }) });
  wireKeys({ tileId: 't', streaming, canvas: { addEventListener: (name, fn) => { heard[name] = fn; } }, ...(field && { group: { typing: { value: '', addEventListener: (name, fn) => { heard[name] = fn; } } } }) });
  const press = (key, more = {}) => {
    const e = { key, code: '', keyCode: 0, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, prevented: false, preventDefault() { this.prevented = true; }, ...more };
    heard.keydown(e);
    return e;
  };
  const paste = (text) => { const e = { clipboardData: { getData: () => text }, prevented: false, preventDefault() { this.prevented = true; } }; heard.paste(e); return e.prevented; };
  const said = () => sent.splice(0).map((e) => [e.kind, e.subtype, e.text ?? e.key, e.modifiers].filter((x) => x !== undefined).join(' '));
  return { press, paste, said, blur: () => heard.blur() };
}

test('a letter is a key and its character, and a shortcut is only the key', () => {
  const p = tab();
  p.press('a');
  assert.deepEqual(p.said(), ['key down a 0', 'key char a 0']);
  p.press('b', { ctrlKey: true });
  assert.deepEqual(p.said(), ['key down b 2']);
});

test('a sign typed with AltGr is typed, also where it is spelled Ctrl+Alt', () => {
  const p = tab();
  p.press('@', { ctrlKey: true, altKey: true });
  assert.deepEqual(p.said(), ['key down @ 3', 'key char @ 0']);
});

test('what was copied elsewhere on the PC is pasted as text, once', () => {
  const p = tab();
  p.press('v', { ctrlKey: true });
  p.paste('from the PC');
  assert.deepEqual(p.said(), ['text from the PC']);
});

test('what was copied in the page is pasted by the page, until the person goes elsewhere', () => {
  const p = tab();
  p.press('c', { ctrlKey: true });
  p.press('v', { ctrlKey: true });
  p.paste('older text of the PC');
  assert.deepEqual(p.said(), ['key down c 2', 'key down v 2']);
  p.blur();
  p.press('v', { ctrlKey: true });
  p.paste('newer text of the PC');
  assert.deepEqual(p.said(), ['text newer text of the PC']);
});

test('Enter stays in the page, and a tab that is not running hears nothing', () => {
  assert.equal(tab().press('Enter').prevented, true);
  const idle = tab({ streaming: false });
  idle.press('a');
  idle.paste('x');
  assert.deepEqual(idle.said(), []);
});

// A page inside another tile (embed.js): an unseen text field hears the keys, so composed letters, the
// emoji panel and the on-screen keyboard arrive as text.
function field() {
  const heard = {};
  const sent = [];
  const window = {};
  vm.runInNewContext(CODE, { window });
  const typing = { value: '', addEventListener: (name, fn) => { heard[name] = fn; } };
  const { wireKeys } = window.BrowserTileKeys({ cdpModifiers: window.BrowserTileMeasures.cdpModifiers, relaySend: (message) => sent.push(message.event.text ?? message.event.key) });
  wireKeys({ tileId: 't', streaming: true, group: { typing }, canvas: { addEventListener: () => assert.fail('the picture hears no key') } });
  const event = (more) => ({ altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, preventDefault() { this.prevented = true; }, ...more });
  return { heard, sent, typing, event };
}

test('a letter typed in the field is sent once, and does not stay in it', () => {
  const f = field();
  const e = f.event({ key: 'a' });
  f.heard.keydown(e);
  assert.deepEqual([f.sent, e.prevented], [['a', 'a'], true]);
});

test('a composed letter, and what the on-screen keyboard writes, go as text when they are whole', () => {
  const f = field();
  f.heard.keydown(f.event({ key: 'Dead' }));
  f.heard.keydown(f.event({ key: 'Process', keyCode: 229, isComposing: true }));
  f.typing.value = 'に';
  f.heard.input({ isComposing: true });
  assert.deepEqual(f.sent, []);
  f.typing.value = '日本';
  f.heard.compositionend();
  f.heard.input({ isComposing: false });
  assert.deepEqual([f.sent, f.typing.value], [['日本'], '']);
});

test('Tab is the page\'s, but after Escape it leaves the page: the keyboard is never trapped', () => {
  const p = tab();
  assert.equal(p.press('Tab').prevented, true);
  p.press('Escape');
  p.press('Shift', { shiftKey: true });
  p.said();
  assert.equal(p.press('Tab', { shiftKey: true }).prevented, false);
  assert.deepEqual(p.said(), []);
  assert.equal(p.press('Tab').prevented, true, 'once');
  p.press('Escape');
  p.press('a');
  assert.equal(p.press('Tab').prevented, true, 'typing again stays in the page');
});

test('what the page pastes by itself never comes a second time from the text field', () => {
  const p = tab({ field: true });
  p.press('c', { metaKey: true });
  p.press('v', { metaKey: true });
  p.said();
  assert.equal(p.paste('a password copied on the PC'), true, 'the field does not take it');
  assert.deepEqual(p.said(), []);
});

// A new Deck key: an empty key asks what it should do, then only for what that needs. It names
// itself, picks its icon, and an installed app is chosen by name, never by typing its path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { languagesWith } from './i18n-source.mjs';
import { engineSource } from './engine-source.mjs';

const require = createRequire(import.meta.url);
const DA = require('../js/deck/deck-actions.js');
const { listDeckApps, pickDeckApp } = require('../deck/installed-apps.js');
const { isAllowedAppPath } = require('../actions/registry-app-paths.js');
const source = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

const box = vm.createContext({ window: {}, URL, setTimeout, clearTimeout });
vm.runInContext(source('../js/deck-editor/new-key-model.js'), box);
vm.runInContext(source('../js/deck/empty-key.js'), box);
vm.runInContext(source('../js/deck/deck-icons.js'), box);
const { autoTitle, autoIcon, missingParam } = box.window.DeckNewKeyModel;
const t = (key) => `<${key}>`;
const spec = (type) => DA.actionSpec(type);

const APPS = [
  { name: 'Zed', kind: 'macapp', target: '/Applications/Zed.app' },
  { name: 'atlas', kind: 'lnk', target: 'C:\\Start Menu\\Atlas.lnk' },
  { name: 'Mail', kind: 'store', target: 'Vendor.Mail_abc!App' },
];
const installed = async () => APPS;

test('the list of apps carries names and ids, sorted, and no path', async () => {
  const list = await listDeckApps(installed);
  assert.deepEqual(list.map((a) => a.name), ['atlas', 'Mail', 'Zed']);
  assert.deepEqual(Object.keys(list[0]).sort(), ['id', 'name']);
  assert.ok(!JSON.stringify(list).match(/Applications|Start Menu|Vendor/));
});

test('a picked app becomes an action the server accepts, and an unknown id nothing', async () => {
  const id = async (name) => (await listDeckApps(installed)).find((a) => a.name === name).id;
  const icon = async () => 'data:image/png;base64,AA==';
  const zed = await pickDeckApp(await id('Zed'), installed, icon);
  assert.deepEqual(zed.action, { type: 'openApp', path: '/Applications/Zed.app' });
  assert.ok(isAllowedAppPath(zed.action.path, 'darwin'));
  assert.ok(isAllowedAppPath((await pickDeckApp(await id('atlas'), installed, icon)).action.path, 'win32'));
  const mail = await pickDeckApp(await id('Mail'), installed, icon);
  assert.deepEqual(DA.validateAction(mail.action), mail.action);
  assert.equal(await pickDeckApp('/Applications/Zed.app', installed, icon), null);
});

test('an app whose icon cannot be read still makes a key', async () => {
  const [{ id }] = await listDeckApps(installed);
  const app = await pickDeckApp(id, installed, async () => { throw new Error('no icon'); });
  assert.equal(app.icon, null);
  assert.equal(autoIcon(spec('openApp'), {}, app.icon).value, 'computer');
});

test('a key names itself after what it does', () => {
  assert.equal(autoTitle(spec('openUrl'), { url: 'https://www.example.com/a?b=1' }, '', t), 'example.com');
  assert.equal(autoTitle(spec('openUrl'), { url: 'example.org/x' }, '', t), 'example.org');
  assert.equal(autoTitle(spec('openUrl'), { url: '' }, '', t), '<deck_act_openUrl>');
  assert.equal(autoTitle(spec('hotkey'), { keys: 'ctrl+c' }, '', t), 'ctrl+c');
  assert.equal(autoTitle(spec('openFile'), { path: 'C:\\docs\\notes.txt' }, '', t), 'notes');
  assert.equal(autoTitle(spec('obsScene'), {}, 'Live', t), 'Live');
});

test('every action starts with an icon the Deck can draw', () => {
  const drawn = new Set(box.window.DeckIcons.ids());
  assert.ok(drawn.size > 40);
  const wrong = DA.ACTION_CATALOG.filter((a) => !a.hidden).map((a) => autoIcon(a, {}, null).value).filter((v) => !drawn.has(v));
  assert.deepEqual(wrong, []);
});

test('a key is not added while the one thing it needs is missing', () => {
  assert.equal(missingParam(spec('openUrl'), { url: ' ' }), 'url');
  assert.equal(missingParam(spec('hotkey'), { keys: '' }), 'keys');
  assert.equal(missingParam(spec('volume'), { mode: 'up' }), '');
  assert.equal(missingParam(spec('volume'), { mode: 'set', value: '' }), 'value');
});

test('a finger arms an empty key first; a mouse, or the first key of an empty Deck, opens at once', () => {
  const key = () => {
    const on = new Set();
    const node = { classList: { add: (c) => on.add(c), remove: (c) => on.delete(c) }, addEventListener: (_type, fn) => { node.press = (pointerType) => fn({ pointerType }); } };
    return Object.assign(node, { on });
  };
  const opened = [];
  const [a, b, c] = [key(), key(), key()];
  box.window.DeckEmptyKey.bind(a, false, () => opened.push('a'));
  box.window.DeckEmptyKey.bind(b, false, () => opened.push('b'));
  box.window.DeckEmptyKey.bind(c, true, () => opened.push('c'));
  a.press('touch');
  assert.deepEqual([opened.length, a.on.has('is-armed')], [0, true]);
  b.press('touch');
  assert.deepEqual([opened.length, a.on.has('is-armed'), b.on.has('is-armed')], [0, false, true]);
  b.press('touch');
  a.press('mouse');
  c.press('touch');
  assert.deepEqual(opened, ['b', 'a', 'c']);
});

test('the new words are in every language', () => {
  const all = languagesWith('deck_edit_more');
  assert.equal(all.length, 11);
  for (const key of ['deck_new_title', 'deck_new_first', 'deck_new_which_app', 'deck_new_app_search', 'deck_new_app_path', 'deck_new_no_app', 'deck_new_app_gone', 'deck_new_add', 'deck_new_missing', 'deck_slot_add']) assert.deepEqual(languagesWith(key), all, key);
});

test('a key for an app link takes the name of the app, and waits for the link', () => {
  const spec = DA.actionSpec('openAppLink');
  const t = (key) => key;
  assert.equal(autoTitle(spec, { link: 'obsidian://open?vault=Notes' }, '', t), 'Obsidian');
  assert.equal(autoTitle(spec, { link: '' }, '', t), 'deck_act_openAppLink');
  assert.equal(missingParam(spec, { link: '' }), 'link');
  assert.equal(missingParam(spec, { link: 'obsidian://open' }), '');
});

test('a paired phone is not offered what it may not add, and never sees the PC\'s apps', () => {
  const remote = require('../paired/remote-actions.js');
  const types = remote.pcOnlyTypes(DA.ACTION_CATALOG);
  for (const type of ['openApp', 'openUrl', 'openAppLink', 'hotkey', 'typeText', 'runScript']) assert.ok(types.includes(type), type);
  for (const type of ['media', 'volume', 'micMute', 'screenshot']) assert.ok(!types.includes(type), type);
  const server = engineSource();
  const guarded = server.slice(server.indexOf('const CSRF_MUTATION_PATHS = new Set(['));
  assert.match(guarded.slice(0, guarded.indexOf(']);')), /'\/deck\/app-pick', '\/deck\/apps'/);
  const { remotePathAllowed } = require('../paired/remote-access.js');
  for (const path of ['/deck/app-pick', '/deck/apps']) assert.equal(remotePathAllowed(path, 'GET'), false, path);
});

test('a swipe turns the page when it goes far or fast, the way the keys go', () => {
  vm.runInContext(source('../js/deck/page-swipe.js'), box);
  const { turnOf } = box.window.DeckPageSwipe;
  assert.equal(turnOf(-300, 1000, 900), 1);
  assert.equal(turnOf(300, 1000, 900), -1);
  assert.equal(turnOf(-100, 1000, 900), 0);
  assert.equal(turnOf(-60, 1000, 80), 1);
  assert.equal(turnOf(-20, 1000, 20), 0);
});

test('one push on a trackpad turns one page, whatever it goes on scrolling after', () => {
  vm.runInContext(source('../js/grid/wheel-push.js'), box);
  const { create, sideways } = box.window.WheelPush;
  const turns = (events) => {
    const push = create();
    return events.map(([at, dx]) => push.turn(dx, at)).filter(Boolean);
  };
  // Growing, then the long tail of a real push: 70 events in about 1.1 s.
  const pushFrom = (start, sign = 1) => Array.from({ length: 70 }, (_, i) => [start + i * 16, sign * (i < 8 ? 4 + i * 12 : Math.max(1, 90 * 0.93 ** (i - 8)))]);
  assert.deepEqual(turns(pushFrom(0)), [1]);
  assert.deepEqual(turns(pushFrom(0, -1)), [-1]);
  assert.deepEqual(turns([[0, 6], [16, 8], [32, 5]]), [], 'a small slip turns nothing');
  assert.deepEqual(turns([...pushFrom(0), ...pushFrom(1500)]), [1, 1], 'after a rest');
  assert.deepEqual(turns([...pushFrom(0).slice(0, 45), ...pushFrom(730)]), [1, 1], 'pushed again while the first still slides');
  assert.deepEqual(turns([...pushFrom(0).slice(0, 30), ...pushFrom(490, -1)]), [1, -1], 'turned back');
  // The Deck's last page turned the dashboard's: the tail, now over another page, is still the same push.
  const shared = create();
  const steps = pushFrom(0).map(([at, dx]) => shared.once({ deltaX: dx, deltaY: 0, timeStamp: at }, dx >= 24 ? 1 : 0));
  assert.deepEqual([steps.filter((s) => s === 1).length, steps.slice(3).filter((s) => s === null).length], [1, 67]);
  assert.deepEqual([{ deltaX: 9, deltaY: 2 }, { deltaX: 3, deltaY: 9 }, { deltaX: 0, deltaY: 9, shiftKey: true }, { deltaX: 9, deltaY: 0, ctrlKey: true }].map(sideways), [9, 0, 9, 0]);
});

// A language whose word is the English one leaves it out of its file (i18n-*.test.mjs hold them to that).
test('every field a key can ask for has a name, never its code', () => {
  for (const a of DA.ACTION_CATALOG.filter((one) => !one.hidden)) {
    for (const p of a.params.filter((one) => one.kind !== 'hidden')) {
      const key = p.labelKey || 'deck_param_' + p.name;
      assert.ok(languagesWith(key).includes('en'), `${a.type}: ${key}`);
      for (const o of p.kind === 'select' ? p.options : []) assert.ok(languagesWith(p.optionKeys?.[o] || 'deck_opt_' + o).includes('en'), `${a.type}: ${o}`);
    }
  }
});

test('a timer without its minutes is not a key yet; its name may stay empty', () => {
  assert.equal(missingParam(spec('timerStart'), { label: '', minutes: '' }), 'minutes');
  assert.equal(missingParam(spec('timerStart'), { label: '', minutes: '5' }), '');
});

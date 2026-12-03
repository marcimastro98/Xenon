// An iCUE LINK hub that Xenon takes only while Airflow runs. With Airflow off and iCUE closed
// nobody lights it, and a hub whose own saved look was turned off in iCUE stays black. A beta
// tester hit exactly that (2 Dec 2026): the Lighting page only said "check that iCUE is open".
// It now lists the hub as driven by nobody, says Xenon lights it while Airflow works, and opens
// the Fans menu where Airflow starts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';
import { makeDom } from './mini-dom.mjs';

const require = createRequire(import.meta.url);
const { idleLinkHub } = require('../airflow/drivers.js');
const held = require('../lighting-native/held.js');
const { driversOf } = require('../lights/drivers.js');
const { DEVICE_ID, MODEL, MAKER } = require('../airflow/link-lights.js');

const HUB = { id: DEVICE_ID, name: MODEL, maker: MAKER };

test('Airflow says a hub here is idle only when it found one and does not hold it', () => {
  const off = { unavailable: { link: 'link-off' } };
  assert.equal(idleLinkHub(off, { options: { linkHub: true }, drive: 'off' }), 'airflow-off');
  assert.equal(idleLinkHub(off, { options: { linkHub: true }, mode: 'pc' }), 'airflow-off', 'the PC drives: still Airflow to change');
  assert.equal(idleLinkHub(off, { options: { linkHub: false } }), 'not-allowed');
  assert.equal(idleLinkHub(off, null), 'not-allowed', 'no model yet: the switch is off by default');
  for (const why of ['no-hub', 'vendor-app', undefined]) {
    assert.equal(idleLinkHub({ unavailable: { link: why } }, { options: { linkHub: true } }), null, String(why));
  }
  assert.equal(idleLinkHub({ unavailable: {} }, { options: { linkHub: true } }), null, 'held: its lights are a device already');
  assert.equal(idleLinkHub(null, { options: { linkHub: true } }), null, 'never looked');
});

test('held.js lists what a holder could take, and forgets it when told', () => {
  let answer = [{ ...HUB, why: 'airflow-off' }];
  const leave = held.addIdle(() => answer);
  assert.deepEqual(held.idle(), [{ ...HUB, why: 'airflow-off' }]);
  answer = [];
  assert.deepEqual(held.idle(), []);
  answer = [{ ...HUB, why: 'not-allowed' }];
  leave();
  assert.deepEqual(held.idle(), []);
});

test('the Lighting list shows the idle hub as driven by nobody, with why and the Fans fix', () => {
  const [row] = driversOf({ idle: [{ ...HUB, why: 'airflow-off' }] });
  assert.deepEqual(row, { id: DEVICE_ID, name: MODEL, brand: MAKER, who: 'nobody', reasonKey: 'lighting_link_airflow_off', fix: 'fans' });
  assert.equal(driversOf({ idle: [{ ...HUB, why: 'not-allowed' }] })[0].reasonKey, 'lighting_link_not_allowed');
  assert.equal(driversOf({ idle: [{ ...HUB, why: 'something new' }] })[0].reasonKey, 'lighting_link_airflow_off');
  assert.deepEqual(driversOf({ connected: true, idle: [{ ...HUB, why: 'airflow-off' }] }), [], 'iCUE connected lights it');
  assert.deepEqual(driversOf({}), []);
});

test('Airflow registers the hub with held.js and lets go of it when the server stops', () => {
  const src = readFileSync(new URL('../airflow/index.js', import.meta.url), 'utf8');
  assert.match(src, /const leaveIdle = held\.addIdle\(\(\) => \{\n  const why = idleLinkHub\(loop\.status\(\), store\.peek\(\)\);/);
  assert.match(src, /async function stop\(\) \{\n  leave\(\);\n  leaveIdle\(\);/);
});

const FILES = ['lighting/lighting-ui.js', 'lighting-map/geometry.js', 'lighting-map/lighting-map.js', 'lighting/lighting-device.js', 'lighting-page/panels.js'];
const SRC = FILES.map((f) => readFileSync(new URL('../js/' + f, import.meta.url), 'utf8'));

function page(menu) {
  const { document } = makeDom();
  const window = menu ? { XenonMenuPanel: menu } : {};
  const fetch = async () => ({ ok: true, json: async () => ({ ok: true }) });
  const ctx = vm.createContext({ window, document, console, t: (k) => k, fetch });
  for (const src of SRC) vm.runInContext(src, ctx);
  return window;
}
const base = (drivers) => ({ available: true, connected: false, enabled: true, effects: {}, devices: [], providers: [], drivers });

test('the page names the hub, says why it is dark and opens the Fans menu', () => {
  const opened = [];
  const w = page({ open: (section) => opened.push(section) });
  const card = w.LightingPagePanels.devicesPanel(() => {}, base(driversOf({ idle: [{ ...HUB, why: 'airflow-off' }] })), () => {}).firstChild;
  const row = card.querySelector('.lighting-who');
  assert.equal(row.querySelector('.lighting-who-name').textContent, MODEL);
  assert.equal(row.querySelector('.lighting-device-brand').textContent, MAKER);
  assert.ok(row.querySelector('.lighting-who-state').className.includes('is-off'));
  assert.ok(card.querySelector('[data-i18n="lighting_link_airflow_off"]'), 'why, under the row');
  card.querySelector('[data-i18n="lighting_open_fans"]').click();
  assert.deepEqual(opened, ['airflow']);
  const bare = page(null).LightingPagePanels.devicesPanel(() => {}, base(driversOf({ idle: [{ ...HUB, why: 'not-allowed' }] })), () => {}).firstChild;
  assert.ok(bare.querySelector('[data-i18n="lighting_link_not_allowed"]'));
  assert.equal(bare.querySelector('[data-i18n="lighting_open_fans"]'), null, 'no menu here: the words alone');
});

test('the words exist in every language of the app and name the menu where Airflow starts', () => {
  for (const lang of ['de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'nl', 'pt', 'ru', 'zh']) {
    const src = readFileSync(new URL(`../js/i18n/${lang}.js`, import.meta.url), 'utf8');
    const value = (k) => (src.match(new RegExp(`\\n {2}${k}: '((?:[^'\\\\\\n]|\\\\.)+)'`)) || [])[1];
    for (const k of ['lighting_link_airflow_off', 'lighting_link_not_allowed', 'lighting_open_fans']) assert.ok(value(k), lang + ' ' + k);
    for (const k of ['lighting_link_airflow_off', 'lighting_link_not_allowed']) assert.match(value(k), /Airflow/, lang + ' ' + k);
    assert.ok(value('lighting_link_not_allowed').includes(value('airflow_link_hub').replace(/\\'/g, "'")), lang + ': the switch by its own name');
  }
});

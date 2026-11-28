// Settings → Vitals (js/settings/vitals.js + vitals-controls.js): the bars in the top bar have their
// row again under "Abilita Vitals", switching the bar's own Vitals segment. "Dove vive Bit" is gone:
// the Vitals' Bit stands by the clock, as the person's own Bit does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { makeDom } from './mini-dom.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const src = (p) => readFileSync(join(HERE, '..', p), 'utf8');

function mount({ island = true } = {}) {
  const { document, mkEl } = makeDom();
  const card = mkEl('div');
  const enabledRow = mkEl('label');
  const enabled = mkEl('input');
  enabled.id = 'settings-vitals-enabled';
  enabledRow.append(enabled);
  const reminders = mkEl('label');
  reminders.id = 'settings-vitals-reminders-row';
  card.append(enabledRow, reminders);
  document.body.appendChild(card);
  const saves = [];
  const box = {
    document,
    hubSettings: {
      vitals: { enabled: true, topbar: false, items: {}, pet: { enabled: true, position: 'floating', tone: 'spicy' } },
      topbarClock: { items: [{ id: 'time', hidden: false }, { id: 'vitals', hidden: island !== true }] },
    },
    VITALS_IDS: [], VITALS_PET_STAGES: [], VITALS_PET_DEFAULT_THR: {}, VITALS_DEFAULT_MIN: {},
    SERVER: 'http://127.0.0.1:3030',
    Event: class { constructor(type) { this.type = type; } },
    t: (k) => ({ settings_vitals_topbar: 'Mini indicators in the top bar' }[k] || k),
    normalizeSettings: (s) => s,
    saveHubSettings: () => saves.push(true),
    syncTopbarClockControls() {}, applyTopbarClockSettings() {}, setSettingsStatus() {},
    syncVitalsPcCaps() {}, syncVitalsAiBank() {},
    fetch: async () => { throw new Error('Settings → Vitals sends nothing of its own'); },
  };
  box.window = box;
  vm.createContext(box);
  vm.runInContext(src('js/utils/page-and-text.js'), box); // makeEl and $, as the page has them
  for (const f of ['js/settings/topbar-order.js', 'js/settings/vitals.js', 'js/settings/vitals-controls.js']) {
    vm.runInContext(src(f), box, { filename: f });
  }
  vm.runInContext('syncVitalsControls();', box);
  return { box, document, card, saves };
}

test('the bars have their row under "Abilita Vitals", once, and it switches the bar\'s Vitals segment', () => {
  const r = mount({ island: false });
  const bars = r.document.getElementById('settings-vitals-topbar');
  assert.ok(bars, 'the row is there');
  assert.equal(r.card.children[1].id, 'settings-vitals-topbar-row', 'right under the main switch');
  assert.equal(bars.checked, false, 'off, as the bar has it');
  assert.equal(r.card.children[1].querySelector('.settings-label-line').children[0].textContent, 'Mini indicators in the top bar');
  bars.checked = true;
  bars.dispatchEvent({ type: 'change' });
  const item = r.box.hubSettings.topbarClock.items.find((it) => it.id === 'vitals');
  assert.equal(item.hidden, false, 'the segment shows');
  assert.equal(r.box.hubSettings.vitals.topbar, true);
  vm.runInContext('syncVitalsControls();', r.box);
  assert.equal(r.card.children.filter((c) => c.id === 'settings-vitals-topbar-row').length, 1, 'not built twice');
  assert.equal(r.document.getElementById('settings-vitals-topbar').checked, true);
});

test('"Dove vive Bit" is gone: an old place is no setting any more, the others still save once', () => {
  const r = mount();
  vm.runInContext("updateVitalsPetSetting('position', 'both');", r.box);
  assert.equal(r.box.hubSettings.vitals.pet.position, 'floating', 'kept as it was stored');
  assert.equal(r.saves.length, 0);
  vm.runInContext("updateVitalsPetSetting('tone', 'spicy');", r.box);
  assert.equal(r.saves.length, 0, 'the same tone is no save');
  vm.runInContext("updateVitalsPetSetting('tone', 'savage');", r.box);
  assert.equal(r.box.hubSettings.vitals.pet.tone, 'savage');
  assert.equal(r.saves.length, 1);
  assert.ok(!src('index.html').includes('settings-vpet-position'), 'no select left on the page');
});

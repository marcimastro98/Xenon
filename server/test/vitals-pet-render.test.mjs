// js/vitals-pet/vitals-pet.js on the shared Bit engine (shared/src/bit*.js via
// js/ai/bit-app.js): the pet is a live Bit by the topbar clock (the dashboard's
// corner is gone) whose mood follows the worst meter, it stands still with the
// rest of the dashboard (game mode, low power), a refill or a welcome back plays
// a move, the menu opens Bit's chat, and turning the pet off lets it go.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { makeDom } from './mini-dom.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const BIT_ENGINE = JSON.parse(readFileSync(join(HERE, 'fixtures', 'bit-engine.json'), 'utf8'));
const src = (p) => readFileSync(join(HERE, '..', p), 'utf8');
const SCRIPTS = [...BIT_ENGINE, 'js/ai/bit-app.js', 'js/vitals/vitals-pet-core.js', 'js/vitals-pet/vitals-pet.js'];
const LABELS = {
  vpet_talk: 'Talk to Bit', vpet_talk_prompt: 'How are my vitals doing?', vitals_level: 'Level {n}', vitals_hydration: 'Hydration',
  vpet_lock_in: 'Locking the computer in {s} s: {vital}!', vpet_streak_days: '{n} days in a row', mybit_open: 'Open your Bit',
};

function mount({ levels = { hydration: 1 }, pet = {}, zeroAt = {}, mem = {} } = {}) {
  const dom = makeDom();
  const { document, mkEl } = dom;
  // The clock as index.html has it: the Vitals' bars, then the Bit's own slot.
  const clock = mkEl('div');
  clock.id = 'clock-vitals';
  clock.hidden = true;
  document.body.appendChild(clock);
  const slot = mkEl('span');
  slot.id = 'clock-bit';
  slot.className = 'clock-bit';
  slot.hidden = true;
  document.body.appendChild(slot);
  const sheets = [];
  const bus = new EventTarget();
  const input = mkEl('textarea');
  input.id = 'ai-text-input';
  document.body.appendChild(input);
  const intervals = new Map();
  let nextId = 0;
  const opened = [];
  const sandbox = {
    document,
    innerWidth: 1280,
    MutationObserver: dom.MutationObserver,
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval: (fn) => { intervals.set(++nextId, fn); return nextId; },
    clearInterval: (id) => { intervals.delete(id); },
    fetch: async () => ({ ok: false, json: async () => ({}) }),
    t: (k) => LABELS[k] || k,
    openAiPanel: () => opened.push(true),
    BitSheet: { open: () => { sheets.push(true); return true; } },
    // The page's own events ('xenon-bit' from BitApp).
    addEventListener: (type, fn) => bus.addEventListener(type, fn),
    dispatchEvent: (e) => bus.dispatchEvent(e),
    CustomEvent,
    normalizeSettings: (s) => s,
    saveHubSettings() {},
    saveVitalsStateNow() {},
    hubSettings: { vitals: { enabled: true, items: { hydration: { on: true, min: 45 } }, state: { mem }, pet: { enabled: true, sounds: false, ...pet } } },
    VitalsWidget: {
      snapshot: () => ({ enabled: true, ids: Object.keys(levels), levels, zeroAt, away: false }),
      bootSynced: () => true,
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  for (const f of SCRIPTS) vm.runInContext(src(f), sandbox, { filename: f });
  sandbox.VitalsPet.sync();
  const chip = () => document.querySelector('.vpet-chip');
  const chipSprite = () => document.querySelector('.cb-sprite');
  return { sandbox, document, chip, chipSprite, opened, sheets, input, clock, slot, tick: () => intervals.forEach((fn) => fn()), levels };
}

test('the pet is a live Bit by the clock, and its mood follows the worst meter', () => {
  // Quiet hours off: at night the pet sleeps whatever the meters say, and the
  // suite must not depend on the hour it runs at.
  const r = mount({ levels: { hydration: 1, energy: 1 }, pet: { nightQuiet: false } });
  const player = r.sandbox.BitApp.playerFor(r.chipSprite());
  assert.ok(player, 'BitApp mounted a player in the chip');
  assert.equal(r.chipSprite().querySelector('svg').getAttribute('class'), 'xbit');
  assert.equal(player.mood, 'happy');
  r.levels.hydration = 0;
  r.tick();
  assert.equal(player.mood, 'angry');
  r.levels.energy = 0;
  r.tick();
  assert.equal(player.mood, 'drowsy', 'every meter empty');
  r.levels.hydration = 0.2;
  r.levels.energy = 1;
  r.tick();
  assert.equal(player.mood, 'worry');
});

test('the pet stands still with the dashboard: game mode and low power hold it', () => {
  const r = mount();
  const player = r.sandbox.BitApp.playerFor(r.chipSprite());
  const holds = [];
  player.setPace = (pace) => holds.push(pace === 'still');
  for (const cls of ['game-mode', 'low-power-gpu']) {
    r.document.body.classList.add(cls);
    r.sandbox.BitApp.sweep();
    assert.equal(holds.at(-1), true, cls);
    r.document.body.classList.remove(cls);
    r.sandbox.BitApp.sweep();
    assert.equal(holds.at(-1), false, cls + ' lifted');
  }
});

test('a refill plays a thank-you and a new streak a celebration', () => {
  const r = mount();
  const chip = r.sandbox.BitApp.playerFor(r.chipSprite());
  const played = [];
  chip.play = (id) => played.push(id);
  r.sandbox.VitalsPet.onRefill('hydration', {});
  r.sandbox.VitalsPet.onRefill('hydration', { streakUp: 3 });
  assert.deepEqual(played, ['thanks', 'celebrate']);
});

test('the menu opens Bit\'s chat with a question ready, and the level reads in words', () => {
  const r = mount();
  r.chip().click();
  const menu = r.document.querySelector('.vpet-menu');
  assert.ok(menu.classList.contains('vpet-menu-anchored'), 'under the chip');
  assert.ok(menu);
  assert.equal(menu.querySelector('.vpet-menu-lv').textContent, 'Level 1');
  const talk = menu.querySelectorAll('.vpet-menu-act').find((b) => b.textContent === 'Talk to Bit');
  assert.ok(talk, 'a Talk to Bit row');
  talk.click();
  assert.equal(r.opened.length, 1);
  assert.equal(r.input.value, 'How are my vitals doing?');
  assert.equal(r.document.querySelector('.vpet-menu'), null, 'the menu closes');
});

test('turning the pet off lets its Bit go and empties the clock slot', () => {
  const r = mount();
  const spr = r.chipSprite();
  r.sandbox.hubSettings.vitals.pet.enabled = false;
  r.sandbox.VitalsPet.sync();
  assert.equal(r.sandbox.BitApp.playerFor(spr), null);
  assert.equal(r.chip(), null);
  assert.equal(r.slot.hidden, true, 'an empty slot hides again');
});

test('the lock countdown shows under the chip', () => {
  const now = Date.now();
  const r = mount({
    levels: { hydration: 0, energy: 1 },
    zeroAt: { hydration: now - 30 * 60000 },
    pet: { lock: true, nightQuiet: false, effects: false },
  });
  r.sandbox.VitalsPet.onStatus({ idleSec: 0 });
  r.tick(); // the lock warning starts
  r.tick(); // the countdown's first second
  const bubble = r.document.querySelector('.vpet-chip-bubble');
  assert.ok(bubble, 'a bubble under the chip');
  assert.match(bubble.textContent, /^Locking the computer in \d+ s: Hydration!$/);
  assert.equal(bubble.hidden, false);
});

test('the streak reads in words, never an emoji', () => {
  const r = mount({ mem: { streak: 4 } });
  r.chip().click();
  assert.equal(r.document.querySelector('.vpet-menu-streak').textContent, '4 days in a row');
});

test('the Vitals tile and the pet use no tracked capitals and no text under 11px', () => {
  for (const f of ['components/VitalsWidget/VitalsWidget.css', 'components/VitalsPet/VitalsPet.css']) {
    const css = src(f);
    assert.doesNotMatch(css, /text-transform:\s*uppercase/, f);
    assert.doesNotMatch(css, /letter-spacing:\s*0\.[1-9]\d*em/, f);
  }
  const tile = src('components/VitalsWidget/VitalsWidget.css');
  for (const m of tile.matchAll(/font-size:\s*(\d+)px/g)) assert.ok(Number(m[1]) >= 11, 'font-size ' + m[1] + 'px');
});

test('in the top bar the Bit has its own place: hiding the Vitals bars does not hide it', () => {
  const r = mount();
  const chip = r.chip();
  assert.ok(chip, 'a chip in the bar');
  assert.equal(chip.parentNode, r.slot, 'in #clock-bit, beside the clock');
  assert.equal(r.slot.hidden, false);
  assert.equal(r.clock.children.length, 0, 'nothing of the Bit among the bars');
  assert.equal(chip.id, '', 'one #clock-bit on the page: the slot');
});

test("the Vitals menu opens the person's own Bit first", () => {
  const r = mount();
  r.chip().click();
  const first = r.document.querySelector('.vpet-menu').querySelectorAll('.vpet-menu-act')[0];
  assert.equal(first.textContent, 'Open your Bit');
  first.click();
  assert.equal(r.sheets.length, 1, 'its room opens');
  assert.equal(r.document.querySelector('.vpet-menu'), null, 'the menu closes');
});

test("no corner, whatever was saved: an old place or the person's own Bit hidden keep it by the clock", () => {
  for (const position of ['floating', 'both', 'topbar']) {
    const r = mount({ pet: { position } });
    r.sandbox.BitApp.heard({ ok: true, hatched: true, prefs: { place: 'off' } });
    r.tick();
    assert.ok(r.chip(), position);
    assert.equal(r.document.getElementById('vitals-pet'), null, position + ': no corner pet');
    assert.equal(r.document.querySelector('.vpet-sprite'), null, position);
  }
});

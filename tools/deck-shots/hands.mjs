// The Deck's edit gestures done by a real pointer on the demo page, mouse and finger: enlarge a key by its
// corner, carry it, change its size in the editor, give a step a condition, take a ready-made Deck. Says what came out.
//   node tools/build-demo.mjs && XENON_PLAYWRIGHT=<playwright> node tools/deck-shots/hands.mjs

import assert from 'node:assert/strict';
import { initScript } from '../site-shots/scenes.mjs';
import { startSite } from '../site-shots/serve.mjs';
import { answerRequest, soloLayout } from '../site-shots/widgets.mjs';
import { fixtureScript } from '../tile-previews/fixtures.mjs';
import { launchBrowser } from '../toast-gallery/shoot.mjs';
import { deckData } from './decks.mjs';

const SETTLE_MS = 3000;
const STEP_MS = 500;
const PAGES_AT_ONCE = 4;

const SCREEN = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };

async function open(browser, base, name, touch, viewport = SCREEN) {
  const ctx = await browser.newContext({ viewport, isMobile: viewport === PHONE, hasTouch: touch, reducedMotion: 'reduce' });
  const data = deckData(name);
  await ctx.route('**/*', (r) => answerRequest(r, new URL(base).origin, data));
  await ctx.addInitScript({ content: initScript({ layout: soloLayout('deck', null, [24, 8]), settings: { language: 'en' } }) });
  await ctx.addInitScript({ content: fixtureScript(data) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  page.setDefaultNavigationTimeout(30000);   // a busy computer is slow to open the demo
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + 'demo/', { waitUntil: 'load' });
  await page.addStyleTag({ content: '.demo-na,.xtoast-stack,#demo-badge,#demo-convert{display:none!important}' });
  await page.waitForTimeout(SETTLE_MS);
  const tile = page.locator('[data-dashboard-widget="deck"].dashboard-widget').first();
  const cap = (id) => tile.locator(`.deck-grid > [data-key-id="${id}"]`);
  // The saved Deck: every key as [id, column, row, wide, tall].
  const saved = () => page.evaluate(() => {
    const [{ profileId, instanceId }] = window.Deck.listAllDeckProfiles();
    const p = window.Deck.getProfileTemplate(instanceId, profileId);
    return { cols: p.cols, rows: p.rows, keys: p.root.pages.flatMap((pg, n) => pg.keys.flatMap((k, i) => (k ? [{ id: k.id, title: k.title, page: n, x: i % p.cols, y: Math.floor(i / p.cols), w: k.w || 1, h: k.h || 1, tap: k.triggers?.tap }] : []))) };
  });
  const middle = async (what) => { const b = await what.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, width: b.width, height: b.height }; };
  /** back: where the finger returns before it lets go. */
  const drag = async (from, to, back) => {
    if (touch) {
      const cdp = await ctx.newCDPSession(page);
      const send = (type, at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at.x, y: at.y }] : [] });
      await send('touchStart', from);
      for (let i = 1; i <= 12; i += 1) { await send('touchMove', { x: from.x + ((to.x - from.x) * i) / 12, y: from.y + ((to.y - from.y) * i) / 12 }); await page.waitForTimeout(16); }
      if (back) await send('touchMove', back);
      await send('touchEnd');
    } else {
      await page.mouse.move(from.x, from.y); await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 12 });
      if (back) await page.mouse.move(back.x, back.y, { steps: 6 });
      await page.mouse.up();
    }
    await page.waitForTimeout(STEP_MS);
  };
  const tap = async (at) => {
    if (touch) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(STEP_MS);
  };
  const edit = async () => { await tile.locator('.deck-edit').click(); await page.waitForTimeout(STEP_MS); };
  return { ctx, page, tile, cap, saved, middle, drag, tap, edit, errors };
}

const byId = (deck, id) => deck.keys.find((k) => k.id === id);

const CHECKS = {
  'a corner drawn out makes the key larger, and no key is lost': async (d) => {
    const before = await d.saved();
    await d.edit();
    const box = await d.middle(d.cap('mic'));
    await d.drag(await d.middle(d.cap('mic').locator('.deck-key-size')), { x: box.x + box.width * 1.3, y: box.y + box.height * 1.3 });
    const after = await d.saved();
    assert.deepEqual([byId(after, 'mic').w, byId(after, 'mic').h], [2, 2]);
    assert.deepEqual(after.keys.map((k) => k.id).sort(), before.keys.map((k) => k.id).sort());
  },
  'a tap on the corner sizes the key and opens nothing; drawn out and back it changes nothing': async (d) => {
    await d.edit();
    const corner = () => d.middle(d.cap('mic').locator('.deck-key-size'));
    await d.tap(await corner());
    const once = await d.saved();
    assert.deepEqual([byId(once, 'mic').w, byId(once, 'mic').h], [2, 1]);
    assert.equal(await d.page.locator('.deck-ed-modal').count(), 0);
    const from = await corner();
    await d.drag(from, { x: from.x, y: from.y + 160 }, from);
    assert.deepEqual(await d.saved(), once);
  },
  'a key carried onto another swaps with it': async (d) => {
    const before = await d.saved();
    await d.edit();
    await d.drag(await d.middle(d.cap('mic')), await d.middle(d.cap('files')));
    const after = await d.saved();
    const place = (k) => [k.x, k.y];
    assert.deepEqual([place(byId(after, 'mic')), place(byId(after, 'files'))], [place(byId(before, 'files')), place(byId(before, 'mic'))]);
  },
  'the editor changes the size, and gives a step its condition': async (d) => {
    await d.edit();
    await d.cap('mic').click({ force: true });
    const modal = d.page.locator('.deck-ed-modal');
    await modal.locator('.deck-ed-tab').first().click();
    await modal.locator('.deck-ed-when').first().waitFor();
    // The app's own list stands over the select: the value is what a pick leaves.
    await modal.locator('.deck-ed-when select').first().evaluate((s) => {
      s.value = [...s.options].find((o) => o.textContent === window.t('deck_when_gameRunning')).value;
      s.dispatchEvent(new Event('change', { bubbles: true }));
    });
    if (process.env.DECK_HANDS_SHOT) await d.page.screenshot({ path: process.env.DECK_HANDS_SHOT });   // the step with its condition
    await modal.locator('.deck-ed-tab').nth(2).click();
    await modal.locator('[data-size="2x1"]').click();
    await modal.locator('.deck-ed-btn.primary').click();
    await d.page.waitForTimeout(STEP_MS);
    const mic = byId(await d.saved(), 'mic');
    assert.deepEqual([mic.w, mic.h, mic.tap.steps?.[0].when], [2, 1, { source: 'gameRunning' }]);
  },
};
// One key of each kind the editor has a control for, saved as they were opened.
const EVERY_KIND = [
  { id: 'a', kind: 'action', title: 'Switch', state: { source: 'micMuted' }, toggle: true, autoOff: 5, timing: { hold: 700, double: 330 }, confirm: true, dimOff: true, press: 'flash', pressColor: '#ff9500', anim: 'shift', light: { when: 'press', color: '#34c759', style: 'breathing' }, stateStyle: { label: 'On', ring: true, anim: 'pulse', color: '#2b6cff' }, triggers: { tap: { steps: [{ action: { type: 'micMute', mode: 'toggle' }, delayMs: 0 }, { action: { type: 'openUrl', url: 'https://example.com' }, delayMs: 1250 }] }, tapOff: { type: 'micMute', mode: 'mute' } } },
  { id: 'b', kind: 'action', title: 'Repeat', mode: 'repeat', repeat: { delay: 450, every: 120 }, press: 'press', triggers: { tap: { type: 'volume', mode: 'up' } } },
  { id: 'c', kind: 'action', title: 'Held', state: { source: 'micMuted' }, mode: 'momentary', press: 'stay', triggers: { press: { type: 'micMute', mode: 'mute' }, release: { type: 'micMute', mode: 'unmute' } } },
  { id: 'd', kind: 'action', title: 'In turn', state: { source: 'micMuted' }, mode: 'cycle', cycle: [{ label: 'Two', color: '#af52de' }, { label: 'Three' }], triggers: { tap: { type: 'micMute', mode: 'unmute' }, cycle1: { type: 'micMute', mode: 'mute' } } },
  { id: 'e', kind: 'action', title: 'Script', state: { source: 'scriptState', name: 'audio', value: '1' }, live: { source: 'sensor', name: 'cpuTemp' }, light: { when: 'state', color: '#ff3b30', style: 'solid' }, triggers: { tap: { type: 'openUrl', url: 'https://example.com' } } },
  { id: 'f', kind: 'folder', title: 'Folder', press: 'off', folder: { pages: [] } },
  { id: 'g', kind: 'slider', title: 'Volume', slider: { target: 'volume', orient: 'h' } },
];
CHECKS['a key opened and saved untouched is the same key'] = async (d) => {
  const changed = await d.page.evaluate((keys) => {
    const M = window.DeckModel;
    const tidy = (k) => JSON.stringify(M.normalizeDeckConfig({ activeProfile: 'p', profiles: [{ id: 'p', name: 'P', cols: 4, rows: 2, root: { pages: [{ keys: [k] }] } }] }).profiles[0].root.pages[0].keys[0], (_name, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
    return keys.map((key) => {
      let out = null;
      window.DeckEditor.open({ key: structuredClone(key), look: {}, onSave: (k) => { out = k; }, onDelete() {} });
      document.querySelector('.deck-ed-modal .deck-ed-btn.primary').click();
      const [was, is] = [tidy(key), tidy(out)].map((text) => JSON.parse(text));
      return [...new Set([...Object.keys(was), ...Object.keys(is)])].filter((f) => JSON.stringify(was[f]) !== JSON.stringify(is[f])).map((f) => `${key.title}.${f}: ${JSON.stringify(was[f])} -> ${JSON.stringify(is[f])}`);
    }).flat();
  }, EVERY_KIND);
  assert.deepEqual(changed, []);
};
CHECKS['the plain choices are kept, and a folded part opens when it is in use'] = async (d) => {
  await d.page.evaluate((key) => window.DeckEditor.open({ key, look: {}, onSave: (k) => { window.made = k; } }), { id: 'x', kind: 'action', title: 'Site', confirm: true, triggers: { tap: { type: 'openUrl', url: 'https://example.com' } } });
  const modal = d.page.locator('.deck-ed-modal');
  const choose = (value) => modal.locator(`.deck-ed-choice[data-value="${value}"]:visible`).first().click();
  assert.deepEqual(await modal.locator('.deck-ed-fold').evaluateAll((all) => all.map((f) => f.open)), [false, true, false]);   // times, more options, other programs
  await choose('switch');
  await modal.locator('.deck-ed-tab').nth(3).click();
  await choose('flash');
  await choose('color');
  await choose('state');
  await modal.locator('.deck-ed-btn.primary').click();
  const made = await d.page.evaluate(() => window.made);
  assert.deepEqual([made.toggle, made.press, made.light.when, made.light.style], [true, 'flash', 'state', 'solid']);
};
// The other profiles hold no key, so the ready-made Decks are offered there.
CHECKS['a profile named in the header is on screen at one tap, and the list opens from the one shown'] = async (d) => {
  await d.tile.locator('.deck-tab', { hasText: 'Stream' }).click();
  await d.page.waitForTimeout(STEP_MS);
  assert.equal(await d.tile.locator('.deck-crumb-text').textContent(), 'Stream');
  assert.equal(await d.cap('mic').count(), 0);
  await d.tile.locator('.deck-crumb-btn').click();
  await d.page.locator('.deck-pmenu-pick', { hasText: 'Keys' }).click();
  await d.page.waitForTimeout(STEP_MS);
  assert.equal(await d.cap('mic').count(), 1);
  assert.equal(await d.page.locator('.deck-pmenu').count(), 0);
};
const EMPTY = {
  'a ready-made Deck is on the tile at one tap': async (d) => {
    await d.tile.locator('.deck-ready-invite').click();
    await d.page.locator('.deck-ready-card').first().click();
    await d.page.waitForTimeout(1200);
    const deck = await d.saved();
    assert.ok(deck.keys.length > 8 && deck.keys.some((k) => k.w === 2 && k.h === 2), JSON.stringify(deck.keys.length));
    assert.equal(await d.tile.locator('.deck-ready-invite').count(), 0);
  },
};

// On a phone a key is as small as a finger: its middle is the key, not one of its two marks.
const ON_PHONE = {
  'a tap in the middle of a key opens it, and from there it is carried': async (d) => {
    const before = await d.saved();
    await d.edit();
    await d.cap('mic').scrollIntoViewIfNeeded();
    await d.tap(await d.middle(d.cap('mic')));
    assert.equal(await d.page.locator('.deck-ed-modal').count(), 1);
    assert.deepEqual(await d.saved(), before);
    await d.page.locator('.deck-ed-modal .deck-ed-btn', { hasText: 'Cancel' }).click();
    await d.page.waitForTimeout(STEP_MS);
    await d.drag(await d.middle(d.cap('mic')), await d.middle(d.cap('files')));
    const [mic, files] = [byId(await d.saved(), 'mic'), byId(before, 'files')];
    assert.deepEqual([mic.x, mic.y, mic.w], [files.x, files.y, 1]);
  },
};

// With a Bit of the person's own, that a narrow strip has no room for.
const STRIP = {
  'live and recording both stay on the strip of a phone': async (d) => {
    const chips = await d.tile.locator('.deck-now').evaluate((row) => [...row.children].filter((c) => c.offsetParent && c.offsetTop === row.firstChild.offsetTop).map((c) => c.dataset.now));
    assert.deepEqual(chips, ['live', 'rec']);
    assert.equal(await d.tile.locator('.deck-np.has-bit').count(), 1);
  },
};

async function main() {
  const site = await startSite(0);
  const browser = await launchBrowser();
  const base = `http://127.0.0.1:${site.port}/`;
  let failed = 0;
  const run = async (name, check, deck, touch, viewport) => {
    let d = null;
    try {
      d = await open(browser, base, deck, touch, viewport);
      await check(d);
      assert.deepEqual(d.errors, []);
      console.log('ok   ', touch ? 'finger' : 'mouse ', name);
    } catch (e) { failed += 1; console.log('FAIL ', touch ? 'finger' : 'mouse ', name, '\n   ', e.message.slice(0, 700)); } finally { await d?.ctx.close(); }
  };
  try {
    const jobs = [false, true].flatMap((touch) => [...Object.entries(CHECKS).map(([n, c]) => [n, c, 'small', touch]), ...Object.entries(EMPTY).map(([n, c]) => [n, c, 'empty', touch])]);
    jobs.push(...Object.entries(ON_PHONE).map(([n, c]) => [n, c, 'small', true, PHONE]));
    jobs.push(...Object.entries(STRIP).map(([n, c]) => [n, c, 'phone', true, PHONE]));
    const worker = async () => { for (let job = jobs.shift(); job; job = jobs.shift()) await run(...job); };
    await Promise.all(Array.from({ length: PAGES_AT_ONCE }, worker));
  } finally { await browser.close(); await site.stop(); }
  process.exit(failed ? 1 : 0);
}
await main();

// The Store's news on the real pages, for check.mjs: the card that opens with its picture and
// waits to be seen, the count it leaves on Bit's face, the main drop's stage that opens once,
// and what "widgets only" does instead. The pages file the messages themselves, through
// js/store-catalog/catalog-drop.js, from the drops the stand-in engine answers (world.drops).
// sweep() is the same news in every language, at the sizes where words run out of room.
import path from 'node:path';

const FOLD_MS = 20000;   // FOLD_MS in js/bit-message-card/bit-message-card.js
const SETTLE_MS = 350;
const LANG_MS = 10000;
const now = new Date().toISOString();
const DROPS = {
  aurora: { id: 'aurora', name: 'Aurora', description: 'A pack about the northern sky.', tier: 'limited', left: 3, total: 50, addedAt: now, main: false },
  river: { id: 'river', name: 'River', description: 'A pack about a river.', paper: { bg: '#f6f7f1', text: '#1d2320' }, tier: 'supporters', sparks: 300, addedAt: now, main: false },
  main: { id: 'harbour', name: 'Harbour', description: 'The drop of the month: a whole look for a rainy evening.', tier: 'supporters', addedAt: now, main: true },
};

export function newsFlows({ newWorld, bootPage, look, card, stage, check, judge, paint, ALERTS, OUT }) {
  // The page asks the engine and files what it names, as it does twenty seconds after it opens.
  const tell = async (page) => { await page.evaluate(() => window.CatalogDrop.checkOnStart()); await look(page); };
  const shot = (page, name, size) => page.screenshot({ path: path.join(OUT, `news-${name}-${size.name}.png`) });
  // Opening the Store is a first step of its own (start.store): only the news counts are read here.
  const counted = (world) => world.marks.filter((id) => id.startsWith('drop.')).join();
  const readIds = async (world) => (await world.inbox.view('dashboard')).messages.filter((m) => m.readAt).map((m) => m.id).sort();

  const flows = {
    async 'news of the Store opens with its picture and waits until somebody is there'(browser, base, size) {
      const world = newWorld({ drops: [DROPS.aurora, DROPS.river] });
      const { ctx, page, errors } = await bootPage(browser, base, size, world);
      await page.clock.install();
      await tell(page);
      await page.locator('.bm-card.is-news').waitFor({ timeout: 6000 });
      const text = await card(page).textContent();
      check('what it is, its name and what it costs now', ['New in the Store', 'Aurora', 'Limited edition', '3 of 50 left'].every((w) => text.includes(w)), text);
      check('the other news in the same card', text.includes('Also new: River'), text);
      check('its picture', await page.locator('.bm-card .bm-media img').evaluate((img) => img.complete && img.naturalWidth > 0));
      check('nothing full screen', !(await stage(page).count()));
      await shot(page, 'card', size);
      await page.clock.fastForward(FOLD_MS + 5000);
      check('nobody there: it stays open', (await page.locator('.bm-card.is-news').count()) === 1);
      await page.mouse.move(4, 4);
      await page.clock.fastForward(FOLD_MS + 1000);
      await page.locator('.bm-card.is-face').waitFor({ timeout: 3000 });
      check('then it steps aside with the count', (await page.locator('.bm-face-count').textContent()) === '2');
      check('unread', (await readIds(world)).length === 0);
      await shot(page, 'face', size);
      await page.locator('.bm-face').click();
      await page.locator('.bm-card.is-news .bm-go').click();
      await page.waitForTimeout(600);
      check('opened: both are read', (await readIds(world)).join() === 'drop:aurora,drop:river', (await readIds(world)).join());
      check('counted as a card and an opening, never which one', counted(world) === 'drop.card,drop.open', world.marks.join());
      check('no page errors', !errors.length, errors.join(' | '));
      await ctx.close();
    },
    async 'the main drop takes the whole screen once, and is a card ever after'(browser, base, size) {
      const world = newWorld({ drops: [DROPS.main] });
      let { ctx, page, errors } = await bootPage(browser, base, size, world);
      await tell(page);
      await stage(page).waitFor({ timeout: 6000 });
      check('its name on the stage', (await stage(page).textContent()).includes('Harbour'));
      await shot(page, 'stage', size);
      check('no page errors', !errors.length, errors.join(' | '));
      await ctx.close();
      ({ ctx, page, errors } = await bootPage(browser, base, size, world));
      await tell(page);
      await page.locator('.bm-card.is-news').waitFor({ timeout: 6000 });
      check('a reload never opens it again', !(await stage(page).count()));
      await page.locator('.bm-card .bm-go').click();
      await stage(page).waitFor({ timeout: 3000 });
      check('its button opens it', true);
      check('counted once', counted(world) === 'drop.stage', world.marks.join());
      await ctx.close();
    },
    async 'with Store news off nothing is told'(browser, base, size) {
      const world = newWorld({ drops: [DROPS.aurora], settings: { monthlyDrops: false } });
      const { ctx, page } = await bootPage(browser, base, size, world);
      await tell(page);
      await page.waitForTimeout(800);
      check('no card, no stage', !(await card(page).count()) && !(await stage(page).count()));
      check('nothing is filed', (await world.inbox.view('dashboard')).messages.length === 0);
      await ctx.close();
    },
  };

  const screenFlows = {
    async 'in widgets only the main drop is a card, and its button opens the whole picture'(browser, base, size) {
      const world = newWorld({ usageMode: 'widgets', drops: [DROPS.main] });
      const { ctx, page, errors } = await bootPage(browser, base, size, world, ALERTS);
      await paint(page);
      await tell(page);
      await page.locator('.bm-card.is-news').waitFor({ timeout: 6000 });
      check('nothing full screen by itself', !(await stage(page).count()));
      await shot(page, 'screen-card', size);
      await page.locator('.bm-card .bm-go').click();
      await stage(page).waitFor({ timeout: 3000 });
      check('counted as a card', counted(world) === 'drop.card', world.marks.join());
      check('no page errors', !errors.length, errors.join(' | '));
      await ctx.close();
    },
    async 'a drop opens the Store entry in the menu window'(browser, base, size) {
      const world = newWorld({ usageMode: 'widgets', drops: [DROPS.river] });
      const { ctx, page } = await bootPage(browser, base, size, world, ALERTS);
      await paint(page);
      await tell(page);
      await page.locator('.bm-card.is-news .bm-go').click({ timeout: 6000 });
      await page.waitForTimeout(500);
      check('the Store, that entry', world.sheets.some((s) => s.open === 'store' && s.entry === 'river'), JSON.stringify(world.sheets));
      await ctx.close();
    },
  };

  // What is swept: the card with its price and the other news, the main drop's stage, and the
  // card in the alerts window of "widgets only". A drop is told once, so each gets its own page.
  const SWEPT = [
    { view: 'news', drops: [DROPS.aurora, DROPS.river], on: '.bm-card.is-news', scope: '.bm-card', sizes: ['small-phone', 'phone', 'desktop', 'edge'] },
    { view: 'news-stage', drops: [DROPS.main], on: '.bm-stage', scope: '.bm-stage', sizes: ['small-phone', 'desktop', 'edge'] },
    { view: 'alerts-news', drops: [DROPS.aurora, DROPS.river], on: '.bm-card.is-news', scope: '.bm-card', sizes: ['desktop', 'edge'], alerts: true },
    // A drop in its Store colours, and one whose picture never comes: the Store's own drawing takes its place.
    { view: 'news-paper', drops: [DROPS.river], on: '.bm-card.is-news.is-paper', scope: '.bm-card', sizes: ['phone', 'desktop', 'edge'] },
    { view: 'news-no-picture', drops: [DROPS.river], on: '.bm-card.is-news .bm-media .bm-cover', scope: '.bm-card', sizes: ['phone', 'desktop'], noPictures: true },
    { view: 'alerts-news-no-picture', drops: [DROPS.river], on: '.bm-card.is-news .bm-media .bm-cover', scope: '.bm-card', sizes: ['desktop'], noPictures: true, alerts: true },
  ];

  async function sweepOne(browser, base, size, lang, swept) {
    // The page starts in the language: one chosen later is fetched first, and the news would be told in English.
    const world = newWorld({ drops: swept.drops, language: lang, noPictures: !!swept.noPictures, ...(swept.alerts ? { usageMode: 'widgets' } : {}) });
    const { ctx, page, errors } = await bootPage(browser, base, size, world, swept.alerts ? ALERTS : {});
    const tag = `${size.name}/${lang}/${swept.view}`;
    try {
      if (swept.alerts) await paint(page);
      // On a busy machine the words arrive after the boot wait; one that never comes still fails below.
      await page.waitForFunction((l) => document.documentElement.lang.startsWith(l), lang, { timeout: LANG_MS }).catch(() => {});
      const spoken = await page.evaluate(() => document.documentElement.lang);
      check(`${tag} in its language`, spoken.startsWith(lang), spoken);
      await tell(page);
      await page.locator(swept.on).waitFor({ timeout: 10000 });
      await page.waitForTimeout(SETTLE_MS);
      await judge(page, size, lang, swept.view, swept.scope);
      check(`${tag} no page errors`, !errors.length, errors.join(' | '));
    } catch (err) {
      check(`${tag} sweep`, false, String(err.message).slice(0, 300));
    } finally { await ctx.close(); }
  }

  async function sweep(browser, base, sizes, langs) {
    for (const swept of SWEPT) {
      for (const size of sizes.filter((sz) => swept.sizes.includes(sz.name))) {
        for (const lang of langs) await sweepOne(browser, base, size, lang, swept);
      }
    }
  }

  return { flows, screenFlows, sweep };
}

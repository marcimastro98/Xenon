// The support sheet (js/store-supporters/support-sheet.js): every "become a supporter"
// key opens it first, and its main key goes on to the hub's counter with the caller's
// label and the plan picked.
//
// The rules these tests hold:
//  - yearly is the plan picked unless the caller asked for monthly; yearly adds
//    &p=yearly, monthly is the hub's plain link, the one-time tip adds &p=once;
//  - without the shared constants the links still reach Buy Me a Coffee;
//  - the prices come from SUPPORT_PRICES alone, in the viewer's language;
//  - "Try 7 days free" is offered only when TrialPass says this install may have it;
//  - every caller reaches the sheet with its own label, and keeps a real link for a
//    page that has no sheet;
//  - once the payment page opens, the sheet stays and asks for the code (support-paid.js),
//    except on a PC that already keeps one;
//  - its strings exist in all 11 languages, placeholders kept, no dash.
//  - what is picked is what the ticket pays for: its price, its link and the line about the next page;
// The sheet on a real page (390px and desktop) is checked by tools/support-sheet-check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { textsOf } from './i18n-source.mjs';
// Through the reader: a browser file split later is still read whole.
import { readFileSync } from './browser-source.mjs';
import { engineSource } from './engine-source.mjs';
import { factLines, passPage } from './pass-rig.mjs';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(path.join(here, '..', rel), 'utf8');
const Sheet = require('../js/store-supporters/support-sheet.js');
const consts = require('../../packages/core/src/constants.js');
globalThis.Xenon = { format: require('../../packages/core/src/format.js') };   // as the page has it
const HUB = 'https://xenon-supporter-hub.xenonedge.workers.dev/go/support';
const BMC = 'https://www.buymeacoffee.com/marcimastro98';
const LANGS = ['it', 'en', 'ko', 'ja', 'zh', 'es', 'fr', 'de', 'pt', 'ru', 'nl'];

test('the yearly plan is picked unless the caller asks for monthly', () => {
  assert.equal(Sheet.planOf('monthly'), 'monthly');
  for (const plan of ['yearly', undefined, '', 'once', 'weekly', '<x>']) assert.equal(Sheet.planOf(plan), 'yearly', String(plan));
});

test('each plan goes to the hub with the caller\'s label', () => {
  assert.equal(Sheet.linkFor('store-locked', 'yearly', consts), HUB + '?s=store-locked&p=yearly');
  assert.equal(Sheet.linkFor('store-locked', undefined, consts), HUB + '?s=store-locked&p=yearly');
  assert.equal(Sheet.linkFor('settings', 'monthly', consts), HUB + '?s=settings', 'monthly is the plain link');
  assert.equal(Sheet.linkFor('app-ask', 'once', consts), HUB + '?s=app-ask&p=once');
  assert.equal(Sheet.linkFor('<b>', 'yearly', consts), HUB + '?s=other&p=yearly', 'a bad label is counted as other');
});

test('without the shared constants the links still reach Buy Me a Coffee', () => {
  assert.equal(Sheet.linkFor('settings', 'yearly', null), BMC + '/membership');
  assert.equal(Sheet.linkFor('settings', 'monthly', undefined), BMC + '/membership');
  assert.equal(Sheet.linkFor('settings', 'once', {}), BMC);
});

test('the prices come from the one constant, in the viewer\'s language', () => {
  assert.deepEqual(Sheet.priceTexts(consts.SUPPORT_PRICES, 'en'), { year: '50\u00a0USD', month: '5\u00a0USD' }, 'written like every other price of the app');
  assert.deepEqual(Sheet.priceTexts({ currency: 'EUR', monthly: 6.5, yearly: 60 }, 'it'), { year: '60\u00a0EUR', month: '6,50\u00a0EUR' }, 'nothing else holds a price');
});

// "2 months free" is said in words, so the one constant cannot change it by itself: this fails when it stops being true.
test('the months the yearly plan gives are the ones the prices make', () => {
  const { monthly, yearly } = consts.SUPPORT_PRICES;
  const free = (12 * monthly - yearly) / monthly;
  assert.ok(Number.isInteger(free) && free > 0, String(free));
  const texts = textsOf('pass_year_gift');
  assert.equal(texts.length, LANGS.length);
  for (const [code, text] of texts) assert.deepEqual(text.match(/\d+/g), [String(free)], `${code}: ${text}`);
});

test('no other file of the app writes the membership\'s price by hand', () => {
  const src = read('js/store-supporters/support-sheet.js');
  assert.doesNotMatch(src, /\b50\b|4[.,]17/);
  assert.match(src, /consts\(\)\.SUPPORT_PRICES/);
});

// TrialPass.available on a stub page: the free week only for an install that never
// had it and keeps no supporter code.
async function trialAvailable(trial, supporter) {
  const box = {
    console, Promise, URL,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    localStorage: { getItem: () => null, setItem() {} },
    fetch: async (url) => ({ json: async () => (String(url).endsWith('/trial') ? trial : supporter) }),
  };
  box.window = box;
  box.document = { addEventListener() {}, getElementById: () => null, querySelectorAll: () => [], visibilityState: 'visible' };
  box.addEventListener = () => {};
  vm.createContext(box);
  vm.runInContext(read('js/store-supporters/trial-pass-ui.js'), box);
  return box.TrialPass.available();
}

test('"Try 7 days free" is offered only when TrialPass says this install may have it', async () => {
  assert.equal(await trialAvailable({ ok: true, used: false }, { saved: false }), true);
  assert.equal(await trialAvailable({ ok: true, used: true }, { saved: false }), false, 'the trial was used');
  assert.equal(await trialAvailable({ ok: true, used: false }, { saved: true }), false, 'a supporter code is kept');
  assert.equal(await trialAvailable({ ok: false }, { saved: false }), false, 'the server could not say');
  assert.equal(await trialAvailable(null, null), false);
  const src = read('js/store-supporters/support-sheet.js');
  assert.match(src, /trial\.hidden = true;/, 'hidden until TrialPass answers');
  assert.match(src, /window\.TrialPass\.available\(\)\.then\(\(yes\) => \{ if \(yes && trial\.isConnected\) trial\.hidden = false; \}/);
});

test('every link to the membership carries its label for the sheet and keeps its own href', () => {
  const links = [
    ['js/community-gallery/offers.js', /a\.href = supportHref\(source \|\| 'store-locked'\);[^\n]*\n\s*a\.dataset\.supportSource = source \|\| 'store-locked';/],
    ['js/presets/preset-share.js', /joinLink\.href = consts[\s\S]{0,300}joinLink\.dataset\.supportSource = 'store-unlock';/],
    ['js/store-catalog/buy-sheet-parts.js', /node\.href = href;[^\n]*\n\s*node\.dataset\.supportSource = 'store-unlock';/],
    ['js/store-supporters/lyrics-pitch.js', /join\.href = s\.supportUrl;\s*join\.dataset\.supportSource = 'lyrics';/],
    ['js/media/lyrics-widget.js', /supportUrl: supportHref\('lyrics'\),/],
    ['js/media/lyrics-widget.js', /keep\.href = supportHref\('lyrics-trial'\); keep\.dataset\.supportSource = 'lyrics-trial';/],
    ['js/store-supporters/devclean-pitch.js', /join\.href = s\.supportUrl;\s*join\.dataset\.supportSource = 'devclean';/],
    ['js/store-supporters/sparks-store.js', /go\.href = ctx\.supportHref\('sparks-shop'\);[\s\S]{0,120}go\.dataset\.supportSource = 'sparks-shop';/],
    ['js/bit-companion/wardrobe-keep.js', /a\.href = c\.supportUrl\(source\);[\s\S]{0,120}a\.dataset\.supportSource = source;/],
  ];
  for (const [file, re] of links) assert.match(read(file), re, file);
  assert.match(read('index.html'), /id="xai-support" href="[^"]*\?s=ai" data-support-source="ai" target=/);
  // Settings > Support draws its own two links: support-page.test.mjs.
});

test('every button that asked to join opens the sheet first, the page without it', () => {
  const buttons = [
    ['js/store-supporters/support-card.js', /if \(window\.SupportSheet\) window\.SupportSheet\.open\('app-ask'\); else open\(supportLink\('monthly'\)\);/],
    ['js/store-supporters/support-appeal.js', /if \(window\.SupportSheet\) window\.SupportSheet\.open\('app-appeal'\); else open\(supportLink\('monthly'\)\);/],
    ['js/store-supporters/bit-trial-end.js', /if \(window\.SupportSheet\) \{ window\.SupportSheet\.open\(source\); return; \}/],
    ['js/store-supporters/trial-pass-ui.js', /window\.SupportSheet \? window\.SupportSheet\.open\(source\) : openLink\(supportUrl\(source\)\)/],
    ['js/ai/client-actions.js', /case 'open_support_sheet':\s*if \(window\.SupportSheet\) SupportSheet\.open\('bit'\);/],
  ];
  for (const [file, re] of buttons) assert.match(read(file), re, file);
  // The one-time tips stay direct: they are not the membership the sheet sells.
  assert.match(read('js/store-supporters/support-card.js'), /\[t\('support_plan_once_cta', [^)]*\), t\('support_plan_once_price', [^)]*\), \(\) => \{ open\(supportLink\('once'\)\); close\(\); \}\],/);
});

// The yearly plan is what every invitation leads with: monthly is one press away, in the sheet.
test('no invitation opens the sheet on the monthly plan', () => {
  const dir = path.join(here, '..', 'js');
  const asks = fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.js'))
    .filter((f) => /plan: 'monthly'|supportPlan: 'monthly'|supportPlan = 'monthly'/.test(fs.readFileSync(path.join(dir, f), 'utf8')));
  assert.deepEqual(asks, []);
  assert.doesNotMatch(read('index.html'), /data-support-plan="monthly"/);
  for (const [code, line] of textsOf('support_sheet_either')) {
    assert.ok(line.indexOf('{year}') >= 0 && line.indexOf('{year}') < line.indexOf('{month}'), code + ': ' + line);
  }
});

test('no file opens the membership on its own any more', () => {
  const dir = path.join(here, '..', 'js');
  const known = new Set([
    'ai/ai-xenon-settings.js', 'community-gallery/community-gallery.js', 'devclean-widget/devclean-widget.js', 'media/lyrics-widget.js', 'media/media-lyrics.js',
    'presets/preset-share.js', 'store-supporters/support-appeal.js', 'store-supporters/support-card.js', 'store-supporters/support-sheet.js',
    'store-supporters/trial-pass-ui.js', 'store-supporters/bit-trial-end.js', 'bit-companion/wardrobe-keep.js',
  ]);
  const found = [];
  const walk = (at) => {
    for (const ent of fs.readdirSync(at, { withFileTypes: true })) {
      const full = path.join(at, ent.name);
      if (ent.isDirectory()) { if (ent.name !== 'i18n') walk(full); continue; }
      if (!ent.name.endsWith('.js')) continue;
      const text = readFileSync(full, 'utf8');
      if (/go\/support|\.supportUrl\(|buymeacoffee\.com\/marcimastro98\/membership/.test(text)) found.push(path.relative(dir, full).replace(/\\/g, '/'));
    }
  };
  walk(dir);
  assert.deepEqual(found.filter((f) => !known.has(f)), [], 'a new way to the membership must open the sheet first');
});

test('the page loads the sheet after the constants and the focus keeper, and its stylesheet', () => {
  const html = read('index.html');
  const at = (s) => html.indexOf(s);
  assert.ok(at('<script src="js/store-supporters/support-sheet.js"></script>') > at('<script src="shared/src/constants.js"></script>'));
  assert.ok(at('<script src="js/store-supporters/support-sheet.js"></script>') > at('js/dialog-focus.js'));
  assert.ok(at('<link rel="stylesheet" href="components/SupportSheet/SupportSheet.css">') > 0);
  assert.match(read('js/settings/modal.js'), /if \(cat === 'support' && window\.SupportSheet\) SupportSheet\.paintSettings\(\);/);
});

test('Bit can open the sheet, on the dashboard and in the menu\'s window', () => {
  const tools = read('ai/core-tools-dashboard.js');
  assert.match(tools, /\{ name: 'open_support_sheet', description: '[^']*supporter[^']*', parameters: \{ type: 'OBJECT', properties: \{\} \} \}/);
  assert.match(engineSource(), /const CLIENT_ACTIONS = new Set\(\[[^\]]*'open_support_sheet'/);
  assert.match(read('ai/ai-surface.js'), /const SHEET_OK = new Set\(\[[^\]]*'open_support_sheet'/);
});

test('the sheet is text only and keeps the page\'s keyboard rules', () => {
  const src = read('js/store-supporters/support-sheet.js');
  for (const file of ['support-sheet', 'pass-window', 'pass-show', 'supporter-pass']) {
    assert.doesNotMatch(read(`js/store-supporters/${file}.js`), /innerHTML|insertAdjacentHTML|eval\(|new Function/, file);
  }
  assert.match(src, /window\.addEventListener\('click', [\s\S]*?\}, true\);/, 'taken before the native shell\'s link catcher');
  assert.match(src, /'noopener noreferrer'/);
});

test('after the payment page opens, the sheet asks for the code instead of closing', () => {
  const src = read('js/store-supporters/support-sheet.js');
  assert.match(src, /setTimeout\(\(\) => afterLeaving\(leaving\.href\), 0\);/);
  assert.match(src, /if \(current\.hasCode \|\| !window\.SupportPaid\) \{ close\(\); return; \}/, 'a PC that keeps a code gets no field');
  assert.ok(read('index.html').includes('<script src="js/store-supporters/support-paid.js"></script>'));
  assert.doesNotMatch(read('js/store-supporters/support-paid.js'), /innerHTML|insertAdjacentHTML/);
});

test('each code goes to its own store, and a refusal says why', () => {
  const Paid = require('../js/store-supporters/support-paid.js');
  assert.equal(Paid.savePath('XS-AAAA-BBBB-CCCC'), '/api/community/supporter/save');
  assert.equal(Paid.savePath(' xc-aaaa-bbbb-cccc '), '/api/community/sparks/save');
  assert.equal(Paid.savePath('hello'), '/api/community/supporter/save', 'the server says it is not a code');
  assert.equal(Paid.errorKey('bad_code'), 'settings_supporter_bad');
  assert.equal(Paid.errorKey('refused'), 'preset_redeem_saved_stale');
  assert.equal(Paid.errorKey('remote_denied'), 'settings_supporter_save_pc_only');
  for (const other of ['network', undefined, 'x']) assert.equal(Paid.errorKey(other), 'settings_supporter_failed');
  for (const key of ['settings_supporter_bad', 'preset_redeem_saved_stale', 'settings_supporter_save_pc_only', 'settings_supporter_failed',
    'settings_supporter_stored', 'settings_supporter_save', 'settings_sparks_code_saved', 'trial_sheet_wait_title', 'trial_sheet_code', 'trial_sheet_done']) {
    assert.equal(textsOf(key).length, LANGS.length, key);
  }
});

// ── The sheet itself, drawn with its real files and words ─────────────────

const FREE = { '/api/community/trial': { ok: true, used: false }, '/api/community/supporter': { saved: false } };
async function sheet(o = {}, source = 'store-locked', opts) {
  const page = passPage({ answers: FREE, ...o });
  page.window.SupportSheet.open(source, opts);
  await page.settle();
  return page;
}

test('the sheet says what the pass holds in three lines, and the ticket pays for the year', async () => {
  const p = await sheet({ lang: 'it' });
  assert.deepEqual(p.texts('.support-sheet-title'), ['Diventa sostenitore']);
  assert.deepEqual(p.texts('.pwin-words .spass-facts li'), factLines(p.words, 'offer'));
  const go = p.one('.pwin-key > a.support-sheet-go');
  assert.ok(go.classList.contains('spass-ticket') && go.classList.contains('is-offer'));
  assert.equal(go.href, HUB + '?s=store-locked&p=yearly');
  assert.equal(go.querySelector('small').textContent, '50\u00a0USD all’anno');
  assert.deepEqual([go.target, go.rel], ['_blank', 'noopener noreferrer']);
  assert.equal(p.document.querySelectorAll('.spass-ticket').length, 1, 'one main key');
  assert.deepEqual(p.marks, ['support.sheet'], 'opened: counted once, without a name');
});

test('what is picked is what the ticket pays for, and what it says', async () => {
  const p = await sheet();
  const go = p.one('.support-sheet-go');
  const halves = p.document.querySelectorAll('.support-sheet-plan');
  assert.deepEqual(halves.map((h) => [h.dataset.plan, h.querySelector('input').checked]), [['yearly', true], ['monthly', false]]);
  assert.equal(p.one('.support-sheet-plans').getAttribute('aria-label'), p.words.support_sheet_plans);
  const hint = p.one('.support-sheet-note');
  assert.equal(hint.classList.contains('is-away'), false, 'the page opens on monthly: the year has to be picked there');
  const pick = (id) => p.one('.support-sheet-plans')._handlers.change.forEach((fn) => fn({ target: { value: id } }));
  pick('monthly');
  assert.equal(go.href, HUB + '?s=store-locked');
  assert.equal(go.querySelector('small').textContent, '5\u00a0USD a month');
  assert.equal(hint.classList.contains('is-away'), true);
  assert.match(read('components/SupportSheet/SupportSheet.css'), /\.support-sheet-note\.is-away \{ visibility: hidden; \}/, 'out of sight and of the reader, its room kept');
  pick('yearly');
  assert.equal(go.href, HUB + '?s=store-locked&p=yearly');
  const monthly = await sheet({}, 'settings', { plan: 'monthly' });
  assert.equal(monthly.one('.support-sheet-go').href, HUB + '?s=settings', 'a caller that asks for monthly gets it');
});

test('the free week is offered beside it only to who can have it, and never to who came for the cleanup', async () => {
  const offered = async (o, source) => {
    const p = await sheet(o, source);
    return p.document.querySelectorAll('.pwin-more > .pwin-quiet').filter((b) => !b.hidden).map((b) => b.textContent);
  };
  assert.deepEqual(await offered(), ['I have a code', 'Try 7 days free']);
  assert.deepEqual(await offered({ answers: { ...FREE, '/api/community/trial': { ok: true, used: true } } }), ['I have a code']);
  assert.deepEqual(await offered({ answers: {} }), ['I have a code'], 'nobody answers: nothing is promised');
  assert.deepEqual(await offered({}, 'devclean'), ['I have a code'], 'the week does not open it');
});

test('a link that names its source opens the sheet on the pack they were looking at, and the page does not leave', async () => {
  const p = passPage({ answers: { ...FREE, '/api/community/catalog': { entries: [{ id: 'nitrato', name: 'Nitrato', kind: 'bundle', locked: true, shots: 1 }, { id: 'lakeside', name: 'Lakeside', kind: 'theme', locked: true, shots: 1 }] } } });
  const a = p.document.createElement('a');
  a.dataset.supportSource = 'store-locked'; a.dataset.supportEntry = 'nitrato';
  p.document.body.append(a);
  const e = p.clickOn(a);
  await p.settle();
  assert.deepEqual([e.defaultPrevented, e.stopped], [true, true]);
  assert.equal(p.sheet().dataset.source, 'store-locked');
  assert.equal(p.one('.pshow-list button').dataset.pack, 'nitrato');
});

test('the keyboard is held in the sheet, Esc closes it and gives it back', async () => {
  const p = await sheet();
  const [hold] = p.held;
  assert.equal(hold.sheet, p.sheet());
  assert.deepEqual(['role', 'aria-modal'].map((k) => p.sheet().getAttribute(k)), ['dialog', 'true']);
  assert.equal(p.document.getElementById(p.sheet().getAttribute('aria-labelledby')).textContent, 'Become a supporter');
  assert.equal(p.document.activeElement, p.one('.support-sheet-go'), 'on the ticket');
  hold.onEsc();
  assert.equal(p.sheet(), null);
  assert.equal(hold.gone, true);
  assert.equal(p.window.SupportSheet.isOpen(), false);
});

test('once the payment page opens, the same window asks for the code; a PC that keeps one is left alone', async () => {
  const pay = async (answers) => {
    const p = await sheet({ answers });
    p.clickOn(p.one('.support-sheet-go'));
    p.timers.filter((t) => t.ms === 0).forEach((t) => t.fn());
    await p.settle();
    return p;
  };
  const p = await pay(FREE);
  assert.deepEqual(p.marks, ['support.sheet', 'support.go']);
  assert.ok(p.one('#support-sheet-code'));
  assert.ok(p.sheet().classList.contains('is-step'));
  assert.equal(p.one('.support-sheet-once').href, HUB + '?s=store-locked&p=yearly', 'the page again, on the plan picked');
  assert.equal((await pay({ ...FREE, '/api/community/supporter': { saved: true } })).sheet(), null);
});

test('every key of the sheet is at least as tall as a finger', () => {
  const css = read('components/SupportSheet/SupportSheet.css');
  for (const rule of ['.pwin-quiet', '.support-sheet-plan', '.support-sheet-close', '.trial-sheet-check']) {
    const body = css.slice(css.indexOf(`\n${rule} {`)).split('}')[0];
    assert.ok(Number(/(?:min-)?height: (\d+)px/.exec(body)?.[1]) >= 44, rule);
  }
});

test('its strings exist in all 11 languages, placeholders kept, no dash, and few words each', () => {
  const src = ['support-sheet', 'support-paid', 'pass-window'].map((f) => read(`js/store-supporters/${f}.js`)).join('\n');
  const keys = [...new Set(src.match(/'(?:support_sheet|pass)_\w+'/g).map((k) => k.slice(1, -1)))];
  assert.ok(keys.length >= 15, 'keys found: ' + keys.length);
  for (const key of keys) {
    const texts = textsOf(key);
    assert.deepEqual(texts.map(([code]) => code).sort(), [...LANGS].sort(), key);
    const want = (texts.find(([code]) => code === 'en')[1].match(/\{\w+\}/g) || []).sort();
    for (const [code, text] of texts) {
      assert.deepEqual((text.match(/\{\w+\}/g) || []).sort(), want, `${key} ${code}`);
      assert.doesNotMatch(text, /[—–]/, `${key} ${code}`);
    }
  }
  for (const key of ['support_sheet_title', 'support_sheet_yearly', 'support_sheet_monthly', 'support_sheet_monthly_note', 'support_sheet_annual_hint', 'pass_year_gift', 'pass_pay']) {
    for (const [code, text] of textsOf(key)) assert.ok(text.length <= 60, `${key} ${code}: ${text}`);
  }
  for (const [code, text] of textsOf('support_sheet_annual_hint')) assert.match(text, /Pay annually/, code);
});

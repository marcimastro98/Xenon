// Settings → Support: a picture of what the pass opens, its three short lines, the ticket and a gift made
// once (js/store-supporters/support-sheet.js draws them), the supporter count, and what a person who already
// supports needs. These pin what the page needs to stay true and translated.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import vm from 'node:vm';
import { appStringsSource, textsOf } from './i18n-source.mjs';
import { factLines, passPage } from './pass-rig.mjs';

const HTML = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const I18N = appStringsSource();
const SETTINGS = readFileSync(new URL('../js/settings/settings.js', import.meta.url), 'utf8');

const LANGS = ['it', 'en', 'es', 'fr', 'de', 'pt', 'nl', 'ru', 'ko', 'ja', 'zh'];

const start = HTML.indexOf('settings-support-group" data-settings-cat="support"');
const PAGE = HTML.slice(start, HTML.indexOf('settings-ai-group', start));

/** Which languages define `key` (plain or quoted), tracking the namespace line by line. */
function langsDefining(key) {
  const found = new Set();
  let current = null;
  for (const line of I18N.split('\n')) {
    const ns = line.match(/^ {2}([a-z]{2}): \{/) || line.match(/^Object\.assign\(i18n\.([a-z]{2})/);
    if (ns) current = ns[1];
    const l = line.trimStart();
    if (l.startsWith(key + ':') || l.startsWith('"' + key + '":')) found.add(current);
  }
  return found;
}

test('the support page exists once and is found', () => {
  assert.ok(start > 0);
  assert.equal(HTML.split('settings-support-group"').length, 2);
});

test('every string on the support page is translated in all 11 languages, with no dash', () => {
  const keys = [...PAGE.matchAll(/data-i18n="([a-z0-9_]+)"/g)].map(m => m[1]);
  assert.ok(keys.length >= 5, 'the page is translated, not hard-coded');
  const sheet = readFileSync(new URL('../js/store-supporters/support-sheet.js', import.meta.url), 'utf8');
  const drawn = [...sheet.slice(sheet.indexOf('async function paintSettings()')).matchAll(/'((?:support|trial)_[a-z_]+)'/g)].map(m => m[1]);
  assert.ok(drawn.length >= 4, 'and so is what is drawn into it');
  for (const key of new Set([...keys, ...drawn])) {
    const missing = LANGS.filter(l => !langsDefining(key).has(l));
    assert.deepEqual(missing, [], `${key} missing from: ${missing.join(', ')}`);
    for (const [code, text] of textsOf(key)) assert.doesNotMatch(text, /[—–]/, `${key} ${code}`);
  }
});

test('the strings the old page used are gone from every language', () => {
  for (const key of ['support_title', 'support_lead', 'support_coffee_btn', 'support_perks_title', 'support_perks_lead',
    'support_discord_title', 'support_discord_lead']) {
    assert.equal(langsDefining(key).size, 0, `${key} is dead and should not linger`);
    assert.doesNotMatch(HTML, new RegExp(`data-i18n="${key}"`));
  }
});

async function drawn({ saved = false, lang = 'en' } = {}) {
  const page = passPage({ lang, answers: { '/api/community/supporter': { saved } } });
  const section = page.document.createElement('section');
  section.className = 'settings-section';
  const title = page.document.createElement('div');
  title.className = 'settings-section-title';
  const host = page.document.createElement('div');
  host.id = 'settings-support-offer';
  section.append(title, host);
  page.document.body.append(section);
  await page.window.SupportSheet.paintSettings();
  return { ...page, host, title };
}

test('the page shows a pack, what joining brings, one ticket, and the gift made once', async () => {
  const { host, words } = await drawn({ lang: 'it' });
  assert.ok(PAGE.includes('<div class="support-offer" id="settings-support-offer"></div>'));
  assert.equal(host.querySelectorAll('.pshow-pic.is-card').length, 1);
  assert.deepEqual(host.querySelectorAll('.spass-facts li').map((li) => li.textContent), factLines(words, 'offer'));
  assert.equal(host.querySelectorAll('.spass-ticket').length, 1, 'one thing to press first');
  assert.equal(host.querySelector('.spass-ticket small').textContent, '50\u00a0USD all’anno o 5\u00a0USD al mese', 'both prices, the year first');
});

// The ticket opens the sheet (data-support-source) on yearly; its own link, for a page without the sheet,
// goes through the hub's counter all the same. The one-time gift is no membership: a direct link.
test('the ticket and the gift go through the hub counter, and only the ticket opens the sheet', async () => {
  const { host } = await drawn();
  const [join, once] = host.querySelectorAll('a');
  assert.equal(join.href, 'https://xenon-supporter-hub.xenonedge.workers.dev/go/support?s=settings&p=yearly');
  assert.equal(join.dataset.supportSource, 'settings');
  assert.equal(join.dataset.supportPlan, undefined, 'yearly is what the sheet picks by itself');
  assert.equal(once.href, 'https://xenon-supporter-hub.xenonedge.workers.dev/go/support?s=settings&p=once');
  assert.equal(once.dataset.supportSource, undefined);
  for (const a of [join, once]) assert.deepEqual([a.target, a.rel], ['_blank', 'noopener noreferrer']);
  for (const m of PAGE.matchAll(/<a [^>]*target="_blank"[^>]*>/g)) assert.match(m[0], /rel="noopener noreferrer"/, m[0]);
  assert.doesNotMatch(PAGE, /go\/support/, 'no second way written by hand beside it');
});

test('a PC that keeps a code is thanked, not told again that Xenon is free', async () => {
  for (const [saved, key] of [[false, 'support_ask_title'], [true, 'trial_welcome_title']]) {
    const { title, words } = await drawn({ saved });
    assert.equal(title.textContent, words[key]);
    assert.equal(title.dataset.i18n, key, 'and stays so when the language changes');
  }
});

test('the supporter count box keeps the id and shape support-goal.js fills', () => {
  assert.match(PAGE, /<div class="support-goal" id="settings-support-goal" hidden>/);
  assert.match(PAGE, /class="support-goal-line"/);
  assert.match(PAGE, /<progress class="support-goal-bar"/);
});

test('no emoji used as an icon on the page', () => {
  assert.doesNotMatch(PAGE, /\p{Extended_Pictographic}/u);
});

// js/store-supporters/support-card.js builds its own `.support-card`; the page must not borrow
// that class (or the old two-column ones) and pick up the other's rules.
test('the page uses its own classes, not the support card component\'s', () => {
  assert.doesNotMatch(PAGE, /class="[^"]*\bsupport-(?:card|main|side|cta)\b/);
});

// "Enter your code" must land on the supporter box, in the sdk pane, with the
// cursor in the field when it is showing.
test('openSupporterCode opens the sdk pane and focuses the code field', () => {
  const at = SETTINGS.indexOf('function openSupporterCode()');
  assert.ok(at > 0);
  const src = SETTINGS.slice(at, SETTINGS.indexOf('window.openSupporterCode', at));
  const calls = [];
  const field = {
    hidden: false,
    focus: (o) => calls.push(['focus', o]),
    closest: (sel) => (sel === '.settings-section' ? { scrollIntoView: (o) => calls.push(['scroll', o]) } : null),
  };
  const ctx = { $: (id) => (id === 'settings-supporter-code' ? field : null), settingsSetCategory: (c) => calls.push(['cat', c]) };
  vm.runInNewContext(src + '; openSupporterCode();', ctx);
  assert.deepEqual(calls.map(c => c[0]), ['cat', 'scroll', 'focus']);
  assert.equal(calls[0][1], 'sdk');
  assert.equal(calls[2][1].preventScroll, true, 'the scroll is the smooth one, not the focus jump');

  // A saved code hides the field: scroll there, never focus a hidden input.
  calls.length = 0;
  field.hidden = true;
  vm.runInNewContext(src + '; openSupporterCode();', ctx);
  assert.deepEqual(calls.map(c => c[0]), ['cat', 'scroll']);
});

test('the supporter box the button points at is in the sdk pane', () => {
  const field = HTML.indexOf('id="settings-supporter-code"');
  const before = HTML.slice(0, field);
  const cat = [...before.matchAll(/data-settings-cat="([a-z-]+)"/g)].at(-1)[1];
  assert.equal(cat, 'sdk');
});

// On the Edge (wide and short) the page shares two columns. The pass with what it gives is the
// tallest block, so it takes the left column whole, and what a supporter needs stands
// on the right: neither column ends half a screen above the other.
test('on a wide, short page the pass takes the left column whole, nothing leaves a hole', () => {
  const css = readFileSync(new URL('../components/SettingsModal/SettingsPageSmallScreens.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const at = css.indexOf('@container settings-page (min-width: 1500px) and (max-height: 820px) {');
  const block = css.slice(at, css.indexOf('\n}', at));
  assert.ok(at >= 0, 'the wide, short block');
  assert.match(block, /\.settings-support-group > \.settings-section:first-child \{ grid-row: 1 \/ span 2; \}/);
  assert.match(block, /\.settings-support-group > \.support-already \{ grid-column: 2; \}/);
});

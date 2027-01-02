// The supporter ticket is one thing everywhere it invites: the same picture, the same words and the
// same prices in the app, on the home, in the catalog and on the item pages (docs/pass.css).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readTables } from '../../tools/home-bake.mjs';
import { readCatalogTable } from '../../tools/catalog-langs.mjs';
import { PASS, stageSvg } from '../../tools/brand/pass.mjs';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');
const { SUPPORT_PRICES } = require('../../packages/core/src/constants.js');
const LANGS = ['en', 'it', 'es', 'fr', 'ja', 'ko', 'zh'];
const home = readTables(read('docs/index.html'));
const catalogPage = read('docs/catalog/index.html');
const catalog = readCatalogTable(catalogPage);
const seo = read('tools/build-seo.mjs') + read('tools/seo-pass.mjs');
const inside = (tag, html) => new RegExp(`<${tag}>(.*?)</${tag}>`).exec(html)[1];

test('the stage has one set of colours: the app, the picture and the site', () => {
  const app = read('server/components/SupporterPass/SupporterPass.css');
  const site = read('docs/pass.css');
  for (const [name, colour] of Object.entries(PASS)) {
    assert.match(app, new RegExp(`--pass-${name}: ${colour};`), `the app's ${name}`);
    if (name !== 'gold') assert.ok(site.includes(colour), `the site's ${name}`);   // the site's gold is its own yellow sheet
  }
  assert.equal(read('docs/images/brand/pass-stage.svg'), stageSvg(), 'run node tools/brand/build.mjs');
});

test('the ticket says the same words in the app, on the home and in the catalog', () => {
  for (const l of LANGS) {
    const app = require(`../js/i18n/${l}.js`);
    assert.equal(home[l]['sup.pass'], app.pass_name, l);
    assert.equal(catalog[l]['plan.name'], app.pass_name, l);
    assert.equal(inside('b', home[l]['sup.trial']), app.trial_try_btn, l);
    assert.equal(catalog[l]['trial.try'], app.trial_try_btn, l);
    assert.equal(inside('small', home[l]['sup.trial']), app.trial_try_terms, l);
    assert.equal(catalog[l]['trial.terms'], app.trial_try_terms, l);
    assert.equal(catalog[l]['plan.unit'], inside('small', home[l]['tier.3.price']), l);
    const either = app.support_sheet_either.replace('{year}', '{year} USD').replace('{month}', '{month} USD');
    assert.equal(catalog[l]['plan.price'], either, l);
    for (const [onHome, inCatalog, inApp] of [['sup.drops', 'plan.packs', 'pass_get_packs'], ['sup.all', 'plan.sparks', 'pass_get_sparks'], ['sup.keep', 'plan.keep', 'pass_get_keep']]) {
      assert.equal(catalog[l][inCatalog], app[inApp], `${l} ${inCatalog}`);
      assert.equal(home[l][onHome], app[inApp].replace('{n}', '300'), `${l} ${onHome}`);
    }
    assert.match(catalog[l]['plan.or'], /\{month\} USD/, `${l} names the monthly plan too`);
  }
  for (const words of [home.en['sup.pass'], inside('b', home.en['sup.trial']), inside('small', home.en['sup.trial']),
    catalog.en['plan.or'].replace('{month}', SUPPORT_PRICES.monthly), catalog.en['plan.packs'], catalog.en['plan.keep'], catalog.en['plan.sparks'].replace('{n}', '${SPARKS_MONTHLY}'), catalog.en['trial.what'], catalog.en['trial.go']]) {
    assert.ok(seo.includes(words), `the item pages say "${words}"`);
  }
});

test('the prices are the app\'s, written one way', () => {
  const { currency, monthly, yearly } = SUPPORT_PRICES;
  for (const l of LANGS) {
    assert.ok(home[l]['tier.month.price'].startsWith(`${monthly} ${currency} `), l);
    assert.ok(home[l]['tier.3.price'].startsWith(`${yearly} ${currency} `), l);
  }
  assert.ok(catalogPage.includes(`const YEAR_USD = ${yearly}, MONTH_USD = ${monthly};`));
  assert.ok(seo.includes(`<small>${yearly} ${currency} a year or ${monthly} ${currency} a month</small>`));
  assert.ok(seo.includes(`'${yearly} ${currency}', 'a year'`));
});

test('the ticket holds in a narrow card and asks nothing of the window', () => {
  const css = read('docs/pass.css');
  assert.doesNotMatch(css, /@media \((?:max|min)-width/, 'its box decides, not the window');
  assert.match(css, /container: pass \/ inline-size/);
  assert.match(css, /@container pass \(max-width: 1040px\)/);
});

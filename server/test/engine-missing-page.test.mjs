// A dashboard page gone from the install folder (a power cut while Windows wrote it) answered every
// start with {"error":"internal_error"} and nothing that said what to do, to a tester (7 Dec 2026).
// GET / now answers with a page that says to reinstall over the copy, in the saved language.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../engine/routes.js');
const MissingPage = require('../engine/missing-page.js');
const { hub } = require('../settings/current.js');

function fakeRes() {
  const res = { status: 0, headers: {}, body: '' };
  res.writeHead = (status, headers) => { res.status = status; Object.assign(res.headers, headers || {}); };
  res.end = (body) => { res.body = String(body ?? ''); };
  return res;
}

const enoent = (file) => Object.assign(new Error(`ENOENT: no such file, open '${file}'`), { code: 'ENOENT' });

function withoutFile(t, name) {
  const real = fs.promises.readFile;
  t.mock.method(fs.promises, 'readFile', function (file, ...rest) {
    if (String(file).endsWith(name)) return Promise.reject(enoent(file));
    return real.call(this, file, ...rest);
  });
}

async function getRoot(t, url = '/') {
  const res = fakeRes();
  let sent = null;
  const logged = [];
  t.mock.method(console, 'error', (line) => { logged.push(String(line)); });
  await Engine.branches['GET /']({ url }, res, { isRemote: false, remote: null, sendPage: async (html) => { sent = html; } });
  return { res, sent, logged };
}

test('a missing dashboard page says to reinstall, in the saved language, not internal_error', async (t) => {
  const before = hub.settings;
  hub.settings = { language: 'it', layers: {} };
  t.after(() => { hub.settings = before; });
  withoutFile(t, 'index.html');
  const { res, sent, logged } = await getRoot(t);
  assert.equal(sent, null, 'no dashboard was sent');
  assert.equal(res.status, 500);
  assert.match(res.headers['Content-Type'], /^text\/html/);
  assert.equal(res.headers['Cache-Control'], 'no-store', 'the next start reads the repaired folder');
  assert.doesNotMatch(res.body, /internal_error/);
  assert.match(res.body, /A Xenon mancano alcuni file/);
  assert.match(res.body, /Installa di nuovo Xenon/);
  assert.match(res.body, /^<!DOCTYPE html>\n<html lang="it">/, 'the language the words are in, for screen readers and line breaking');
  assert.ok(res.body.includes(`href="${MissingPage.RELEASES}"`), 'one way to the setup');
  assert.deepEqual(logged, ['[engine] index.html is missing from the install folder: reinstalling Xenon puts it back'],
    'the log names the file, never its folder');
});

test('a layer window that lost its light page is told the same', async (t) => {
  const before = hub.settings;
  hub.settings = { language: 'en', layers: {} };
  t.after(() => { hub.settings = before; });
  withoutFile(t, 'layer-lite.html');
  const { res, sent } = await getRoot(t, '/?layer=desktop:main');   // no tiles there: the light page
  assert.equal(sent, null);
  assert.equal(res.status, 500);
  assert.match(res.body, new RegExp(MissingPage.ENGLISH.title));
});

test('any other failure of the page still reaches the request boundary', async (t) => {
  const before = hub.settings;
  hub.settings = { language: 'en', layers: {} };
  t.after(() => { hub.settings = before; });
  t.mock.method(fs.promises, 'readFile', () => Promise.reject(Object.assign(new Error('EACCES'), { code: 'EACCES' })));
  await assert.rejects(() => getRoot(t), /EACCES/, 'only a file that is not there gets the repair page');
});

test('with its words unreadable too the page reads in English', async (t) => {
  withoutFile(t, '.js');   // every language file gone with the page
  const words = await MissingPage.words('de');
  assert.deepEqual(words, { ...MissingPage.ENGLISH });
  assert.equal(words.lang, 'en', 'English words say they are English');
});

test('the repair page escapes its words and stands alone', () => {
  const html = MissingPage.render({ lang: 'ja"', title: '<b>', body: 'a & "b"', link: "it's" });
  assert.match(html, /<html lang="ja&#34;">/);
  assert.match(html, /<title>&#60;b&#62;<\/title>/);
  assert.match(html, /a &#38; &#34;b&#34;/);
  assert.match(html, /it&#39;s/);
  assert.doesNotMatch(html, /<script|<link|src=/, 'nothing else from the folder, which may be gone too');
});

test('every language has the repair words', () => {
  for (const code of ['en', 'it', 'de', 'es', 'fr', 'pt', 'nl', 'ru', 'ja', 'ko', 'zh']) {
    const table = require(`../js/i18n/${code}.js`);
    for (const key of Object.values(MissingPage.KEYS)) assert.ok(typeof table[key] === 'string' && table[key].length > 3, `${code}: ${key}`);
  }
});

test('the page says the language its words are in', async () => {
  assert.equal((await MissingPage.words('ja')).lang, 'ja');
  assert.equal((await MissingPage.words('zh')).lang, 'zh');
  assert.equal((await MissingPage.words('xx')).lang, 'en', 'a language the app does not have reads in English');
});

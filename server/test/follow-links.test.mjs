// The "Follow Xenon" row in Settings → About (js/store-supporters/discord-invite.js):
// the same accounts as the site footer, https only, and its label in every language.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SOCIAL } from '../../tools/site-chrome.mjs';

const SRC = readFileSync(new URL('../js/store-supporters/discord-invite.js', import.meta.url), 'utf8');
const LANGS = ['de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'nl', 'pt', 'ru', 'zh'];

function followList() {
  const block = SRC.slice(SRC.indexOf('const FOLLOW = ['), SRC.indexOf('];', SRC.indexOf('const FOLLOW = [')));
  return [...block.matchAll(/\['([^']+)', '([^']+)', '([^']+)'\]/g)].map(([, name, href, d]) => ({ name, href, d }));
}

test('follow row: the same accounts, addresses and marks as the site footer', () => {
  const follow = followList();
  const site = SOCIAL.filter((s) => s.k !== 'dc' && s.k !== 'gh' && s.d);
  assert.deepEqual(follow.map((f) => f.name), site.map((s) => s.label));
  for (const f of follow) {
    const s = site.find((x) => x.label === f.name);
    assert.equal(f.href, s.href, f.name);
    assert.equal(f.d, s.d, f.name);
    assert.equal(new URL(f.href).protocol, 'https:', f.name);
  }
});

test('follow row: built without innerHTML, each link named for screen readers and opened safely', () => {
  const body = SRC.slice(SRC.indexOf('function followLink'), SRC.indexOf('function openInvite'));
  assert.doesNotMatch(body, /innerHTML/);
  assert.match(body, /setAttribute\('aria-label', name\)/);
  assert.match(body, /rel = 'noopener noreferrer'/);
  assert.match(SRC, /function init\(\) \{\s*wireLinks\(\);\s*addFollowRow\(\);/);
});

test('follow row: its label is translated in all 11 languages', () => {
  for (const code of LANGS) {
    const file = readFileSync(new URL(`../js/i18n/${code}.js`, import.meta.url), 'utf8');
    assert.match(file, /settings_follow: '[^']+',/, code);
  }
});

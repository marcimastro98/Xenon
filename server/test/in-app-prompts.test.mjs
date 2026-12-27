// The questions that were the browser's own confirm()/prompt() boxes are now Xenon's
// modal (settingsPrompt, js/settings/modal.js). t() has no fallback text: a key that
// no language file has shows its own name, so a button read "dlg_delete". Every key
// a modal's title or button names is in all 11 languages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import { APP_LANGS, languagesWith } from './i18n-source.mjs';

const FILES = [
  'js/dashboard-layout/dock-and-presets.js',
  'js/dashboard-pages/pager.js',
  'js/deck/deck.js',
  'js/settings/ai-voice.js',
  'js/settings/ambient-scenes.js',
  'js/settings/backup-reset.js',
  'js/settings/second-screen.js',
];

// The settingsPrompt({ ... }) calls of a file, each as its argument's text.
function promptCalls(src) {
  const calls = [];
  for (let at = src.indexOf('settingsPrompt({'); at !== -1; at = src.indexOf('settingsPrompt({', at + 1)) {
    let depth = 0;
    let end = at + 'settingsPrompt('.length;
    for (; end < src.length; end++) {
      if (src[end] === '{') depth++;
      if (src[end] === '}' && --depth === 0) break;
    }
    calls.push(src.slice(at, end + 1));
  }
  return calls;
}

test('every in-app question names words that every language has', () => {
  let keys = 0;
  for (const file of FILES) {
    const src = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    const calls = promptCalls(src);
    assert.ok(calls.length > 0, `${file} asks through settingsPrompt`);
    for (const call of calls) {
      for (const [, key] of call.matchAll(/\bt[rt]?\('([a-z0-9_]+)'/g)) {
        keys += 1;
        assert.deepEqual(languagesWith(key), APP_LANGS, `${file}: '${key}' is missing in some language`);
      }
    }
  }
  assert.ok(keys >= 15, 'the keys were read');
});

// A name asked in the window comes after the click: a list redrawn right after the call
// would still miss the preset just saved, one save behind.
test('a list of presets is redrawn after the name is given, not before', () => {
  const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  assert.match(read('js/deck-editor/deck-editor.js'), /await window\.Deck\.saveKeyPreset\(collectKey\(true\), baseTitle\);\n\s+\}\n\s+fillKeyPresets\(\);/);
  assert.match(read('js/deck/deck.js'), /await saveProfileAsPreset\(instanceId, p\.id, prof\.name\);\n\s+state\.profileMenu = true;[^\n]*\n\s+render\(tile, instanceId\);/);
});

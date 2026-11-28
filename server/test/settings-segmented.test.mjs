import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';

const css = readFileSync(new URL('../components/SettingsModal/SettingsModal.css', import.meta.url), 'utf8');

test('a three-choice control stays on one line, the third never alone below', () => {
  const rule = css.match(/\.settings-segmented:not\(\.lighting-seg\):has\(> \.settings-segment-btn:nth-child\(3\):last-child\)\s*\{([^}]*)\}/);
  assert.ok(rule, 'the three-choice rule is there');
  assert.match(rule[1], /grid-template-columns:\s*repeat\(3,/);
});

test('a long label grows the button instead of being clipped', () => {
  const button = css.match(/\.settings-segment-btn\s*\{([^}]*)\}/);
  assert.ok(button, 'the button rule is there');
  assert.match(button[1], /min-height:\s*30px/);
  assert.doesNotMatch(button[1], /(^|[\s;])height:\s*30px/);
  assert.match(button[1], /overflow-wrap:\s*anywhere/);
});

test('on a touch screen a choice is as tall as a finger needs', () => {
  const controls = readFileSync(new URL('../components/SettingsModal/SettingsPageControls.css', import.meta.url), 'utf8');
  assert.match(controls, /@media \(any-pointer: coarse\) \{ #settings-overlay \.settings-segment-btn \{ min-height: 44px; \} \}/);
});

test('on a phone the page is named once: by the folded rail, the heading kept for screen readers', () => {
  const small = readFileSync(new URL('../components/SettingsModal/SettingsPageSmallScreens.css', import.meta.url), 'utf8');
  const phone = small.slice(small.indexOf('@media (max-width: 720px)'));
  const rule = phone.match(/#settings-overlay \.settings-page-title \{([^}]*)\}/);
  assert.ok(rule, 'the phone rule is there');
  assert.match(rule[1], /clip-path: inset\(50%\)/);
  assert.doesNotMatch(rule[1], /display: none/, 'a screen reader still hears the page name');
});

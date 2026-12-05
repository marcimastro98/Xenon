// Under the interface scale an engine may get viewport and container units wrong, each its own
// way (Dec 2026): WebView2's CSS zoom enlarges every viewport unit by the zoom (the what's-new
// story ran off the window at 150% on Windows), and WebKit (the Mac and Linux apps) zooms the
// viewport and container units of a font size once more after resolving them (WebKit bug
// 253540; the story's title ran over its text on Linux). js/grid/page-zoom.js measures each
// into a factor; every viewport unit in the dashboard's stylesheets is multiplied by --xe-vp,
// a viewport unit that reaches a font by --xe-vu instead, and a container unit that reaches a
// font by --xe-cu, also when it gets there through a custom property.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// Every viewport unit (v, sv, lv, dv: w h i b min max) and container unit, in any case.
const UNIT = /(?<![\w.#-])-?(?:\d+\.?\d*|\.\d+)(?:[sld]?v(?:w|h|i|b|min|max)|cq(?:w|h|i|b|min|max))(?![\w-])/gi;
const FONT_DECL = /(?<![-\w])(?:font-size|font)\s*:\s*([^;{}]*)/g;
const DEFINITION = /(?<![\w-])(--[\w-]+)\s*:([^;{}]*)/g;
const VAR_REF = /var\((--[\w-]+)(?=[,) ])/g;
// A length shared by boxes and text: a font reads its sibling, the same length with its units
// scaled for text, defined next to it in every rule that defines the length.
const SIBLING = {
  '--u': '--uf', '--lyv-size': '--lyv-size-f', '--hud-text': '--hud-text-f', '--dc-face': '--dc-face-f',
  '--deck-cell': '--deck-cell-f', '--deck-key-min': '--deck-key-min-f', '--ed-cap': '--ed-cap-f', '--c': '--cf',
};
// Names a stylesheet reads from its script, in px: GreetingSplash's --u is not the story's.
const FROM_SCRIPT = { 'GreetingSplash.css': ['--u'] };

function stylesheets() {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (p.endsWith('.css')) out.push(p);
    }
  };
  walk(path.join(SERVER, 'components'));
  walk(path.join(SERVER, 'styles'));
  return out;
}

const VIEWPORT = /v(?:w|h|i|b|min|max)$/i;
const FONT_FACTOR = (unit) => (VIEWPORT.test(unit) ? '--xe-vu' : '--xe-cu');
const DECLARATION = /(?<![\w-])(--[\w-]+|[a-z-]+)\s*:\s*([^;{}]*)/g;
// The factor a unit is multiplied by, written calc(10vw * var(--xe-vp, 1)), or null.
function factorAt(text, m) {
  if (!text.slice(0, m.index).endsWith('calc(')) return null;
  return /^ \* var\((--xe-(?:vp|vu|cu)), 1\)\)/.exec(text.slice(m.index + m[0].length))?.[1] ?? null;
}
const forText = (text, m) => factorAt(text, m) === FONT_FACTOR(m[0]);
const unscaledUnits = (text) => [...text.matchAll(UNIT)].filter((m) => !forText(text, m));
const fromScript = (file, name) => (FROM_SCRIPT[path.basename(file)] || []).includes(name);
// A reference read through its sibling first: var(--uf, var(--u)).
const throughSibling = (text, m) => SIBLING[m[1]] && text.slice(0, m.index).endsWith(`var(${SIBLING[m[1]]}, `);
// Comments and at-rule conditions say nothing about a length.
const rulesOf = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@[\w-]+[^{;]*[{;]/g, '{');
// The names whose value carries an unscaled viewport or container unit, directly or through
// another such name not read through its sibling, across every stylesheet.
export function unitNames(sheets) {
  const defs = sheets.flatMap(({ css, file }) => [...rulesOf(css).matchAll(DEFINITION)].map((m) => ({ name: m[1], value: m[2], file })));
  const names = new Set();
  for (let grew = true; grew;) {
    grew = false;
    for (const d of defs) {
      if (names.has(d.name)) continue;
      const refs = [...d.value.matchAll(VAR_REF)].filter((m) => names.has(m[1]) && !throughSibling(d.value, m));
      if (unscaledUnits(d.value).length || refs.length) { names.add(d.name); grew = true; }
    }
  }
  return names;
}

// What a stylesheet gets wrong: unscaled units in a font, a unit-bearing name read by a font
// without its sibling, or a rule that sets such a length without setting its sibling too.
// Lengths scaled for text: the siblings, and every name set with a unit times --xe-vu or --xe-cu.
export function textNames(sheets) {
  const out = new Set(Object.values(SIBLING));
  for (const { css } of sheets) {
    for (const [, name, value] of rulesOf(css).matchAll(DEFINITION)) {
      if ([...value.matchAll(UNIT)].some((m) => /^--xe-(vu|cu)$/.test(factorAt(value, m) || ''))) out.add(name);
    }
  }
  return out;
}

export function fontUnitFindings(css, file, names = unitNames([{ css, file }]), text = textNames([{ css, file }])) {
  const found = [];
  css = rulesOf(css);
  // A box's viewport unit is a share of the window, whatever the zoom.
  for (const [, prop, value] of css.matchAll(DECLARATION)) {
    if (/^font(-size)?$/.test(prop)) continue;
    // A box never reads a length scaled for text (its own size would shrink with it on WebKit).
    for (const m of value.matchAll(VAR_REF)) {
      if (!prop.startsWith('--') && text.has(m[1])) found.push(`var(${m[1]}) in ${prop}: a length scaled for text`);
    }
    for (const m of value.matchAll(UNIT)) {
      const f = factorAt(value, m);
      const ok = VIEWPORT.test(m[0]) ? f === '--xe-vp' || (prop.startsWith('--') && f === '--xe-vu') : f === null || (prop.startsWith('--') && f === '--xe-cu');
      if (!ok) found.push(`${m[0]} in ${prop}: write calc(${m[0]} * var(--xe-vp, 1))`);
    }
  }
  for (const [, value] of css.matchAll(FONT_DECL)) {
    for (const m of unscaledUnits(value)) found.push(`${m[0]} in "${value.trim()}"`);
    for (const m of value.matchAll(VAR_REF)) {
      if (!names.has(m[1]) || fromScript(file, m[1]) || throughSibling(value, m)) continue;
      found.push(SIBLING[m[1]] ? `var(${m[1]}) without ${SIBLING[m[1]]} in "${value.trim()}"` : `var(${m[1]}) in a font: give ${m[1]} a sibling`);
    }
  }
  const defined = [...css.matchAll(DEFINITION)];
  for (const base of Object.keys(SIBLING)) {
    const own = defined.filter((m) => m[1] === base);
    if (!own.some((m) => names.has(base) && (unscaledUnits(m[2]).length || [...m[2].matchAll(VAR_REF)].some((r) => names.has(r[1]))))) continue;
    for (const m of own) {
      if (!css.slice(m.index + m[0].length).replace(/^;\s*/, '').startsWith(`${SIBLING[base]}:`)) found.push(`${base} set without ${SIBLING[base]} next to it`);
    }
  }
  return found;
}

test('every viewport unit is a share of the window, and a unit that reaches a font is scaled for text', () => {
  const sheets = stylesheets().map((file) => ({ file, css: readFileSync(file, 'utf8') }));
  const names = unitNames(sheets);
  const text = textNames(sheets);
  const findings = sheets.flatMap(({ css, file }) => fontUnitFindings(css, file, names, text).map((f) => `${path.relative(SERVER, file)}: ${f}`));
  assert.deepEqual(findings, [], 'write a font size in viewport or container units as calc(10vw * var(--xe-vu, 1))');
});

test('the check catches what it is for', () => {
  const count = (css, file = 'X.css') => fontUnitFindings(css, file).length;
  const vp = (u) => `calc(${u} * var(--xe-vp, 1))`;
  const vu = (u) => `calc(${u} * var(--xe-vu, 1))`;
  assert.equal(count('.a { font-size: 10vw; }'), 1);
  assert.equal(count('.a { font: 700 clamp(14px, 2cqi, 18px)/1 sans-serif; }'), 1);
  assert.equal(count('.a { font: 700 clamp(14px, calc(2cqi * var(--xe-vu, 1)), 18px)/1 sans-serif; }'), 1, 'a container unit has its own factor');
  assert.equal(count('.a { font: 700 clamp(14px, calc(2cqi * var(--xe-cu, 1)), 18px)/1 sans-serif; }'), 0);
  assert.equal(count(`.a { font-size: ${vu('10vw')}; width: ${vp('10vw')}; height: 50cqh; }`), 0);
  assert.equal(count('.a { width: 10vw; } .b { max-height: calc(100vh - 40px); }'), 2, 'a box: a share of the window at any zoom');
  assert.equal(count(`.a { width: ${vu('10vw')}; }`), 1, "a box never takes the text's factor");
  assert.equal(count('/* 100vw */ @media (max-width: 600px) { .a { color: red; } }'), 0);
  assert.equal(count(`.a { --u: ${vp('1vmin')}; } .b { font-size: calc(9 * var(--u)); }`), 2, 'no sibling set, none read');
  assert.equal(count(`.a { --u: ${vp('1vmin')}; --uf: ${vu('1vmin')}; } .b { font-size: calc(9 * var(--uf, var(--u))); }`), 0);
  assert.equal(count('.b { font-size: calc(9 * var(--u)); }', 'GreetingSplash.css'), 0, 'px from its script');
  // A length that reaches a font through another name, and an override that forgets the sibling.
  assert.equal(count(`.a { --cap: ${vp('24vh')}; --k: var(--cap); } .b { font-size: calc(var(--k) * .1); }`), 1);
  assert.equal(count(`.a { --ed-cap: ${vp('24vh')}; --ed-cap-f: ${vu('24vh')}; } @media (x) { .a { --ed-cap: 64px; } }`), 1);
  assert.equal(count(`.a { --ed-cap: ${vp('24vh')}; --ed-cap-f: ${vu('24vh')}; } @media (x) { .a { --ed-cap: 64px; --ed-cap-f: 64px; } }`), 0);
  assert.equal(count('.a { --c: red; } .b { color: var(--c); }'), 0, 'a name with no unit is left alone');
  // What round 3 fooled it with: a box reading a length scaled for text, and other spellings.
  assert.equal(count(`.a { --x: ${vu('2vw')}; } .b { width: var(--x); }`), 1);
  assert.equal(count('.a { --x: calc(2cqi * var(--xe-cu, 1)); } .b { height: var(--x); } .c { font-size: var(--x); }'), 1);
  for (const unit of ['10VW', '10vi', '10vb', '10svmin', '10dvb', '10lvmax']) assert.equal(count(`.a { width: ${unit}; }`), 1, unit);
});

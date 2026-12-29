// A `body:has(…)` that looks for a descendant makes the browser look at the whole page again at every change of any
// element in it: with a Bit moving by the clock, 60 ms of styles a second in place of 2. Looking for children is free.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER = fileURLToPath(new URL('..', import.meta.url));
// The page's own root with no class or attribute that would keep it to one screen.
const PAGE_HAS = /(?:^|[\s,}])(?:html|body|:root):has\(/g;

/** What stands inside the bracket that opens just before `from`. */
function inside(css, from) {
  let depth = 1;
  let end = from;
  while (depth && end < css.length) { if (css[end] === '(') depth += 1; else if (css[end] === ')') depth -= 1; end += 1; }
  return css.slice(from, end - 1);
}

/** Whether every selector of a `:has()` steps only to children and siblings. */
function childrenOnly(args) {
  let flat = args;
  for (let was = ''; was !== flat;) { was = flat; flat = flat.replace(/\([^()]*\)|\[[^\]]*\]/g, ''); }
  return flat.split(',').every((one) => /^[>+~]/.test(one.trim()) && !/[^\s>+~]\s+[^\s>+~]/.test(one.trim()));
}

test('no style of the page looks for a descendant from its root', () => {
  const bad = [];
  let seen = 0;
  for (const folder of ['components', 'styles']) {
    for (const file of readdirSync(join(SERVER, folder), { recursive: true }).filter((f) => String(f).endsWith('.css'))) {
      const css = readFileSync(join(SERVER, folder, String(file)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const m of css.matchAll(PAGE_HAS)) {
        seen += 1;
        const args = inside(css, m.index + m[0].length);
        if (!childrenOnly(args)) bad.push(`${folder}/${file}: :has(${args})`);
      }
    }
  }
  assert.ok(seen > 0, 'the rules are found');
  assert.deepEqual(bad, []);
});

test('the check tells the two apart', () => {
  for (const ok of ['> .a', '> .a:not(.b, .c)', '> .a, > .b.is-open', '> .a > .b']) assert.equal(childrenOnly(ok), true, ok);
  for (const no of ['.a', '> .a .b', '> .a:not(.b) .c', '> .a, .b']) assert.equal(childrenOnly(no), false, no);
});

// The parser the restructure tools share (tools/restructure/parser.mjs): one
// compiler for many parses. A parse must cost the same whether it is the first
// or the five hundredth, and a tree handed back must stay readable after the
// parses that follow it.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';

import { openParser, parserAvailable } from '../../tools/restructure/parser.mjs';

const parser = parserAvailable() ? await openParser() : null;
after(() => parser?.close());
const SKIP = 'TypeScript is not installed here (npm run quality:install)';

const scriptOf = (index) => `'use strict';\n\nconst value${index} = ${index};\n\nfunction read${index}() {\n  return value${index};\n}\n`;

function namesIn(tree, K) {
  const names = [];
  const walk = (node) => {
    if (node.kind === K.Identifier) names.push(node.text);
    node.forEachChild(walk);
  };
  walk(tree);
  return names;
}

const median = (numbers) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)];

test('a parse costs the same, however many came before', (t) => {
  if (!parser) return t.skip(SKIP);
  const times = [];
  for (let index = 0; index < 500; index += 1) {
    const start = performance.now();
    parser.parse(scriptOf(index), 'script.js');
    times.push(performance.now() - start);
  }
  // Files the compiler kept open made each parse dearer than the one before. The first ones warm up: left out.
  const [early, late] = [median(times.slice(50, 150)), median(times.slice(-100))];
  assert.ok(late < early * 5, `from ${early.toFixed(2)} ms to ${late.toFixed(2)} ms a parse`);
});

test('a tree stays whole after later parses, the same name included', (t) => {
  if (!parser) return t.skip(SKIP);
  const trees = [];
  for (let index = 0; index < 8; index += 1) trees.push(parser.parse(scriptOf(index), 'script.js'));
  for (const [index, tree] of trees.entries()) {
    assert.equal(tree.text, scriptOf(index));
    assert.deepEqual(namesIn(tree, parser.K), [`value${index}`, `read${index}`, `value${index}`]);
  }
});

test('the same text parsed twice gives two trees that read alike', (t) => {
  if (!parser) return t.skip(SKIP);
  const first = parser.parse(scriptOf(1), 'a.js');
  parser.parse(scriptOf(2), 'b.js');
  const again = parser.parse(scriptOf(1), 'a.js');
  assert.deepEqual(namesIn(again, parser.K), namesIn(first, parser.K));
  assert.equal(again.statements.length, first.statements.length);
});

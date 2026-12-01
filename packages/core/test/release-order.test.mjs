import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const order = require('../src/release-order.js');

test('releases and betas follow semver precedence', () => {
  const ladder = ['5.3.0', '5.3.1', '5.3.2-alpha', '5.3.2-beta', '5.3.2-beta.1', '5.3.2-beta.2', '5.3.2-beta.10', '5.3.2-rc.1', '5.3.2', '5.3.10', '5.4.0', '6.0.0-beta.1'];
  for (let i = 0; i < ladder.length - 1; i++) {
    assert.equal(order.compare(ladder[i], ladder[i + 1]), -1, `${ladder[i]} < ${ladder[i + 1]}`);
    assert.equal(order.compare(ladder[i + 1], ladder[i]), 1, `${ladder[i + 1]} > ${ladder[i]}`);
    assert.ok(order.newer(ladder[i + 1], ladder[i]));
    assert.ok(!order.newer(ladder[i], ladder[i + 1]));
  }
});

test('a tester on a beta is offered the stable build of the same version', () => {
  assert.ok(order.newer('5.3.2', '5.3.2-beta.2'));
  assert.ok(order.newer('v5.3.2', 'v5.3.2-beta.2'));
  assert.ok(!order.newer('5.3.1', '5.3.2-beta.1'), 'never back to the last stable');
});

test('numeric identifiers rank below words, build metadata is ignored', () => {
  assert.equal(order.compare('1.0.0-1', '1.0.0-alpha'), -1);
  assert.equal(order.compare('1.0.0-alpha', '1.0.0-alpha.1'), -1);
  assert.equal(order.compare('1.0.0+build.5', '1.0.0'), 0);
  assert.equal(order.compare('v5.3.2-beta.1', '5.3.2-beta.1'), 0);
});

test('anything that is not a release version is never newer (fail-closed)', () => {
  for (const junk of ['', null, undefined, 'garbage', '5.3', '5.3.2.1', '5.3.2-', '5.3.2-beta..1', ' 5.3.2-be ta']) {
    assert.equal(order.parse(junk), null, String(junk));
    assert.equal(order.compare(junk, '5.3.2'), null);
    assert.ok(!order.newer(junk, '0.0.1'));
    assert.ok(!order.newer('9.9.9', junk));
  }
});

test('isPrerelease tells a beta from a release', () => {
  assert.ok(order.isPrerelease('5.3.2-beta.1'));
  assert.ok(order.isPrerelease('v5.3.2-rc1'));
  assert.ok(!order.isPrerelease('5.3.2'));
  assert.ok(!order.isPrerelease('5.3.2+7'));
  assert.ok(!order.isPrerelease('nope-1'));
});

test('the browser gets it as window.Xenon.releaseOrder', () => {
  const g = /** @type {any} */ (globalThis);
  assert.equal(typeof g.Xenon.releaseOrder.newer, 'function');
});

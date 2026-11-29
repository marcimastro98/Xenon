// The processor's name as the system tile shows it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const os = require('node:os');

function nameWith(model) {
  const real = os.cpus;
  os.cpus = () => [{ model, speed: 0, times: { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 } }];
  try {
    delete require.cache[require.resolve('../system/cpu.js')];
    return require('../system/cpu.js').getCpuName();
  } finally {
    os.cpus = real;
  }
}

test('a model is named without its trademark marks and clock', () => {
  assert.equal(nameWith('Intel(R) Core(TM) i7-9700K CPU @ 3.60GHz'), 'Intel Core i7-9700K');
  assert.equal(nameWith('AMD Ryzen 7 7800X3D 8-Core Processor'), 'AMD Ryzen 7 7800X3D 8-Core Processor');
});

test('"unknown" from Linux on ARM is no name at all', () => {
  assert.equal(nameWith('unknown'), null);
  assert.equal(nameWith('Unknown '), null);
  assert.equal(nameWith(''), null);
});

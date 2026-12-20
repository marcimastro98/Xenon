import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { engineSource } from './engine-source.mjs';

const require = createRequire(import.meta.url);
const {
  localPortRefusal, normalizeLocalPorts, answersAsXenon, XENON_PORTS, XENON_FRAME_ANCESTORS,
} = require('../widget-sdk/local-ports.js');
const { PORT } = require('../engine/port.js');

test('a program port is allowed', () => {
  assert.equal(localPortRefusal(8111), '');
  assert.equal(localPortRefusal(16329), '');
});

test('the port this engine listens on is refused, and the usual engine and HTTPS ports', () => {
  assert.ok(XENON_PORTS.includes(PORT));
  for (const port of [PORT, 3030, 3443]) assert.equal(localPortRefusal(port), 'xenon_port', String(port));
});

test('ports where one request can take over the machine are refused', () => {
  for (const port of [2375, 2376, 5037, 5985, 5986, 9222, 9229]) {
    assert.equal(localPortRefusal(port), 'dangerous_port', String(port));
  }
});

test('anything that is not a whole port from 1024 to 65535 is refused', () => {
  for (const port of [0, 80, 1023, 65536, 8111.5, -1, '8111', null, NaN]) {
    assert.equal(localPortRefusal(port), 'bad_port', String(port));
  }
  assert.equal(localPortRefusal(1024), '');
  assert.equal(localPortRefusal(65535), '');
});

test('manifest: no key means no ports, a list is kept once per port', () => {
  assert.deepEqual(normalizeLocalPorts(undefined), { ok: true, ports: [] });
  assert.deepEqual(normalizeLocalPorts([8111, 16329, 8111]), { ok: true, ports: [8111, 16329] });
});

test('manifest: one bad or refused entry rejects the whole list', () => {
  assert.deepEqual(normalizeLocalPorts([8111, 'localhost:8111']), { ok: false, reason: 'bad_local_ports' });
  assert.deepEqual(normalizeLocalPorts('8111'), { ok: false, reason: 'bad_local_ports' });
  assert.deepEqual(normalizeLocalPorts([8111, 9222]), { ok: false, reason: 'refused_local_port' });
  assert.deepEqual(normalizeLocalPorts([PORT]), { ok: false, reason: 'refused_local_port' });
});

test('manifest: at most four ports', () => {
  assert.equal(normalizeLocalPorts([8001, 8002, 8003, 8004]).ok, true);
  assert.deepEqual(normalizeLocalPorts([8001, 8002, 8003, 8004, 8005]), { ok: false, reason: 'bad_local_ports' });
});

test('a listener is known as Xenon by the page policy every Xenon answer carries', () => {
  const serverSource = engineSource();
  assert.ok(serverSource.includes(`"${XENON_FRAME_ANCESTORS}",`), 'server.js must keep sending the marker');
  assert.equal(answersAsXenon({ 'content-security-policy': XENON_FRAME_ANCESTORS + "; object-src 'none'" }), true);
  assert.equal(answersAsXenon({ 'content-security-policy': "default-src 'self'" }), false);
  assert.equal(answersAsXenon({}), false);
});

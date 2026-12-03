// js/grid/data-stream.js reloads the page once when the engine reports a newer version than the
// page was built for. The page's own version comes from the `?v=` asset-version.js puts on its
// scripts, so a copy the installed app showed while the PC did not answer (sw.js, #164) is
// reloaded as soon as the PC answers with a newer engine, not only after a later update.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../js/grid/data-stream.js', import.meta.url), 'utf8');

function page(src) {
  const streams = [];
  class FakeEventSource {
    static CLOSED = 2;
    constructor() { this.on = {}; streams.push(this); }
    addEventListener(type, fn) { this.on[type] = fn; }
    close() {}
  }
  const stored = new Map();
  const ctx = {
    EventSource: FakeEventSource, URL, need: {}, reloads: 0,
    document: { currentScript: src === null ? null : { src }, body: { classList: { contains: () => false } }, activeElement: null },
    sessionStorage: { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, String(v)) },
    fetch: () => Promise.resolve({ ok: false, json: async () => ({}) }),
    setTimeout, clearTimeout, setInterval, clearInterval, console,
  };
  ctx.window = ctx;
  ctx.location = { reload: () => { ctx.reloads++; } };
  vm.runInNewContext(SOURCE, ctx);
  const status = (version) => streams.at(-1).on.status({ data: JSON.stringify({ version }) });
  return { ctx, status, stored };
}

test('a page older than the engine reloads once, at the first status', () => {
  const p = page('http://127.0.0.1:3030/js/grid/data-stream.js?v=5.3.1-a1b2-mx3k9z');
  p.status('5.3.2');
  assert.equal(p.ctx.reloads, 1, 'the copy shown while the PC was away is replaced by the live page');
  assert.equal(p.stored.get('xenon.versionReloadedTo'), '5.3.2');
  p.status('5.3.2');
  assert.equal(p.ctx.reloads, 1, 'never twice for the same version');
});

test('a page built by this engine does not reload', () => {
  const p = page('http://127.0.0.1:3030/js/grid/data-stream.js?v=5.3.2-a1b2-mx3k9z');
  p.status('5.3.2');
  assert.equal(p.ctx.reloads, 0);
  const beta = page('https://desk.example.test:3443/js/grid/data-stream.js?v=5.3.2-beta.1-a1b2-mx3k9z');
  beta.status('5.3.2-beta.1');
  assert.equal(beta.ctx.reloads, 0, 'a beta version keeps its own dashes');
});

test('an engine older than the page never sends it backwards', () => {
  const p = page('http://127.0.0.1:3030/js/grid/data-stream.js?v=5.3.2-a1b2-mx3k9z');
  p.status('5.3.1');
  assert.equal(p.ctx.reloads, 0);
});

test('with no version on its URL the first status is the start, as before', () => {
  for (const src of [null, 'http://127.0.0.1:3030/js/grid/data-stream.js']) {
    const p = page(src);
    p.status('5.3.2');
    assert.equal(p.ctx.reloads, 0, `${src}: the first status only sets the start`);
    p.status('5.3.3');
    assert.equal(p.ctx.reloads, 1, `${src}: an update under the page still reloads it`);
  }
});

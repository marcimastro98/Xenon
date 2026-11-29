// POST /api/starter/browser (server/starter-presets/browser.js): the first question's "Open in
// browser". The choice is kept before anything opens, a browser that did not open is said and
// is no error, and a choice that was not saved is an error the page sees.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createBrowserChoice } = require('../starter-presets/browser.js');

function call(deps) {
  const out = { sent: [], errors: [], did: [] };
  const choose = createBrowserChoice({
    port: 3030,
    keep: async () => { out.did.push('keep'); },
    open: async ({ port }) => { out.did.push('open ' + port); return { opened: true }; },
    ...deps(out),
  });
  return choose(null, null, { json: (v) => out.sent.push(v), err500: (m) => out.errors.push(m) }).then(() => out);
}

test('the choice is kept, then the tab opens', async () => {
  const out = await call(() => ({}));
  assert.deepEqual(out.did, ['keep', 'open 3030']);
  assert.deepEqual(out.sent, [{ ok: true, opened: true, address: 'http://127.0.0.1:3030/' }]);
});

test('a browser that did not open is said, not thrown', async () => {
  const failed = await call(() => ({ open: async () => { throw new Error('no browser'); } }));
  assert.deepEqual(failed.sent, [{ ok: true, opened: false, address: 'http://127.0.0.1:3030/' }]);
  const cannot = await call(() => ({ open: async () => ({ opened: false, why: 'cannot_open' }) }));
  assert.equal(cannot.sent[0].opened, false);
});

test('a choice that was not saved opens nothing and answers an error', async () => {
  const out = await call((o) => ({ keep: async () => { throw new Error('disk full'); }, open: async () => { o.did.push('open'); return { opened: true }; } }));
  assert.deepEqual(out.did, []);
  assert.equal(out.sent.length, 0);
  assert.match(out.errors[0], /not saved: disk full/);
});

test('no save from a page can set or take back the choice', () => {
  const { keepStoredOnSave } = require('../settings/keep-stored-on-save.js');
  const chosen = { browserDashboard: true, autoOpenArmed: true };
  assert.equal(keepStoredOnSave(chosen, {}, false).browserDashboard, true, 'a page that does not send it keeps it');
  assert.equal(keepStoredOnSave(chosen, { browserDashboard: false }, false).browserDashboard, true);
  assert.equal(keepStoredOnSave({}, { browserDashboard: true }, false).browserDashboard, false, 'a page cannot ask for it');
  assert.equal(keepStoredOnSave(null, { browserDashboard: true }, false).browserDashboard, false);
});

// The beta track: which track an install follows, which release it is offered, and that
// the remembered answer belongs to one track only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { effectiveChannel, chosenChannel } = require('../updates/update-channel.js');
const { newestRelease } = require('../updates/newest-release.js');
const { checkLatestRelease } = require('../updates/latest-release.js');
const { releaseCache } = require('../updates/release-cache.js');
const { hub } = require('../settings/current.js');

const rel = (tag, extra = {}) => ({ tag_name: tag, name: tag, body: '', html_url: `https://github.com/o/r/releases/tag/${tag}`, ...extra });

test('the track: the choice wins, and an unset choice follows the running build', () => {
  assert.equal(effectiveChannel({ updateChannel: 'beta' }, '5.3.1'), 'beta');
  assert.equal(effectiveChannel({ updateChannel: 'stable' }, '5.3.2-beta.1'), 'stable');
  assert.equal(effectiveChannel({ updateChannel: '' }, '5.3.2-beta.1'), 'beta');
  assert.equal(effectiveChannel({}, '5.3.1'), 'stable');
  assert.equal(effectiveChannel(null, '5.3.1'), 'stable');
  assert.equal(chosenChannel({ updateChannel: 'nightly' }), '');
});

test('the beta track is offered the newest published release, a newer stable included', () => {
  const list = [rel('v5.3.1'), rel('v5.3.2-beta.2'), rel('v5.3.2-beta.10'), rel('v5.3.2-beta.11', { draft: true }), rel('nightly')];
  assert.equal(newestRelease(list).tag_name, 'v5.3.2-beta.10');
  assert.equal(newestRelease([...list, rel('v5.3.2')]).tag_name, 'v5.3.2');
  assert.equal(newestRelease([rel('junk'), null, 7]), null);
  assert.equal(newestRelease({ message: 'rate limited' }), null);
});

test('each track asks its own GitHub address, and a switch of track looks again at once', async () => {
  const realFetch = globalThis.fetch;
  const realSettings = hub.settings;
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    const body = String(url).endsWith('/releases/latest') ? rel('v5.3.1') : [rel('v5.3.1'), rel('v5.3.2-beta.1', { prerelease: true })];
    return { ok: true, json: async () => body };
  };
  try {
    releaseCache.found = { at: 0, ok: false };
    hub.settings = { updateChannel: 'stable' };
    const stable = await checkLatestRelease(false);
    assert.equal(stable.latest, '5.3.1');
    assert.equal(stable.prerelease, false);
    await checkLatestRelease(false);
    assert.equal(asked.length, 1, 'a fresh answer on the same track is reused');

    hub.settings = { updateChannel: 'beta' };
    const beta = await checkLatestRelease(false);
    assert.equal(beta.latest, '5.3.2-beta.1');
    assert.equal(beta.prerelease, true);
    assert.match(asked[1], /\/releases\?per_page=30$/);

    hub.settings = { updateChannel: 'stable' };
    assert.equal((await checkLatestRelease(false)).latest, '5.3.1');
    assert.equal(asked.length, 3, 'back on stable it asks again instead of offering the beta');
  } finally {
    globalThis.fetch = realFetch;
    hub.settings = realSettings;
    releaseCache.found = { at: 0, ok: false };
  }
});

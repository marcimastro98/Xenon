// Asks GitHub which release is the newest and remembers the answer, for a day when it got one,
// so the screens can say when an update is out.

// On the beta track the newest release counts betas too; on the stable track GitHub's own
// "latest" never returns one. The answer remembers its track: a switch looks again at once.

const {
  UPDATE_REPO, UPDATE_CHECK_TTL, UPDATE_CHECK_RETRY, UPDATE_NOTES_MAX,
} = require('./check-values.js');
const { resolveReleaseMedia } = require('./release-media.js');
const { releaseCache } = require('./release-cache.js');
const { newestRelease } = require('./newest-release.js');
const { parseSemver } = require('./semver.js');
const { effectiveChannel } = require('./update-channel.js');
const { APP_VERSION } = require('./app-version.js');
const { hub } = require('../settings/current.js');
const autoUpdateLib = require('./auto-update.js');

const API = `https://api.github.com/repos/${UPDATE_REPO}`;
const HEADERS = { 'User-Agent': 'XenonEdgeHub', Accept: 'application/vnd.github+json' };

const emptyRelease = (at, channel) => ({
  at, channel, ok: false, latest: '', tag: '', url: '', notes: '', name: '', publishedAt: '', prerelease: false, noAuto: false, mediaTypes: {},
});

async function fetchRelease(channel) {
  const url = channel === 'beta' ? `${API}/releases?per_page=30` : `${API}/releases/latest`;
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(6000) });
  if (!res.ok) return null;
  const body = await res.json();
  return channel === 'beta' ? newestRelease(body) : body;
}

function describe(rel, now, channel) {
  const tag = String((rel && rel.tag_name) || '');
  const body = String((rel && rel.body) || '');
  return {
    at: now, channel, ok: true, latest: tag.replace(/^v/i, ''), tag,
    url: String((rel && rel.html_url) || `https://github.com/${UPDATE_REPO}/releases/latest`),
    notes: body.slice(0, UPDATE_NOTES_MAX),
    name: String((rel && rel.name) || tag),
    publishedAt: String((rel && rel.published_at) || ''),
    prerelease: !!rel?.prerelease,
    // Read from the WHOLE body, before the notes are capped: the marker
    // must work wherever in the notes it was written.
    noAuto: autoUpdateLib.hasNoAutoMarker(body),
    mediaTypes: {},
  };
}

// Probe the newest release on this install's track. `force` bypasses the cache
// (the manual "check now" button); otherwise a successful probe is reused for a
// day, and a change of track looks again at once.
async function checkLatestRelease(force) {
  const now = Date.now();
  const channel = effectiveChannel(hub.settings, APP_VERSION);
  const ttl = releaseCache.found.ok ? UPDATE_CHECK_TTL : UPDATE_CHECK_RETRY;
  const found = releaseCache.found;
  const fresh = found.channel === channel && found.at && now - found.at < ttl;
  if (!force && fresh) return found;
  releaseCache.found = emptyRelease(now, channel);
  try {
    const rel = await fetchRelease(channel);
    if (rel && parseSemver(String(rel.tag_name || ''))) {
      releaseCache.found = describe(rel, now, channel);
      // Resolve embedded screenshots/videos (GitHub-hosted only). Best-effort —
      // a failed probe simply means those items render as links in the modal.
      try { releaseCache.found.mediaTypes = await resolveReleaseMedia(releaseCache.found.notes); } catch { /* keep {} */ }
    }
  } catch { /* offline / rate-limited — retry next window */ }
  return releaseCache.found;
}

module.exports = { checkLatestRelease };

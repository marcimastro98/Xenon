// Checks a saved list of Discord ids: digits only, no repeats, no longer than its limit.

// A bounded, deduped list of Discord snowflake ids. Shared by the server store
// and mirrored in js/settings/settings.js — see discordFavChannels.
// Discord's own soundboard sounds are numbered from 1, so their list takes shorter ids.
function normalizeSnowflakeList(value, max = 50, minDigits = 5) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const raw of value) {
    const id = String(raw == null ? '' : raw).trim();
    if (!/^\d{1,25}$/.test(id) || id.length < minDigits || out.includes(id)) continue;
    out.push(id);
    if (out.length >= max) break;
  }
  return out;
}


module.exports = { normalizeSnowflakeList };

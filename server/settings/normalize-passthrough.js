// Settings the dashboard owns and the engine only stores: kept when they are plain objects of a
// sane size.

// Bounded passthrough for the client-owned saved presets array. A preset can carry
// its tile pictures inside (an imported page does), so the room is sized for
// pictures (a shared page inlines up to about 3.2 MB). What does not fit is left
// out one preset at a time: the others are never lost with it. The room is shared
// with the Ambient scenes and the layout in one settings save, which must stay
// under the request body limit.
const PRESETS_MAX_COUNT = 60;
const PRESETS_MAX_CHARS = 16 * 1024 * 1024;
function sanitizeDashboardPresets(value) {
  if (!Array.isArray(value)) return [];
  const kept = [];
  let room = PRESETS_MAX_CHARS;
  let tooBig = 0;
  for (const preset of value.slice(0, PRESETS_MAX_COUNT)) {
    try {
      const json = JSON.stringify(preset);
      if (json.length > room) { tooBig += 1; continue; }
      room -= json.length;
      kept.push(JSON.parse(json));
    } catch { /* not serializable: this one only */ }
  }
  if (tooBig) console.warn(`[settings] ${tooBig} saved preset(s) over the size limit were not stored`);
  return kept;
}

// Defensive passthrough for a client-owned settings object: keep it only if it's
// a plain object that serializes within a sane size, returning a clean copy.
const SDK_WIDGETS_SETTINGS_MAX = 128 * 1024;
function sanitizeServerPassthrough(value, maxLen = 8000) {
  if (!value || typeof value !== 'object') return undefined;
  try {
    const json = JSON.stringify(value);
    if (json.length > maxLen) return undefined;
    return JSON.parse(json);
  } catch { return undefined; }
}

module.exports = { sanitizeDashboardPresets, SDK_WIDGETS_SETTINGS_MAX, sanitizeServerPassthrough };

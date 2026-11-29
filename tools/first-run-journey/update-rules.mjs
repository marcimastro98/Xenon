// The pure rules of the update journey (update.mjs): which writes the page may make on the copy,
// what is read of the person's state, and what an update must leave as it was.
// Tests: server/test/first-run-journey-tool.test.mjs.

// What may show by itself on the screen, by name. A dialog none of these names is reported by
// its class, so nothing new goes unseen.
export const WATCHED = {
  'the first question': '.ua-card[data-mode]',
  'the starter layouts': '.ua-card[data-preset]',
  "Bit's step": '.uab',
  "Bit's room": '.bitc-overlay',
  'Store news card': '.bm-card.is-news',
  'Store news full screen': '.bm-stage',
  'a card from Bit': '.bm-card:not(.is-face):not(.is-news)',
  "What's New": '.wn-stage, .rn-overlay, .rn-corner',
  'a try-it card': '.wn-look',
};

// Writes that act on the PC, not on the copy's data: refused even on a copy (a page on a copy
// has registered this PC's logon task before). Everything else goes through and is written down.
const ACTS_ON_PC = new Set(['/startup/auto-open', '/api/update/apply', '/deck/run', '/screen-menu']);

/** May this request go through to the copy at `base`? */
export function mayWrite({ method, url, body = '' }, base) {
  if (method === 'GET') return true;
  let at;
  try { at = new URL(url); } catch { return false; }
  if (at.origin !== base || ACTS_ON_PC.has(at.pathname)) return false;
  if (at.pathname !== '/actions/run') return true;
  try { return JSON.parse(body).type === 'layerPlace'; } catch { return false; }   // a widget placed by the first run, nothing else
}

/** The part of the settings an update must not move. */
export function stateOf(settings, bit) {
  const layout = settings?.dashboardLayout || {};
  const widgets = layout.widgets || {};
  return {
    usageMode: settings?.usageMode ?? null,
    language: settings?.language ?? null,
    firstRunDay: settings?.firstRunDay ?? null,
    pages: (layout.pages || []).map((p) => p.name),
    tiles: Object.keys(widgets).sort().filter((id) => widgets[id].visible)
      .map((id) => `${id}@${widgets[id].page}:${widgets[id].x},${widgets[id].y},${widgets[id].w}x${widgets[id].h}`),
    bit: bit ? { hatched: bit.hatched === true, setup: bit.prefs?.setup === true } : null,
  };
}

/**
 * What is wrong after the update; empty when it went as it should.
 * @param {{ before: any, after: any, reload: any, shown: Record<string, number>, starterRow: boolean | null, errors: string[], failed?: string }} seen
 */
export function updateProblems(seen) {
  const out = [];
  if (seen.failed) out.push('the journey stopped: ' + seen.failed);
  if (!seen.before || !seen.after) return [...out, 'nothing was read'];
  for (const asked of ['the first question', 'the starter layouts', "Bit's step"]) {
    if (seen.shown[asked]) out.push(`${asked} showed to someone who updated`);
  }
  for (const key of ['usageMode', 'language', 'pages', 'tiles']) {
    const was = JSON.stringify(seen.before[key]);
    const is = JSON.stringify(seen.after[key]);
    if (was !== is) out.push(`${key} moved: ${was} → ${is}`);
  }
  if (seen.reload && JSON.stringify(seen.reload.tiles) !== JSON.stringify(seen.after.tiles)) out.push('the tiles moved on a reload');
  if ((seen.shown['Store news full screen'] || 0) > 1) out.push('the full-screen news opened more than once');
  if ((seen.shown["Bit's room"] || 0) > 1) out.push("Bit's room opened by itself more than once");
  if (seen.starterRow === false) out.push('Settings has no Starter layouts row');
  for (const e of seen.errors) out.push('page error: ' + e);
  return out;
}

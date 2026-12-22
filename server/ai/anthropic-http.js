'use strict';
// One call to the Anthropic API with the user's own key, and its failure as an error the
// assistant can show.

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';

// From Claude 5.5 (Fable 5.1) a thinking block holds only while the tools and the text
// before it stay the same, and since 5.6 one that does not is a 400. A turn changes its
// tools on purpose, when use_tools loads a group (ai-tool-groups.js), so there the stale
// thinking is dropped instead of failing the turn. Older models do not check.
const CHECKS_THINKING = /^claude-(?:(?:fable|mythos)-5-[1-9]|(?:opus|sonnet|haiku)-5-[5-9]|[a-z]+-(?:[6-9]|\d{2}))(?:-|$)/;
const THINKING_CONTROLS_BETA = 'thinking-binding-controls-2026-08-01';
const DROP_STALE_THINKING = Object.freeze({ type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } });

// What a request that sends thinking back adds for this model: a `thinking` field, or nothing.
function staleThinking(model) {
  return CHECKS_THINKING.test(model) ? { thinking: DROP_STALE_THINKING } : {};
}

function _httpError(status, bodyText) {
  let detail = '';
  try { const j = JSON.parse(bodyText); detail = (j && j.error && j.error.message) || ''; } catch { /* not JSON */ }
  let err;
  if (status === 401) {
    err = new Error('Claude (Anthropic): the API key is invalid. Check it in Settings → Bit.');
    err.code = 'bad_key';
  } else if (status === 429) {
    err = new Error('Claude (Anthropic): too many requests or credit exhausted (rate limit). Check your Anthropic account.');
    err.code = 'rate_limited';
  } else if (status === 404) {
    err = new Error('Claude (Anthropic): the requested model is not available for your key. Pick another in Settings → Bit.' + (detail ? ' (' + detail + ')' : ''));
    err.code = 'model_missing';
  } else {
    err = new Error('Claude (Anthropic): HTTP error ' + status + (detail ? ' — ' + detail : ''));
    err.code = 'anthropic_http';
  }
  return err;
}

async function _post(apiKey, body, timeoutMs = 90000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(ANTHROPIC_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': ANTHROPIC_VERSION,
        ...(body.thinking?.block_binding ? { 'anthropic-beta': THINKING_CONTROLS_BETA } : {}),
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    if (e && e.name === 'AbortError') { const err = /** @type {NodeJS.ErrnoException} */ (new Error('Claude (Anthropic): request timed out.')); err.code = 'timeout'; throw err; }
    throw e;
  }
  clearTimeout(timer);
  const text = await res.text();
  if (!res.ok) throw _httpError(res.status, text);
  try { return JSON.parse(text); } catch { throw new Error('Claude (Anthropic): invalid response.'); }
}

module.exports = { ANTHROPIC_URL, ANTHROPIC_VERSION, _httpError, _post, staleThinking };

'use strict';
// What the steps of a key wait on, as it is now: a dashboard asks when the key is pressed, so a tap, a
// phone and the key's keyboard shortcut all go by the same answer. Read-only.

const { WHEN_SOURCES } = require('../js/deck/trigger-steps.js');

/** GET /deck/states-now?of=obsStreaming,micMuted -> { states: { obsStreaming: false, micMuted: null } } */
async function statesNow(_req, _res, { json, urlObj }, { deckShortcutRunner }) {
  const asked = String(urlObj.searchParams.get('of') || '').split(',').filter((source) => WHEN_SOURCES.includes(source));
  json({ ok: true, states: await deckShortcutRunner.stateNow(asked) });
}

module.exports = { routes: { 'GET /deck/states-now': statesNow } };

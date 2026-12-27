'use strict';
// Signing Xenon in to the Discord app on this PC: the addresses, the permissions asked for, and
// a failed sign-in said plainly.

const API = 'https://discord.com/api';
const TOKEN_URL = API + '/oauth2/token';
const REVOKE_URL = API + '/oauth2/token/revoke';
// The redirect only has to MATCH one registered on the user's Discord app — the
// RPC AUTHORIZE returns the code over IPC, there's no browser hop — so we ask the
// user to register exactly this value and reuse it for the token exchange.
const REDIRECT_URI = 'http://localhost';
// rpc.voice.read/write drive the voice settings; identify names the account for
// the status line. These are owner-usable without Discord whitelisting the app.
const SCOPES = ['rpc', 'rpc.voice.read', 'rpc.voice.write', 'identify'];
// Extra scope for NOTIFICATION_CREATE (the notification feed). Requested ONLY when
// the user has opted into notification mirroring — users who leave it off never
// authorize it — so enabling the feature later means a one-time re-link.
const NOTIF_SCOPE = 'rpc.notifications.read';
// Extra scope for reading text channels (the Chat tab). Asked for only once the user has
// switched that on, for the same reasons.
const CHAT_SCOPE = 'messages.read';
// The camera and screen share keys. Discord's public list leaves these four out, yet the desktop app
// grants them to an app's owner (checked on 2.0.101989): asked for only when a key is first pressed.
const CALL_SCOPES = Object.freeze(['rpc.video.read', 'rpc.video.write', 'rpc.screenshare.read', 'rpc.screenshare.write']);
/** What a tile may ask for by name, and the permissions behind each name. @type {Record<string, readonly string[]>} */
const ASKABLE = Object.freeze({ chat: [CHAT_SCOPE], call: CALL_SCOPES });

// Does the stored grant cover the notification feed?
//
// THREE answers, and the third is the point. A token issued before v4.11.6 has
// no recorded scope, and "we never wrote it down" is not the same as "it was not
// granted" — treating it as missing would put a re-link warning in front of every
// user whose notifications work fine. Only a scope list we actually have, that
// does not contain the notification scope, is a confirmed 'missing'.
//
// Worth knowing eagerly: the page can offer to ask for it at once instead of after a refusal. Asking
// again adds to what was granted (checked on Discord 2.0.101989); older versions gave back a login
// with only the old permissions until the app was removed under Authorizations.
function scopeState(scope, wanted) {
  const list = String(scope || '').trim();
  if (!list) return 'unknown';
  return list.split(/\s+/).includes(wanted) ? 'granted' : 'missing';
}
const notifScopeState = (scope) => scopeState(scope, NOTIF_SCOPE);
const chatScopeState = (scope) => scopeState(scope, CHAT_SCOPE);
function callScopeState(scope) {
  const states = CALL_SCOPES.map((s) => scopeState(scope, s));
  return states.find((s) => s !== 'granted') || 'granted';
}

// The permissions one sign-in asks for: the ones everybody needs, the switched-on extras, what a tile
// asked for by name, and the extras already granted, so a new sign-in never loses one.
/** @param {{ notifications: boolean, chat: boolean, ask?: unknown, granted?: string }} wants */
function scopesToAsk({ notifications, chat, ask, granted = '' }) {
  const had = new Set(String(granted).split(/\s+/));
  const names = Array.isArray(ask) ? ask.filter((k) => typeof k === 'string' && Object.hasOwn(ASKABLE, k)) : [];
  const extras = [NOTIF_SCOPE, CHAT_SCOPE, ...CALL_SCOPES].filter((s) => had.has(s)
    || (s === NOTIF_SCOPE && notifications) || (s === CHAT_SCOPE && chat) || names.some((k) => ASKABLE[k].includes(s)));
  return [...SCOPES, ...extras];
}

// Cap a Discord-provided error message before it travels to the settings note or
// the server log. Plain text only — the client renders it via textContent.
function errDetail(m) { return String(m == null ? '' : m).trim().slice(0, 200); }

// Classify a login-time close frame. Discord rejects a wrong/foreign Client ID by
// closing the pipe (code 4000 "Invalid Client ID") — surface that as its own error
// instead of the generic "Discord closed the connection", and keep the message so
// the settings note can show Discord's actual words.
function loginCloseError(data) {
  const detail = errDetail(data && data.message);
  const e = /** @type {Error & { detail?: string }} */ (new Error(/invalid client/i.test(detail) ? 'invalid_client_id' : 'discord_closed'));
  if (detail) e.detail = detail;
  return e;
}

// Classify an AUTHORIZE rejection. An explicit user "deny" stays authorize_denied;
// anything else becomes authorize_failed and carries Discord's own message —
// without this every real cause collapsed into a blind "try again".
//
// invalid_scope gets its own code because it's the one users actually hit, and
// its causes are documented and specific: of the scopes we ask for, only `rpc`
// is gated — it is "only allowed for the application owner or whitelisted
// testers" and the app "must not have the EMBEDDED flag set" (i.e. not an
// Activity). rpc.voice.read/write and rpc.notifications.read are public, so
// they are never the culprit.
//
// redirect_missing: AUTHORIZE sends no redirect_uri, so Discord falls back to the
// first redirect registered on the app; an app with none answers "Missing
// \"redirect_uri\" in request" (a real user hit it, 30 Nov 2026). That one is
// fixed on the app's OAuth2 page, not by checking the signed-in account.
function authorizeError(payload) {
  const detail = errDetail(payload && payload.message);
  const denied = !detail || /denied|declined|cancel/i.test(detail);
  const code = /invalid_scope/i.test(detail) ? 'invalid_scope'
    : /redirect_uri/i.test(detail) ? 'redirect_missing'
      : (denied ? 'authorize_denied' : 'authorize_failed');
  const e = /** @type {Error & { detail?: string }} */ (new Error(code));
  if (detail) e.detail = detail;
  return e;
}

module.exports = {
  API, TOKEN_URL, REVOKE_URL, REDIRECT_URI, SCOPES, NOTIF_SCOPE, CHAT_SCOPE, CALL_SCOPES, notifScopeState, chatScopeState, callScopeState, scopesToAsk, errDetail,
  loginCloseError, authorizeError,
};

// Asking Discord for one more permission from the tile itself: one tap here, one on Authorize in the
// Discord window. Reading chats and the camera and screen keys both start this way.
'use strict';

window.DiscordWidgetPermission = (wrapper) => {
  const { t, api, discordState, paint } = wrapper;
  const FIELD = { chat: 'chatScope', call: 'callScope' };

  // `ask`: { kind, state: 'waiting' | 'failed', error }, or null. One at a time, as in Discord.
  discordState.scopes = {};
  discordState.ask = null;

  const isRemote = () => window.RemoteSurface?.isRemote?.() === true;
  const allowed = (kind) => discordState.scopes[kind] !== 'missing' && discordState.scopes[kind] !== 'unknown';
  const askOf = (kind) => (discordState.ask?.kind === kind ? discordState.ask : null);

  /** What the last status said each permission is. */
  function learnScopes(status) {
    for (const [kind, field] of Object.entries(FIELD)) if (typeof status?.[field] === 'string') discordState.scopes[kind] = status[field];
  }

  async function request(kind) {
    if (discordState.ask?.state === 'waiting') return false;
    discordState.ask = { kind, state: 'waiting' };
    paint();
    const r = await api('/stream/discord/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ask: [kind] }) });
    learnScopes(await api('/stream/discord/status'));
    const given = r?.ok === true && allowed(kind);
    discordState.ask = given ? null : { kind, state: 'failed', error: r?.ok ? 'old_grant' : r?.error || '' };
    paint();
    return given;
  }

  /** What to say about a permission being asked for, in one sentence. */
  function askWords(kind) {
    const ask = askOf(kind);
    if (!ask) return '';
    if (ask.state === 'waiting') return t('discord_w_ask_waiting', 'Now press Authorize in the Discord window');
    if (ask.error === 'authorize_denied' || ask.error === 'authorize_timeout') return t('discord_w_ask_denied', 'Discord did not get a yes. You can try again.');
    if (ask.error === 'old_grant') return t('discord_w_ask_old', 'Discord kept the old permissions. Remove the app in Discord → User Settings → Authorizations, then try again.');
    return t('discord_w_ask_failed', 'That did not work. Settings, under Streaming, says why.');
  }

  return { allowed, askOf, askWords, isRemote, learnScopes, request };
};

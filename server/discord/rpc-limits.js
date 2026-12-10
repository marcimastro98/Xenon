'use strict';
// The limits of the Discord link: how long an idle socket is kept, how long a command and the
// Authorize click may take, which channels are voice channels, the audio switches that can be
// toggled, how many per-person volumes are remembered, and which channels are listed as text.

const IDLE_MS = 60000;          // idle-close the authed socket after a minute
const CMD_TIMEOUT_MS = 8000;
const AUTHORIZE_TIMEOUT_MS = 120000;   // the user has to click "Authorize" in Discord
const GUILD_VOICE = 2;          // channel.type for a normal voice channel
// The channels a widget lists as text, by channel.type, with the name the SDK gives
// each kind. Categories (4), threads and stage channels are left out.
const TEXT_KINDS = Object.freeze({ 0: 'text', 5: 'announcement', 15: 'forum', 16: 'media' });
const MAX_TEXT_PER_GUILD = 100;
// A server's icon rarely changes, and reading it costs one GET_GUILD per server.
const GUILD_ICON_TTL_MS = 30 * 60 * 1000;
const AUDIO_FEATURES = new Set(['noise_suppression', 'echo_cancellation', 'automatic_gain_control', 'qos']);

// How many per-user overrides we track for the socket hold below. Naturally
// bounded by a voice channel's size; capped anyway so nothing here can grow
// without limit.
const MAX_USER_OVERRIDES = 200;

module.exports = {
  IDLE_MS, CMD_TIMEOUT_MS, AUTHORIZE_TIMEOUT_MS, GUILD_VOICE, TEXT_KINDS, MAX_TEXT_PER_GUILD, GUILD_ICON_TTL_MS,
  AUDIO_FEATURES, MAX_USER_OVERRIDES,
};

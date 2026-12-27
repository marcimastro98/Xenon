// Whether the Discord tile may read text channels: other people's words on a screen in the open,
// so it is off until the person turns it on. Not a notification: the master switch has no say in it.

const { hub } = require('./current.js');

/** @param {any} value the saved setting, from anywhere */
function normalizeDiscordChat(value) {
  return { enabled: value?.enabled === true };
}

function discordChatWanted() {
  return hub.settings?.discordChat?.enabled === true;
}

module.exports = { normalizeDiscordChat, discordChatWanted };

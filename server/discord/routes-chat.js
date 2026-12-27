// Reading one Discord chat for the tile's Chat tab. A route added after server.js stopped growing,
// so it is a feature route (feature-routes.js).

const { discordLink } = require('./link.js');

// The last messages of one text channel or direct message. Private like the mirrored notifications:
// opt-in, never JSONP, kept nowhere here. Reading it also has its new messages sent live
// (`discord_chat`) until pages stop asking for it.
async function chat(req, _res, { json }) {
  const channel = new URL(req.url || '/', 'http://localhost').searchParams.get('channel') || '';
  json(await discordLink.rpc.readChat(channel));
}

// Where that chat lives on discord.com: Reply opens it in the Browser tile signed in to Discord.
async function chatPath(req, _res, { json }) {
  const channel = new URL(req.url || '/', 'http://localhost').searchParams.get('channel') || '';
  json(await discordLink.rpc.chatPath(channel));
}

module.exports = { routes: { 'GET /stream/discord/chat': chat, 'GET /stream/discord/chat-path': chatPath } };

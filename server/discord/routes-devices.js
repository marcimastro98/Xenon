// The microphones and headphones Discord offers, for the menus beside the tile's two volumes. Asked for
// by the tile, not sent with the live voice state: widgets read that one, and device names are not theirs.

const { discordLink } = require('./link.js');

async function devices(_req, _res, { json }) {
  json(await discordLink.rpc.audioDevices());
}

module.exports = { routes: { 'GET /stream/discord/devices': devices } };

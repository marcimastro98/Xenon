'use strict';
// What this PC has for the four things Bit's empty chat offers to ask (js/ai/bit-welcome.js).
//
//   GET /api/ai/starters   { ok, played, unopened, lights }: the name of the last game opened with Steam or '', how
//                          many of its games nobody opened, and whether there are lights to play with. Read-only: no
//                          path, id or account. A paired phone may: its chat is the same.

const { steam } = require('../steam/index.js');
const { picks } = require('../steam/picks.js');
const lighting = require('../lights/lighting.js');

module.exports = {
  routes: {
    'GET /api/ai/starters': async (_req, _res, { json }) => {
      const games = picks(await steam.library(), new Date());
      json({ ok: true, played: games?.last?.name || '', unopened: games?.never.length || 0, lights: !!lighting.getStatus().available });
    },
  },
};

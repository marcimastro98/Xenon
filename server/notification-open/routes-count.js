// How many notifications wait in the PC's notification center, for a widget (the notificationCount
// stream). A route added after server.js stopped growing, so it is a feature route (feature-routes.js).

const { winNotifWanted } = require('../settings/notification-switches.js');
const winNotif = require('./winnotif.js');

// `state`: 'unavailable' where no reader can count (Linux, macOS), 'off' while Xenon is not reading
// the PC's notifications (Windows notifications and Calls both off in Settings), else the reader's own
// state ('allowed' once it reads). `count` is null until the reader knows it.
function notificationCount() {
  if (!winNotif.canCount()) return { ok: true, state: 'unavailable', count: null };
  if (!winNotifWanted()) return { ok: true, state: 'off', count: null };
  const state = winNotif.reportedState();
  const pending = winNotif.getPending();
  return { ok: true, state, count: state === 'allowed' && Number.isInteger(pending) ? pending : null };
}

// The number only, never who sent them or what they say.
async function count(_req, _res, { json }) {
  json(notificationCount());
}

module.exports = { routes: { 'GET /notifications/windows/count': count }, notificationCount };

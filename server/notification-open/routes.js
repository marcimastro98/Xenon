// What the engine answers when the notifications tile starts: what is turned on and the
// notifications it holds.

const { normalizeWindowsNotifications } = require('../settings/normalize-notifications.js');
const { hub } = require('../settings/current.js');
const { winNotifWanted } = require('../settings/notification-switches.js');
const winNotif = require('./winnotif.js');

/** @type {Record<string, (req: any, res: any, context: any) => Promise<void>>} */
const branches = {
  'GET /notifications/windows': async (_req, _res, { json }) => {
    // Seed for the Notifications tile: feature flags + the bounded feed buffer.
    // New items then stream live over the `windows_notification` SSE event.
    // Notification text is private user data — loopback-only like every route,
    // and NEVER a JSONP candidate.
    const wn = normalizeWindowsNotifications(hub.settings && hub.settings.windowsNotifications);
    json({ ok: true, enabled: wn.enabled, hide: wn.hide, toast: wn.toast, excluded: wn.excluded, supported: winNotif.isSupported(), state: winNotif.reportedState(), items: winNotif.getFeed() });
  },
  'GET /notifications/windows/count': async (_req, _res, { json }) => {
    // How many notifications wait in the PC's notification center, for a widget (the
    // notificationCount stream): the number only, never who sent them or what they say.
    json(notificationCount());
  },
};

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

module.exports = { branches, notificationCount };

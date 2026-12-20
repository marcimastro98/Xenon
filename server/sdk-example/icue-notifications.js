// iCUE's Notifications plugin (Notificationsprovider) for a converted widget: how many notifications wait
// in the PC's notification center, from Xenon's `notificationCount` stream (the number only, never their
// text). A pull stream: the bridge asks for it every `every` ms while the widget runs. Registered in the
// kit (icue-kit.js).
(function () {
  'use strict';

  const kit = window.__xenonIcueKit;
  if (!kit) return;
  const [asyncResponse, respond] = kit.signal();
  const [notificationCountChanged, countEmit] = kit.signal();
  let count = 0;
  const plugin = {
    asyncResponse, notificationCountChanged,
    getNotificationCount: (rid) => setTimeout(() => respond(rid, count), 0),
  };

  // Unknown (reading notifications is off, or Windows refused) reads as none, as iCUE shows it.
  function data(_stream, d, started) {
    const next = d && Number.isInteger(d.count) && d.count >= 0 ? d.count : 0;
    if (next === count) return;
    count = next;
    if (started) countEmit();
  }

  kit.plugins.Notificationsprovider = { plugin, streams: ['notificationCount'], data, every: 3000 };
})();

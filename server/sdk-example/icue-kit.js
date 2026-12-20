// What the iCUE bridge and its plugin files share in a converted widget's frame (server/icue-import/):
// Qt-like signals, a message to the Xenon host, and the plugins each file adds. Loaded first; each
// plugin file (icue-<name>.js) puts its plugin in `plugins`, the bridge (icue-bridge.js) hands it to the
// widget and feeds it the SDK streams it names.
(function () {
  'use strict';

  // A signal as Qt's WebChannel gives one: `connect`, `disconnect`, and the emit function beside it.
  function signal() {
    const fns = [];
    const sig = {
      connect(fn) { if (typeof fn === 'function') fns.push(fn); },
      disconnect(fn) { const i = fns.indexOf(fn); if (i >= 0) fns.splice(i, 1); },
    };
    const emit = (...args) => {
      for (const fn of fns.slice()) {
        try { fn(...args); } catch (e) { console.error(e); }
      }
    };
    return [sig, emit];
  }

  const post = (msg) => window.parent.postMessage(Object.assign({ xenonSdk: 1 }, msg), '*');
  let actionId = 0;
  const action = (a) => { actionId += 1; post({ type: 'action', id: actionId, action: a }); };

  // name → { plugin, streams: [SDK stream], data(stream, payload, started), every?: ms }: what a plugin
  // file adds. `every`: its streams are pull streams the bridge asks for that often. `start(granted)`:
  // called when the widget gets its plugins, with the SDK streams the person granted.
  const plugins = {};

  // What must finish before the bridge starts the widget (the saved page storage): `hold(promise)`,
  // and `whenFree(fn)` runs fn once nothing is held.
  let held = 0;
  const free = [];
  const hold = (promise) => {
    held += 1;
    Promise.resolve(promise).catch(() => {}).then(() => {
      held -= 1;
      if (!held) free.splice(0).forEach((fn) => fn());
    });
  };
  const whenFree = (fn) => { if (held) free.push(fn); else fn(); };

  window.__xenonIcueKit = { signal, post, action, plugins, hold, whenFree };
})();

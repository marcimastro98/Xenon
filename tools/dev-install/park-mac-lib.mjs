// Pure rules of the macOS half of park.mjs (park-mac.mjs): which places a Mac install of Xenon
// owns and which processes are its own. When parking, clearing or restoring may run is the same
// rule as on Windows (park-lib.mjs refuse). No I/O here; tested in
// server/test/dev-install-park-mac.test.mjs.
import path from 'node:path';

const mac = path.posix;
export const BUNDLE_ID = 'com.marcimastro98.xenon';
export const AGENT_LABEL = 'com.marcimastro98.xenon.backend';

/**
 * What an install owns, the app first (park refuses without it): the engine and its data, the
 * shell's own folder, the WebView's storage (the dashboard's localStorage), caches, logs and
 * the login agent (engine_install/macos.rs).
 */
export function macPlaces(home, apps = '/Applications') {
  if (!home || !mac.isAbsolute(home)) return [];
  const lib = mac.join(home, 'Library');
  return [
    mac.join(apps, 'Xenon.app'),
    mac.join(lib, 'Application Support', 'Xenon'),
    mac.join(lib, 'Application Support', BUNDLE_ID),
    mac.join(lib, 'Caches', BUNDLE_ID),
    mac.join(lib, 'WebKit', BUNDLE_ID),
    mac.join(lib, 'WebKit', 'xenon-native'),
    mac.join(lib, 'HTTPStorages', BUNDLE_ID),
    mac.join(lib, 'Saved Application State', `${BUNDLE_ID}.savedState`),
    mac.join(lib, 'Preferences', `${BUNDLE_ID}.plist`),
    mac.join(lib, 'Logs', 'Xenon'),
    mac.join(lib, 'LaunchAgents', `${AGENT_LABEL}.plist`),
  ];
}

/** Where the parked set's manifest lives. */
export const macParkDir = (home) => mac.join(home, 'Library', 'Application Support', 'Xenon-parked');

/** `ps -axo pid=,command=` lines as { pid, cmd }. */
export function parsePs(out) {
  const list = [];
  for (const line of String(out || '').split('\n')) {
    const m = /^\s*(\d+)\s+(.*)$/.exec(line);
    if (m) list.push({ pid: Number(m[1]), cmd: m[2] });
  }
  return list;
}

/** The processes that run from those places, never this one. A folder matches only as itself. */
export function macOwnProcesses(list, owned, selfPid) {
  const roots = owned.map((p) => p + '/');
  return list.filter((p) => p.pid !== selfPid && roots.some((r) => String(p.cmd || '').includes(r)));
}

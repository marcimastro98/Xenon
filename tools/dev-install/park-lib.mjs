// Pure rules of park.mjs: which places a Windows install of Xenon owns, which processes are
// its own, and when parking, clearing or restoring may run. No I/O here, so the rules are tested
// in server/test/dev-install-park.test.mjs.
import path from 'node:path';

const win = path.win32;
export const TASKS = ['Xenon Edge Widget', 'Xenon App'];
export const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
export const RUN_VALUE = 'Xenon';
export const UNINSTALL_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Xenon';
export const PARKED = '.parked';

/** The folders an install owns: engine, app, its settings, its WebView2 profile (the dashboard's localStorage). */
export function places({ LOCALAPPDATA, APPDATA }) {
  if (!LOCALAPPDATA || !APPDATA) return [];
  return [
    win.join(LOCALAPPDATA, 'Programs', 'Xenon'),
    win.join(LOCALAPPDATA, 'Xenon'),
    win.join(APPDATA, 'com.marcimastro98.xenon'),
    win.join(LOCALAPPDATA, 'com.marcimastro98.xenon'),
  ];
}

/** The shortcuts the installer makes. */
export function shortcuts({ APPDATA, USERPROFILE }) {
  const out = [];
  if (APPDATA) out.push(win.join(APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Xenon.lnk'));
  if (USERPROFILE) out.push(win.join(USERPROFILE, 'Desktop', 'Xenon.lnk'));
  return out;
}

/** Where the parked set's notes live (task XML, registry, shortcuts, manifest). */
export const parkDir = ({ LOCALAPPDATA }) => (LOCALAPPDATA ? win.join(LOCALAPPDATA, 'Xenon-parked') : '');

/** The key the installer keeps under HKCU\Software, from the app's publisher and product name. */
export function installerKey(conf) {
  const publisher = String(conf?.bundle?.publisher || '').trim();
  const product = String(conf?.productName || '').trim();
  return publisher && product ? `HKCU\\Software\\${publisher}\\${product}` : '';
}

/** The processes that run from those places (by file or by command line), never this one. */
export function ownProcesses(list, owned, selfPid) {
  const roots = owned.map((p) => p.toLowerCase() + '\\');
  const inside = (text) => { const t = String(text || '').toLowerCase(); return roots.some((r) => t.includes(r)); };
  return list.filter((p) => p.pid !== selfPid && (inside(p.path) || inside(p.cmd)));
}

/** Why `action` may not run now, or '' when it may. `state`: { manifest, live: [bool], parked: [bool] }. */
export function refuse(action, state) {
  const { manifest, live = [], parked = [] } = state;
  if (action === 'park') {
    if (manifest) return 'a Xenon is already parked: restore it first';
    if (parked.some(Boolean)) return 'a folder ending in ' + PARKED + ' is already there: look at it before parking again';
    if (!live[0]) return 'no Xenon installed here to park';
    return '';
  }
  if (action === 'clear' || action === 'restore') {
    if (!manifest) return 'nothing is parked: ' + action + ' only removes a trial install next to a parked Xenon';
    const missing = manifest.places.filter((p, i) => manifest.moved.includes(p) && !parked[i]);
    if (missing.length) return 'the parked folders are not all there: ' + missing.join(', ');
    return '';
  }
  return 'unknown action ' + action;
}

/** The manifest written when parking, checked before it is trusted. */
export function readManifest(text) {
  try {
    const m = JSON.parse(text);
    if (m?.v !== 1 || !Array.isArray(m.places) || !Array.isArray(m.moved) || !m.moved.every((p) => m.places.includes(p))) return null;
    if (!Array.isArray(m.tasks) || !Array.isArray(m.shortcuts) || typeof m.run !== 'string') return null;
    return m;
  } catch {
    return null;
  }
}

/** The value of `name` in `reg query <key> /v <name>` output, or ''. */
export function regValue(out, name) {
  const line = String(out || '').split(/\r?\n/).find((l) => l.trim().startsWith(name + ' '));
  const m = line && /\bREG_(?:EXPAND_)?SZ\s+(.*)$/.exec(line);
  return m ? m[1].trim() : '';
}

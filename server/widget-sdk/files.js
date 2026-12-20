// Reads, for a widget, the files and folders its manifest declares (`files`, manifest-files.js) and
// the person approved. Read only: a text file's content, or a folder's files with their size and
// time. A path counts only inside what was declared, after links are followed (realpath), and
// never inside Xenon's own folder, where its settings and secrets are.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { normalizeFilePath } = require('./manifest-files.js');

const FILE_MAX = 1024 * 1024;       // a text file a widget may read, as iCUE-compatible hosts cap it
const FOLDER_ENTRIES_MAX = 200;
const XENON_DIR = path.resolve(__dirname, '..', '..');
// Places that hold keys, passwords and browser profiles, or Xenon's own data outside its folder:
// never read, whatever was declared. Any step that starts with a dot (.ssh, .aws, .env, .config…)
// counts, below the folders iCUE itself names (<AppData>, <Runtime>, which are dot folders on Linux);
// these names and runs of names count anywhere, case aside.
const SECRET_NAMES = new Set([
  'keychains', 'keyrings', 'cookies', 'credentials', 'login data', 'chromium', 'bravesoftware', 'vivaldi',
  'opera software', 'thebrowsercompany', 'mozilla', 'firefox', 'safari', '1password', 'bitwarden', 'keepassxc',
  'com.marcimastro98.xenon',
]);
const SECRET_RUNS = [['google', 'chrome'], ['microsoft', 'edge'], ['microsoft', 'protect'], ['microsoft', 'vault']];
// Browser folders as each system names them (macOS: "Microsoft Edge", "Google Chrome", "Arc",
// "com.operasoftware.Opera"; Windows: "Opera Software"; Linux: "google-chrome", "BraveSoftware").
const SECRET_PREFIXES = ['microsoft edge', 'google chrome', 'google-chrome', 'chrome', 'brave', 'opera', 'com.operasoftware', 'arc'];
const SECRET_NAME_RE = /^xenon-backup-.*\.json$/i;   // Xenon's settings exports (settings/routes.js, server.js)

const stepsOf = (p) => p.split(/[\\/]+/).filter(Boolean).map((s) => s.toLowerCase());

// Where every app keeps its own data, logins and tokens included (a browser, Discord, a CLI's token):
// never read, but for the Corsair folder iCUE's <AppData> names and the temp folder iCUE's <Temp> names
// (on Windows it lies in AppData\Local).
const APP_DATA_TREES = ['Library', 'AppData', '.config', '.local', '.cache', 'snap', '.var'];

function appDataPlace(abs, home, exempt) {
  if (exempt.some((dir) => inside(abs, dir))) return false;
  return APP_DATA_TREES.some((t) => inside(abs, path.join(home, t)));
}

function secretPlace(abs, home, exempt) {
  if (appDataPlace(abs, home, exempt)) return true;
  const steps = stepsOf(abs);
  if (SECRET_NAME_RE.test(steps[steps.length - 1] || '')) return true;
  if (steps.some((s) => SECRET_NAMES.has(s) || SECRET_PREFIXES.some((p) => s === p || s.startsWith(`${p} `) || s.startsWith(`${p}-`) || s.startsWith(`${p}.`)))) return true;
  if (SECRET_RUNS.some((run) => steps.some((_, i) => run.every((step, j) => steps[i + j] === step)))) return true;
  const base = macroDir('AppData');
  return stepsOf(base && inside(abs, base) ? path.relative(base, abs) : abs).some((s) => s.startsWith('.'));
}

// A declared folder that, once its links are followed, is a whole home, holds one, or sits in a disk's
// first levels: manifest-files.js refuses such names, this refuses a name that only leads there.
function tooBroadReal(real, home) {
  if (inside(home, real)) return true;
  return stepsOf(real).length < (/^[A-Za-z]:/.test(real) ? 4 : 3);
}

// Where each of iCUE's macros points on this machine (CORSAIR's permissions.md; Linux as macOS's
// home-folder layout, with XDG's places).
function macroDir(name, env = process.env, platform = process.platform) {
  const home = os.homedir();
  const win = platform === 'win32';
  const mac = platform === 'darwin';
  switch (name) {
    case 'Home': return home;
    case 'Desktop': case 'Documents': case 'Downloads': case 'Music': case 'Pictures': return path.join(home, name);
    case 'Movies': return path.join(home, mac ? 'Movies' : 'Videos');
    case 'Temp': return os.tmpdir();
    case 'AppData': return win ? path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Corsair', 'CUE5')
      : mac ? path.join(home, 'Library', 'Preferences', 'com.corsair', 'CUE5') : path.join(home, '.config', 'corsair', 'CUE5');
    case 'Runtime': return win ? home : mac ? path.join(home, 'Library', 'Application Support') : path.join(home, '.local', 'share');
    default: return null;
  }
}

// A normalized path (`<Macro>/a`, `C:/a`, `/a`) as an absolute path on this machine, or null.
function resolvePath(normalized, platform = process.platform) {
  const m = /^<([A-Za-z]+)>(.*)$/.exec(normalized);
  if (m) {
    const dir = macroDir(m[1], process.env, platform);
    return dir ? path.resolve(dir, '.' + m[2]) : null;
  }
  if (/^[A-Z]:/.test(normalized) !== (platform === 'win32')) return null;   // a path of another system
  return path.resolve(normalized);
}

// The path a widget is told, with forward slashes on every system, as iCUE gives it.
const shown = (p) => p.split(path.sep).join('/');

const inside = (child, parent) => {
  const rel = path.relative(parent, child);
  return rel === '' || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel));
};

// Whether `abs` is one of the declared entries: the file itself, or anything inside a folder.
function declaredFor(abs, declared) {
  return declared.some((d) => (d.kind === 'file' ? d.abs === abs : inside(abs, d.abs)));
}

async function realOrNull(p) {
  try { return await fs.promises.realpath(p); } catch { return null; }
}

// The <AppData> and <Temp> folders as named and as they really are: Windows may name the temp folder
// with a short 8.3 step (C:\Users\LONGNA~1\…), while a path reached through realpath has the long one.
async function exemptDirs() {
  const named = ['AppData', 'Temp'].map((m) => macroDir(m)).filter(Boolean);
  const real = await Promise.all(named.map(realOrNull));
  return [...named, ...real.filter(Boolean)];
}

// What a widget asked for (`<Documents>/x`, `{Documents}/x` or a full path), checked against the
// manifest's `files` and read. `{ ok, kind, path, mtimeMs, size, content? | entries? }`;
// `since` (the mtime the widget has) leaves a file's content out when nothing changed.
async function readDeclared(files, asked, since) {
  const normalized = normalizeFilePath(asked);
  const abs = normalized && resolvePath(normalized);
  if (!abs) return { ok: false, error: 'bad_path' };
  const declared = (files || []).map((f) => ({ kind: f.kind, abs: resolvePath(f.path) })).filter((d) => d.abs);
  const exempt = await exemptDirs();
  if (!declaredFor(abs, declared) || inside(abs, XENON_DIR) || secretPlace(abs, os.homedir(), exempt)) return { ok: false, error: 'not_declared' };
  const real = await realOrNull(abs);
  if (!real) return { ok: false, error: 'missing', path: shown(abs) };
  // A link may lead out of what was declared: the place it reaches has to be declared too.
  const home = await realOrNull(os.homedir()) || os.homedir();
  const realDeclared = (await Promise.all(declared.map(async (d) => ({ kind: d.kind, abs: (await realOrNull(d.abs)) || d.abs }))))
    .filter((d) => d.kind !== 'folder' || !tooBroadReal(d.abs, home));
  const allowed = async (p) => declaredFor(p, realDeclared) && !inside(p, await realOrNull(XENON_DIR) || XENON_DIR) && !secretPlace(p, home, exempt);
  if (!await allowed(real)) return { ok: false, error: 'not_declared' };
  const st = await fs.promises.stat(real).catch(() => null);
  if (!st) return { ok: false, error: 'missing', path: shown(abs) };
  // A folder is listed only when a declared folder covers it: a path declared as a file never lists.
  if (st.isDirectory() && !declaredFor(real, realDeclared.filter((d) => d.kind === 'folder'))) return { ok: false, error: 'not_a_file', path: shown(abs) };
  if (st.isDirectory()) {
    const listed = await folderEntries(real).catch(() => null);
    // Looked at again after the listing, as a file is after its open: still the same allowed folder.
    if (!listed || !await stillThere(abs, st, allowed)) return { ok: false, error: 'not_declared' };
    return { ok: true, kind: 'folder', path: shown(abs), mtimeMs: st.mtimeMs, ...listed };
  }
  if (!st.isFile()) return { ok: false, error: 'not_a_file', path: shown(abs) };
  return readFileAt(abs, since, allowed);
}

// After the open: the path, looked at twice around a look at its file, must name the same allowed place
// both times and that place must be the very file the handle holds. A link put in and taken out between
// the looks shows as two different answers.
async function stillThere(abs, held, allowed) {
  const before = await realOrNull(abs);
  const now = before && await fs.promises.lstat(before).catch(() => null);
  const after = await realOrNull(abs);
  return !!now && before === after && now.ino === held.ino && now.dev === held.dev && await allowed(before);
}

// The file read from one handle: what was checked is what is read. A step swapped for a link between
// the check and the open is caught by looking again after it: the path must still be allowed and
// still be the very file the handle holds. Non-blocking, so a pipe put there never hangs a thread.
async function readFileAt(abs, since, allowed) {
  let fh;
  try {
    fh = await fs.promises.open(abs, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0));
    const held = await fh.stat();
    if (!await stillThere(abs, held, allowed)) return { ok: false, error: 'not_declared' };
    if (!held.isFile()) return { ok: false, error: 'not_a_file', path: shown(abs) };
    const head = { ok: true, kind: 'file', path: shown(abs), mtimeMs: held.mtimeMs, size: held.size };
    if (since === held.mtimeMs) return head;
    if (held.size > FILE_MAX) return { ok: false, error: 'too_big', path: shown(abs) };
    const buf = Buffer.alloc(FILE_MAX + 1);
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
    if (bytesRead > FILE_MAX) return { ok: false, error: 'too_big', path: shown(abs) };
    const content = buf.subarray(0, bytesRead).toString('utf8');
    if (content.includes('\u0000')) return { ok: false, error: 'not_text', path: shown(abs) };
    return { ...head, content };
  } catch {
    return { ok: false, error: 'missing', path: shown(abs) };
  } finally {
    await fh?.close();
  }
}

// The files directly in a folder (not its sub-folders), newest first, capped; `more` when some were left
// out, so a file past the cap is never taken for a removed one.
async function folderEntries(dir) {
  const names = await fs.promises.readdir(dir, { withFileTypes: true });
  const out = [];
  for (const d of names) {
    if (!d.isFile()) continue;
    try {
      const st = await fs.promises.stat(path.join(dir, d.name));
      out.push({ name: d.name, mtimeMs: st.mtimeMs, size: st.size });
    } catch { /* gone between the list and the look */ }
  }
  out.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return { entries: out.slice(0, FOLDER_ENTRIES_MAX), more: out.length > FOLDER_ENTRIES_MAX };
}

module.exports = { readDeclared, resolvePath, macroDir, FILE_MAX, FOLDER_ENTRIES_MAX };

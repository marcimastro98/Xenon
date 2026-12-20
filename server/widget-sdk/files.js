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

// What a widget asked for (`<Documents>/x`, `{Documents}/x` or a full path), checked against the
// manifest's `files` and read. `{ ok, kind, path, mtimeMs, size, content? | entries? }`;
// `since` (the mtime the widget has) leaves a file's content out when nothing changed.
async function readDeclared(files, asked, since) {
  const normalized = normalizeFilePath(asked);
  const abs = normalized && resolvePath(normalized);
  if (!abs) return { ok: false, error: 'bad_path' };
  const declared = (files || []).map((f) => ({ kind: f.kind, abs: resolvePath(f.path) })).filter((d) => d.abs);
  if (!declaredFor(abs, declared) || inside(abs, XENON_DIR)) return { ok: false, error: 'not_declared' };
  const real = await realOrNull(abs);
  if (!real) return { ok: false, error: 'missing', path: shown(abs) };
  // A link may lead out of what was declared: the place it reaches has to be declared too.
  const realDeclared = await Promise.all(declared.map(async (d) => ({ kind: d.kind, abs: (await realOrNull(d.abs)) || d.abs })));
  if (!declaredFor(real, realDeclared) || inside(real, await realOrNull(XENON_DIR) || XENON_DIR)) return { ok: false, error: 'not_declared' };
  const st = await fs.promises.stat(real);
  if (st.isDirectory()) return { ok: true, kind: 'folder', path: shown(abs), mtimeMs: st.mtimeMs, entries: await folderEntries(real) };
  if (!st.isFile()) return { ok: false, error: 'not_a_file', path: shown(abs) };
  const head = { ok: true, kind: 'file', path: shown(abs), mtimeMs: st.mtimeMs, size: st.size };
  if (since === st.mtimeMs) return head;
  if (st.size > FILE_MAX) return { ok: false, error: 'too_big', path: shown(abs) };
  const content = await fs.promises.readFile(real, 'utf8');
  if (content.includes('\u0000')) return { ok: false, error: 'not_text', path: shown(abs) };
  return { ...head, content };
}

// The files directly in a folder (not its sub-folders), newest first, capped.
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
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, FOLDER_ENTRIES_MAX);
}

module.exports = { readDeclared, resolvePath, macroDir, FILE_MAX, FOLDER_ENTRIES_MAX };

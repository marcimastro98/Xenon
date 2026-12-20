// The files a widget may read on this PC: the manifest's `files`, each a file or a folder named by
// one of the person's own folders (`<Documents>/notes/today.txt`, iCUE's macros) or by a full path.
// The person sees every one at install; only widget-sdk/files.js reads them, through POST /sdk/files.

const FILES_MAX = 8;
const PATH_MAX = 260;
const KINDS = ['file', 'folder'];
// iCUE's path macros (CORSAIR's permissions.md), resolved per platform in files.js.
const MACROS = ['Home', 'Desktop', 'Documents', 'Downloads', 'Music', 'Pictures', 'Movies', 'Temp', 'AppData', 'Runtime'];
const MACRO_RE = /^[<{]([A-Za-z]+)[>}](?=\/|$)/;
// Characters no path a person names has: controls and the ones Windows refuses in a name.
const badStep = (step) => /[<>"|?*]/.test(step) || [...step].some((ch) => ch.charCodeAt(0) < 32);

// A path as `<Macro>/a/b`, `C:/a/b` or `/a/b`, with forward slashes and no `.` or `..` step;
// `{Macro}` (what iCUE's watchPath takes) reads the same. Null for anything else.
function normalizeFilePath(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.trim().replace(/\\/g, '/');
  if (!s || s.length > PATH_MAX) return null;
  let head = '';
  const macro = MACRO_RE.exec(s);
  if (macro) {
    if (!MACROS.includes(macro[1])) return null;
    head = `<${macro[1]}>`;
    s = s.slice(macro[0].length);
  } else if (/^[A-Za-z]:\//.test(s)) {
    head = s.slice(0, 2).toUpperCase();
    s = s.slice(2);
  } else if (!s.startsWith('/')) {
    return null;
  }
  const steps = s.split('/').filter(Boolean);
  if (steps.some((p) => p === '.' || p === '..' || badStep(p))) return null;
  if (!macro && !steps.length) return null;   // a whole disk is never one
  return head + (steps.length ? '/' + steps.join('/') : '');
}

// A folder that is a whole home or a disk's first levels (`<Home>`, `<Runtime>`, which is the home on
// Windows, `/Users/x`, `C:/Users`): it would hold every key and profile the person has. Never one.
function tooBroad(kind, normalized) {
  if (kind !== 'folder') return false;
  if (normalized === '<Home>' || normalized === '<Runtime>') return true;
  // Where apps keep their data, and dot folders, are never read (files.js): no point asking for them.
  const first = /^<Home>\/([^/]+)/.exec(normalized)?.[1];
  if (first && (first.startsWith('.') || ['Library', 'AppData', 'snap'].includes(first))) return true;
  return !normalized.startsWith('<') && normalized.split('/').filter(Boolean).length < (/^[A-Z]:/.test(normalized) ? 4 : 3);
}

// `files` as the manifest gives it: [{ type|kind: 'file'|'folder', path }], up to FILES_MAX.
// Absent is none; anything malformed refuses the package, as `hosts` does.
function normalizeManifestFiles(raw) {
  if (raw === undefined) return { ok: true, files: [] };
  if (!Array.isArray(raw) || raw.length > FILES_MAX) return { ok: false };
  const files = [];
  for (const f of raw) {
    const kind = f?.kind || f?.type;
    const path = normalizeFilePath(f?.path);
    if (!KINDS.includes(kind) || !path || tooBroad(kind, path)) return { ok: false };
    if (!files.some((x) => x.kind === kind && x.path === path)) files.push({ kind, path });
  }
  return { ok: true, files };
}

module.exports = { normalizeManifestFiles, normalizeFilePath, FILES_MAX, MACROS };

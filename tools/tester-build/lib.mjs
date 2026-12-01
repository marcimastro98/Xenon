// The pure half of tools/tester-build/cli.mjs, tested in server/test/tester-build.test.mjs.

const NAME_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;

/**
 * The command line, read strictly: an unknown flag stops the tool.
 * @param {string[]} argv
 * @returns {{ help: true } | { error: string } | { ref: string, name: string, title: string, out: string, base: string }}
 */
export function parseArgs(argv) {
  const out = { ref: '', name: '', title: '', out: '', base: '' };
  const flags = { '--ref': 'ref', '--name': 'name', '--title': 'title', '--out': 'out', '--base': 'base' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') return { help: true };
    const key = flags[a];
    if (!key) return { error: 'unknown argument: ' + a };
    const v = argv[i + 1];
    if (!v || v.startsWith('-')) return { error: `${a} needs a value` };
    out[key] = v;
    i++;
  }
  if (!out.ref) return { error: '--ref is required (a commit, tag or the sha snapshot.mjs printed)' };
  if (!NAME_RE.test(out.name)) return { error: '--name is required: lowercase letters, digits and dashes, 2-40 characters' };
  if (!out.title) out.title = out.name;
  return out;
}

/** The zip the tester gets. */
export const zipName = (name) => `Xenon-test-${name}.zip`;

/**
 * beta.json, read by install-beta.ps1: what it says to the tester and what it stages.
 * @param {{ name: string, title: string, version: string, commit: string, base?: string }} b
 */
export function betaJson(b) {
  return JSON.stringify({ name: b.name, title: b.title, version: b.version, commit: b.commit, base: b.base || '', built: new Date().toISOString() }, null, 2);
}

/**
 * The files a patch kit carries, from `git diff --name-status <base> <ref>` lines: only files
 * changed in place. An added, deleted or renamed file is refused, since the kit can only swap
 * bytes it has checked; ship those as a full build (no --base).
 * @param {string} nameStatus
 * @returns {{ paths: string[], refused: string[] }}
 */
export function patchPaths(nameStatus) {
  const paths = [], refused = [];
  for (const line of String(nameStatus).split('\n').map((l) => l.trim()).filter(Boolean)) {
    const [status, ...rest] = line.split('\t');
    if (status === 'M' && rest.length === 1) paths.push(rest[0]);
    else refused.push(line.replace(/\t/g, ' '));
  }
  return { paths, refused };
}

/**
 * patch.json, read by install-patch.ps1: each file with its SHA-256 in the release and in the build.
 * @param {{ name: string, title: string, baseVersion: string, commit: string, files: { path: string, base: string, new: string }[] }} p
 */
export function patchJson(p) {
  return JSON.stringify({ name: p.name, title: p.title, baseVersion: p.baseVersion, commit: p.commit, files: p.files }, null, 2);
}

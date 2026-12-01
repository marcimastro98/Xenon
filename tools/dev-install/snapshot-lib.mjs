// The pure half of tools/dev-install/snapshot.mjs, tested in server/test/dev-install.test.mjs.

/**
 * The command line, read strictly like cli.mjs: an unknown flag stops the tool.
 * @param {string[]} argv
 * @returns {{ help: true } | { error: string } | { base: string, skip: string[], only: string[], dryRun: boolean }}
 */
export function parseSnapshotArgs(argv) {
  const out = { base: 'HEAD', skip: /** @type {string[]} */ ([]), only: /** @type {string[]} */ ([]), dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') return { help: true };
    if (a === '--dry-run') { out.dryRun = true; continue; }
    if (a === '--base' || a === '--skip' || a === '--only') {
      const v = argv[i + 1];
      if (!v || v.startsWith('-')) return { error: `${a} needs a value` };
      if (a === '--base') out.base = v;
      else (a === '--skip' ? out.skip : out.only).push(v.replace(/\\/g, '/').replace(/\/+$/, ''));
      i++; continue;
    }
    return { error: 'unknown argument: ' + a };
  }
  return out;
}

/** Whether a file is one of `paths` or sits in one of them: a path, never a pattern. */
const within = (paths, file) => paths.some((p) => file === p || file.startsWith(p + '/'));

/**
 * Which working files go into the snapshot: every changed or untracked one, unless a skip
 * names it or a folder it sits in. With `only`, just the files it names (a folder takes what
 * it holds), so a fix can go on an older base without the work done since; an `only` path
 * with nothing changed under it is listed in `missing`. A path is never a pattern, so
 * `server/a` does not skip `server/ab.js`.
 * @param {string[]} changed
 * @param {string[]} untracked
 * @param {string[]} skip
 * @param {string[]} [only]
 */
export function pickPaths(changed, untracked, skip, only = []) {
  const all = [...new Set([...changed, ...untracked])].sort();
  const out = (f) => within(skip, f) || (only.length > 0 && !within(only, f));
  const missing = only.filter((p) => !all.some((f) => within([p], f)));
  return { take: all.filter((f) => !out(f)), skipped: all.filter(out), missing };
}

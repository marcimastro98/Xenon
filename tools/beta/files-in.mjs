// The names of the files in a folder, for the beta notes and post: only a setup
// that is really there gets a link. No folder given (a run by hand): undefined,
// and every setup is linked, as every release carries them.
import fs from 'node:fs';

/** @param {string | undefined} dir @returns {string[] | undefined} */
export function filesIn(dir) {
  if (!dir) return undefined;
  try {
    return fs.readdirSync(dir);
  } catch {
    return undefined;
  }
}

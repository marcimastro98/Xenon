#!/usr/bin/env node
// The GitHub release body of a beta, printed to stdout from CHANGELOG.md at the tag.
//   node tools/beta/notes.mjs v5.3.2-beta.1 [assets-dir] > beta-notes.md   (release.yml does this)
// With the folder of the files about to be uploaded, only setups really there get a link.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { filesIn } from './files-in.mjs';
import { releaseNotes } from './lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tag = String(process.argv[2] || '');
if (!/^v\d+\.\d+\.\d+-[0-9A-Za-z.]+$/.test(tag)) {
  console.error('usage: node tools/beta/notes.mjs <beta tag, e.g. v5.3.2-beta.1>');
  process.exit(1);
}
process.stdout.write(releaseNotes({
  tag,
  changelog: fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'),
  repo: process.env.GITHUB_REPOSITORY || undefined,
  present: filesIn(process.argv[3]),
}));

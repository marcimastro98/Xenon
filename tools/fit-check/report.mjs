// What the fit checks share: the scales people use, what is left on purpose, and how a run is told.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const KNOWN_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'known.json');
export const LOOKS = ['liquid', 'glass', 'retro', 'comic'];
export const SCALES = [1, 1.3, 1.5];
export const PHONE = { width: 390, height: 844 };
const EDGE = { width: 2560, height: 720 };

/** The viewport of an interface scale: the Edge's own pixels over it, as the app's zoom lays the page out. */
export const edgeAt = (scale) => ({ width: Math.round(EDGE.width / scale), height: Math.round(EDGE.height / scale) });

export const readKnown = () => JSON.parse(readFileSync(KNOWN_FILE, 'utf8')).known;

/** A finding without its words: what known.json holds, so a new translation does not make a new line. */
export const keyOf = (id, finding) => `${id}: ${finding.replace(/ "[^"]*"/, '')}`;

/** The findings nobody has accepted, one line per kind, with every place it shows. */
export function unknownOnes(report, known) {
  const lines = new Map();
  for (const { id, where, found } of report) {
    for (const finding of found) {
      const key = keyOf(id, finding);
      if (Object.hasOwn(known, key)) continue;
      const line = lines.get(key) || { key, example: finding, places: new Set() };
      line.places.add(where);
      lines.set(key, line);
    }
  }
  return [...lines.values()].map((line) => ({ ...line, places: [...line.places] }));
}

/**
 * Runs `work` on every job, a few at a time, and returns what they found together. A page that did not load
 * on a busy machine gets a second try; after that it is a finding of its own, and the others go on.
 */
export async function inTurns(jobs, atOnce, work) {
  const left = [...jobs];
  const report = [];
  const one = async (job) => {
    const read = await work(job).catch(() => work(job)).catch((e) => [{ id: job.id, where: 'page', found: [`error "${String(e.message).split('\n')[0]}"`] }]);
    report.push(...read);
  };
  await Promise.all(Array.from({ length: atOnce }, async () => { for (let job = left.shift(); job; job = left.shift()) await one(job); }));
  return report;
}

/** Prints the run, keeps the whole report as a file and sets the exit code. */
export function tell(report, { out, name, what }) {
  writeFileSync(path.join(out, `report-${name}.json`), JSON.stringify(report, null, 1));
  const missing = [...new Set(report.filter((r) => r.missing).map((r) => r.id))];
  const bad = unknownOnes(report, readKnown());
  for (const { key, example, places } of bad) console.log(`${key}\n    ${example}\n    ${places.length} places: ${places.slice(0, 8).join(', ')}`);
  if (missing.length) console.log(`NOT DRAWN: ${missing.join(', ')}`);
  console.log(`${what}, ${report.length} looks at them, ${bad.length} kinds of trouble. ${out}`);
  if (bad.length || missing.length) process.exitCode = 1;
}

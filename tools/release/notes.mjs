#!/usr/bin/env node
// The GitHub release body of a stable release, printed to stdout from CHANGELOG.md.
//   node tools/release/notes.mjs v5.3.2 > release-notes.md   (release.yml does this)
// A stable release must never ship with empty notes again: v5.3.2 went out with
// only GitHub's auto-generated compare link, because --generate-notes found no
// merged PRs between 5.3.1 and 5.3.2. These notes are a short curated summary in
// the shape of the v5.3.1 notes — one intro sentence, the main news condensed
// per group, "The full list is in CHANGELOG.md." — and this script fails loudly
// when the version has no section in CHANGELOG.md, so the release job stops
// instead of staging a draft with nothing to say.
// Self-contained on purpose: the release job needs only node and CHANGELOG.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const STABLE_TAG = /^v\d+\.\d+\.\d+$/;
// A short section goes out as written; a long one is condensed to its headlines,
// so the notes stay a summary instead of the whole changelog.
const SHORT_SECTION_MAX = 3500;
const GROUP_WORDS = {
  Added: ['addition', 'additions'],
  Changed: ['change', 'changes'],
  Fixed: ['fix', 'fixes'],
  Removed: ['removal', 'removals'],
  Deprecated: ['deprecation', 'deprecations'],
  Security: ['security fix', 'security fixes'],
};

/** Escape a string for use inside a RegExp. */
function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The text of the `## [vX.Y.Z]` section of CHANGELOG.md, without its heading. */
export function versionSection(changelog, tag) {
  const text = String(changelog || '').replace(/\r\n/g, '\n');
  const start = text.search(new RegExp(`^## \\[${escapeRegExp(tag)}\\][^\\n]*$`, 'm'));
  if (start < 0) return '';
  const body = text.slice(text.indexOf('\n', start) + 1);
  const end = body.search(/^## \[/m);
  return (end < 0 ? body : body.slice(0, end)).trim();
}

/**
 * The headline of every entry, under its group: "### ✨ Added" and
 * "- **Widgets see the calendars you subscribed to.** ..." give
 * { group: 'Added', title: 'Widgets see the calendars you subscribed to.' }.
 * @returns {{ group: string, title: string }[]}
 */
export function headlines(section) {
  const out = [];
  let group = '';
  for (const line of String(section || '').split('\n')) {
    const h = /^###\s+(.+)$/.exec(line);
    if (h) { group = h[1].replace(/[^\p{L}\p{N} ]/gu, '').trim(); continue; }
    const m = /^- \*\*(.+?)\*\*/.exec(line);
    if (m) out.push({ group, title: m[1].trim() });
  }
  return out;
}

/** "a, b and c" from a list of counted groups. */
function joinList(parts) {
  if (parts.length <= 1) return parts[0] || '';
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

/**
 * The release notes of a stable version, from its CHANGELOG.md section.
 * @param {{ tag: string, changelog: string }} o
 * @returns {{ ok: true, notes: string } | { ok: false, error: string }}
 */
export function stableNotes(o) {
  const tag = String(o.tag || '');
  const version = tag.replace(/^v/, '');
  const section = versionSection(o.changelog, tag);
  const items = headlines(section);
  if (!section) return { ok: false, error: `CHANGELOG.md has no section for ${tag}: a stable release needs its changelog section` };
  if (!items.length) return { ok: false, error: `CHANGELOG.md section for ${tag} has no entries: a stable release needs something to announce` };
  const counts = [];
  for (const group of [...new Set(items.map((i) => i.group))]) {
    const n = items.filter((i) => i.group === group).length;
    const words = GROUP_WORDS[group] || [`${group.toLowerCase()}`, `${group.toLowerCase()}s`];
    counts.push(`${n} ${n === 1 ? words[0] : words[1]}`);
  }
  const intro = `Xenon ${version} is out, with ${joinList(counts)}.`;
  let body;
  if (section.length <= SHORT_SECTION_MAX) {
    body = section;
  } else {
    const groups = [];
    for (const group of [...new Set(items.map((i) => i.group))]) {
      const lines = items.filter((i) => i.group === group).map((i) => `- **${i.title}**`);
      groups.push(`### ${group}\n\n${lines.join('\n')}`);
    }
    body = groups.join('\n\n');
  }
  return { ok: true, notes: [intro, '', body, '', 'The full list is in CHANGELOG.md.', ''].join('\n') };
}

function main(argv) {
  const tag = String(argv[2] || '');
  if (!STABLE_TAG.test(tag)) {
    console.error('usage: node tools/release/notes.mjs <stable tag, e.g. v5.3.2>');
    return 1;
  }
  const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  const result = stableNotes({ tag, changelog });
  if (!result.ok) {
    console.error(`FATAL: ${result.error}`);
    return 1;
  }
  process.stdout.write(result.notes);
  return 0;
}

if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv));
}

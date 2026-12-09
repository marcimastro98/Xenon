// tools/release/notes.mjs: the GitHub notes of a stable release, from CHANGELOG.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { versionSection, headlines, stableNotes } from '../../tools/release/notes.mjs';

const CHANGELOG = [
  '# Changelog', '', 'All notable changes to Xenon are documented here.', '',
  '## [Unreleased]', '',
  '### ✨ Added', '- **Not out yet.** Text.', '',
  '## [v5.3.2] - 09-12-2026', '',
  '### ✨ Added',
  '- **A package can now hold everything.** Besides a theme, a wallpaper...',
  '- **Widgets see the calendars you subscribed to.** A widget allowed to read your calendar...',
  '',
  '### 🐛 Fixed',
  '- **The Twitch chat keeps scrolling.** Once the chat had filled its card...',
  '',
  '## [v5.3.1] - 29-11-2026', '',
  '### 🐛 Fixed', '- **Older thing.** Text.', '',
].join('\n');

// A long section, like the real v5.3.2 one: condensed, never printed in full.
const LONG_CHANGELOG = [
  '# Changelog', '',
  '## [v5.3.2] - 09-12-2026', '',
  '### ✨ Added',
  ...Array.from({ length: 20 }, (_, i) => `- **Feature ${i + 1}.** ${'A long description that keeps going. '.repeat(12)}`),
  '',
  '### 🐛 Fixed',
  ...Array.from({ length: 10 }, (_, i) => `- **Fix ${i + 1}.** ${'A long description that keeps going. '.repeat(12)}`),
  '',
  '## [v5.3.1] - 29-11-2026', '',
  '### 🐛 Fixed', '- **Older thing.** Text.', '',
].join('\n');

test('release notes: the version section stops at the next version', () => {
  const section = versionSection(CHANGELOG, 'v5.3.2');
  assert.match(section, /^### ✨ Added/);
  assert.doesNotMatch(section, /Older thing|Unreleased|Not out yet/);
  assert.equal(versionSection(CHANGELOG, 'v9.9.9'), '');
  assert.equal(versionSection(CHANGELOG.replace(/\n/g, '\r\n'), 'v5.3.2'), section);
  assert.deepEqual(headlines(section), [
    { group: 'Added', title: 'A package can now hold everything.' },
    { group: 'Added', title: 'Widgets see the calendars you subscribed to.' },
    { group: 'Fixed', title: 'The Twitch chat keeps scrolling.' },
  ]);
});

test('release notes: a short section goes out as written', () => {
  const short = [
    '# Changelog', '', '## [v5.3.3] - 10-12-2026', '',
    '### 🐛 Fixed', '- **One small fix.** Text.', '',
    '## [v5.3.2] - 09-12-2026', '', '### Added', '- **Old.** Text.', '',
  ].join('\n');
  const result = stableNotes({ tag: 'v5.3.3', changelog: short });
  assert.equal(result.ok, true);
  assert.match(result.notes, /^Xenon 5\.3\.3 is out, with 1 fix\./);
  assert.match(result.notes, /One small fix\./);
  assert.match(result.notes, /The full list is in CHANGELOG\.md\./);
  assert.doesNotMatch(result.notes, /compare|Full Changelog/);
});

test('release notes: a long section is condensed to headlines', () => {
  const result = stableNotes({ tag: 'v5.3.2', changelog: LONG_CHANGELOG });
  assert.equal(result.ok, true);
  assert.match(result.notes, /^Xenon 5\.3\.2 is out, with 20 additions and 10 fixes\./);
  assert.match(result.notes, /### Added\n\n- \*\*Feature 1\.\*\*/);
  assert.match(result.notes, /- \*\*Feature 20\.\*\*\n\n### Fixed/);
  assert.match(result.notes, /- \*\*Fix 10\.\*\*/);
  assert.doesNotMatch(result.notes, /A long description|Older thing/);
  assert.match(result.notes, /The full list is in CHANGELOG\.md\./);
});

test('release notes: a missing section or a section without entries fails', () => {
  const missing = stableNotes({ tag: 'v9.9.9', changelog: CHANGELOG });
  assert.equal(missing.ok, false);
  assert.match(missing.error, /no section for v9\.9\.9/);
  const empty = [
    '# Changelog', '', '## [v5.3.2] - 09-12-2026', '',
    'Nothing here yet, just a paragraph and no entries.', '',
    '## [v5.3.1] - 29-11-2026', '', '### Fixed', '- **Old.** Text.', '',
  ].join('\n');
  const noEntries = stableNotes({ tag: 'v5.3.2', changelog: empty });
  assert.equal(noEntries.ok, false);
  assert.match(noEntries.error, /no entries/);
});

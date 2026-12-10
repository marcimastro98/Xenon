// tools/beta: the next beta tag, its GitHub notes and its Discord post.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseArgs, coreFromBranch, nextBetaTag, latestStable, unreleasedSection, headlines,
  planBeta, releaseNotes, discordPayload, isDiscordWebhook, releaseUrl,
  stableInChangelog, switchIsOut, setupLinks, SETUPS, engineChecks, ciVerdict,
} from '../../tools/beta/lib.mjs';
import { readFileSync as readBetaFile } from 'node:fs';

const CHANGELOG = [
  '# Changelog', '', 'Intro.', '',
  '## [Unreleased]', '',
  '### ✨ Added',
  '- **Widgets see the calendars you subscribed to.** A widget allowed to read your calendar...',
  '', '### 🐛 Fixed',
  '- **The Twitch chat keeps scrolling.** Once the chat had filled its card...',
  '  continued line, not an entry',
  '',
  '## [v5.3.1] - 29-11-2026', '',
  '### 🐛 Fixed', '- **Older thing.** Text.', '',
].join('\n');

const TAGS = ['v5.2.0', 'v5.3.0', 'v5.3.1', 'v5.3.2-beta.1', 'v5.3.2-beta.9', 'v5.3.2-beta.10', 'v5.4.0-beta.3'];

test('beta: the command line is read strictly', () => {
  assert.deepEqual(parseArgs([]), { core: '', yes: false, skipTests: false });
  assert.deepEqual(parseArgs(['--core', 'v5.3.2', '--yes', '--skip-tests']), { core: '5.3.2', yes: true, skipTests: true });
  assert.deepEqual(parseArgs(['-h']), { help: true });
  assert.match(parseArgs(['--core', '5.3']).error, /--core needs/);
  assert.match(parseArgs(['--core']).error, /--core needs/);
  assert.match(parseArgs(['--push']).error, /unknown argument: --push/);
});

test('beta: the version comes from a branch named after it', () => {
  assert.equal(coreFromBranch('v5.3.2'), '5.3.2');
  assert.equal(coreFromBranch('5.3.2'), '5.3.2');
  assert.equal(coreFromBranch('main'), '');
  assert.equal(coreFromBranch('v5.3.2-fix'), '');
});

test('beta: the next number follows every beta of that version, by number not text', () => {
  assert.equal(nextBetaTag('5.3.2', TAGS), 'v5.3.2-beta.11');
  assert.equal(nextBetaTag('5.4.0', TAGS), 'v5.4.0-beta.4');
  assert.equal(nextBetaTag('5.5.0', TAGS), 'v5.5.0-beta.1');
  assert.equal(nextBetaTag('5.3.2', ['v5.3.2-rc.4', 'v5.3.20-beta.7']), 'v5.3.2-beta.1');
});

test('beta: the last stable release ignores betas', () => {
  assert.equal(latestStable(TAGS), 'v5.3.1');
  assert.equal(latestStable(['v5.10.0', 'v5.9.9']), 'v5.10.0');
  assert.equal(latestStable(['v6.0.0-beta.1']), '');
});

test('beta: the changelog gives the [Unreleased] text and its headlines', () => {
  const section = unreleasedSection(CHANGELOG);
  assert.match(section, /^### ✨ Added/);
  assert.doesNotMatch(section, /Older thing|v5\.3\.1/);
  assert.equal(unreleasedSection(CHANGELOG.replace(/\n/g, '\r\n')), section.replace(/\n/g, '\n'));
  assert.deepEqual(headlines(section), [
    { group: 'Added', title: 'Widgets see the calendars you subscribed to.' },
    { group: 'Fixed', title: 'The Twitch chat keeps scrolling.' },
  ]);
  assert.equal(unreleasedSection('# Changelog\n\n## [v1.0.0]\n- x'), '');
});

test('beta: the plan refuses what would make a wrong beta', () => {
  const ok = planBeta({ branch: 'v5.3.2', tags: TAGS, changelog: CHANGELOG });
  assert.deepEqual(ok, { ok: true, core: '5.3.2', tag: 'v5.3.2-beta.11', version: '5.3.2-beta.11', since: 'v5.3.1', count: 2 });
  assert.equal(planBeta({ branch: 'main', core: '5.4.0', tags: TAGS, changelog: CHANGELOG }).tag, 'v5.4.0-beta.4');
  assert.match(planBeta({ branch: 'main', tags: TAGS, changelog: CHANGELOG }).error, /not named after a version/);
  assert.match(planBeta({ branch: 'v5.3.1', tags: TAGS, changelog: CHANGELOG }).error, /not newer than the last release v5\.3\.1/);
  assert.match(planBeta({ branch: 'v5.3.2', tags: TAGS, changelog: '## [Unreleased]\n\n## [v5.3.1]' }).error, /nothing under \[Unreleased\]/);
});

test('beta: the GitHub notes say how to get it and carry the changelog', () => {
  const notes = releaseNotes({ tag: 'v5.3.2-beta.1', changelog: CHANGELOG });
  assert.match(notes, /Get beta versions/);
  assert.match(notes, /## What's new since v5\.3\.1/);
  assert.match(notes, /Widgets see the calendars you subscribed to/);
  assert.doesNotMatch(notes, /Older thing/);
  assert.doesNotMatch(notes, /—/, 'no em dashes');
});

test('beta: joining is a setup until a stable Xenon with the switch is out, then the switch', () => {
  assert.equal(stableInChangelog(CHANGELOG), 'v5.3.1');
  assert.equal(switchIsOut('v5.3.1'), false);
  assert.equal(switchIsOut('v5.3.2'), true);
  assert.equal(switchIsOut('v5.10.0'), true);
  assert.equal(switchIsOut(''), false);
  assert.equal(switchIsOut('v5.3.2-beta.4'), false, 'a beta is not the stable people have');

  const before = releaseNotes({ tag: 'v5.3.2-beta.1', changelog: CHANGELOG });
  assert.match(before, /\*\*First time\?\*\* To start, install the setup for your system over your Xenon: \[Windows\]\(https:\/\/github\.com\/marcimastro98\/Xenon\/releases\/download\/v5\.3\.2-beta\.1\/Xenon-Setup-x64\.exe\)/);
  assert.doesNotMatch(before, /turn on "Get beta versions"/);

  const later = CHANGELOG.replace('## [v5.3.1] - 29-11-2026', '## [v5.3.2] - 15-12-2026');
  const after = releaseNotes({ tag: 'v5.3.3-beta.1', changelog: later });
  assert.match(after, /\*\*First time\?\*\* In Xenon open Settings, General and turn on "Get beta versions"/);
  assert.match(after, /Or install the setup for your system over your Xenon: \[Windows\]/);
  assert.match(discordPayload({ tag: 'v5.3.3-beta.1', changelog: later }).embeds[0].description, /turn on "Get beta versions"/);
});

test('beta: the setup links point at this beta, and only at files the release carries', () => {
  const all = setupLinks('v5.3.2-beta.1');
  assert.equal(all.split(' · ').length, SETUPS.length);
  assert.match(all, /^\[Windows\]\(https:\/\/github\.com\/marcimastro98\/Xenon\/releases\/download\/v5\.3\.2-beta\.1\/Xenon-Setup-x64\.exe\) · \[macOS\]/);
  assert.equal(setupLinks('v1.0.0-beta.1', 'o/r', ['Xenon-Setup-x64.exe', 'SHA256SUMS']), '[Windows](https://github.com/o/r/releases/download/v1.0.0-beta.1/Xenon-Setup-x64.exe)');
  assert.equal(setupLinks('v1.0.0-beta.1', 'o/r', []), '');
  assert.match(releaseNotes({ tag: 'v5.3.2-beta.1', changelog: CHANGELOG, present: [] }), /install the setup for your system from the release page over your Xenon/);
});

test('beta: the Discord post pings the Beta role and nothing else', () => {
  const p = discordPayload({ tag: 'v5.3.2-beta.1', changelog: CHANGELOG, roleId: '123456789012345678' });
  assert.match(p.content, /^<@&123456789012345678> Xenon 5\.3\.2-beta\.1 /);
  assert.deepEqual(p.allowed_mentions, { parse: [], roles: ['123456789012345678'] });
  assert.equal(p.embeds[0].url, releaseUrl('v5.3.2-beta.1'));
  assert.match(p.embeds[0].description, /• Widgets see the calendars you subscribed to\./);
  assert.doesNotMatch(JSON.stringify(p), /—/, 'no em dashes');

  const noRole = discordPayload({ tag: 'v5.3.2-beta.1', changelog: CHANGELOG, roleId: '@everyone' });
  assert.doesNotMatch(noRole.content, /<@/);
  assert.deepEqual(noRole.allowed_mentions, { parse: [], roles: [] });
});

test('beta: a long changelog is cut to fit Discord, with the rest pointed at', () => {
  const many = Array.from({ length: 200 }, (_, i) => `- **Change number ${i} with a fairly long headline to fill the space.** Body.`);
  const big = ['## [Unreleased]', '', '### ✨ Changed', ...many, '', '## [v5.3.1]'].join('\n');
  const d = discordPayload({ tag: 'v5.3.2-beta.1', changelog: big }).embeds[0].description;
  assert.ok(d.length <= 3900, `description is ${d.length}`);
  assert.match(d, /…and \d+ more on the release page\.$/);
});

test('beta: only a Discord webhook URL may receive the post', () => {
  assert.equal(isDiscordWebhook('https://discord.com/api/webhooks/123456789012345678/fake-token-for-the-tests_0123'), true);
  assert.equal(isDiscordWebhook('https://discordapp.com/api/webhooks/123456789012345678/another-fake-token-for-tests'), true);
  assert.equal(isDiscordWebhook('http://discord.com/api/webhooks/123456789012345678/fake-token-over-plain-http'), false);
  assert.equal(isDiscordWebhook('https://evil.example/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz'), false);
  assert.equal(isDiscordWebhook(''), false);
});

test('beta: the engine checks are the ones CI runs, each with its own log', () => {
  const ci = readBetaFile(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const checks = engineChecks('/tmp/x');
  assert.equal(checks.length, 3);
  for (const args of checks) {
    assert.ok(ci.includes(`node ${args[0]}`), args[0] + ' is a step of ci.yml');
    assert.match(args.at(-1), /^\/tmp\/x\/\w+\.log$/);
  }
  assert.equal(new Set(checks.map((a) => a.at(-1))).size, 3);
});

test('beta: only the newest CI run of the commit decides, and only success is green', () => {
  assert.deepEqual(ciVerdict([]), { state: 'none' });
  assert.deepEqual(ciVerdict(null), { state: 'none' });
  assert.deepEqual(ciVerdict([{ databaseId: 7, status: 'in_progress', conclusion: '' }]), { state: 'running', id: 7 });
  assert.equal(ciVerdict([{ databaseId: 8, status: 'completed', conclusion: 'success' }, { databaseId: 7, status: 'completed', conclusion: 'failure' }]).state, 'green');
  for (const conclusion of ['failure', 'cancelled', 'timed_out', 'skipped', '']) {
    assert.equal(ciVerdict([{ databaseId: 9, status: 'completed', conclusion }]).state, 'red', conclusion);
  }
});

test('beta: no tag is made before the tests, the engine checks and a green CI', () => {
  const cli = readBetaFile(new URL('../../tools/beta/cli.mjs', import.meta.url), 'utf8');
  const at = (s) => { const i = cli.indexOf(s); assert.ok(i > 0, s); return i; };
  const tag = at("git('tag', '-a'");
  assert.ok(at('npmTest()') < tag && at('engineChecksPass()') < tag && at('await ciGreen(head)') < tag);
  assert.ok(at("refs/heads/${p.branch}`])) fail(`the push of ${p.branch} failed: nothing was stamped") < at('await ciGreen(head)'));
});

test('beta: the wait for CI lasts until the run has ended', () => {
  // gh run watch came back while the run was still going (10 Dec 2026), and the beta
  // stopped as if CI were red. The wait polls the run's state until it is no longer running.
  const cli = readBetaFile(new URL('../../tools/beta/cli.mjs', import.meta.url), 'utf8');
  const wait = cli.slice(cli.indexOf('async function ciGreen'), cli.indexOf('function plan('));
  assert.doesNotMatch(wait, /'run', 'watch'/);
  assert.match(wait, /while \(v\.state === 'running' && Date\.now\(\) < end\)/);
});

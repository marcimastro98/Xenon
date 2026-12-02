// The pure half of the beta tools (cli.mjs, notes.mjs, announce.mjs), tested in
// server/test/beta-tool.test.mjs. A beta is a GitHub prerelease tagged vX.Y.Z-beta.N:
// release.yml publishes it, and only the installs on the beta track see it.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
/** @type {{ compare: (a: string, b: string) => number | null, isPrerelease: (v: string) => boolean }} */
const releaseOrder = require('../../packages/core/src/release-order.js');

export const DEFAULT_REPO = 'marcimastro98/Xenon';
const CORE = /^\d+\.\d+\.\d+$/;
const ROLE_ID = /^\d{17,20}$/;
// Discord's limit for an embed description is 4096; this leaves room for the tail.
const DESCRIPTION_MAX = 3900;
// The first stable Xenon with the "Get beta versions" switch. Before it is out, a
// tester joins by installing a beta setup; from then on, by turning the switch on.
export const FIRST_STABLE_WITH_SWITCH = '5.3.2';
// The setups every release carries under the same name (release.yml), so a link to
// one of them in a beta's notes is a direct download of that beta.
export const SETUPS = Object.freeze([
  { label: 'Windows', file: 'Xenon-Setup-x64.exe' },
  { label: 'macOS', file: 'Xenon-macOS-universal.dmg' },
  { label: 'Linux AppImage', file: 'Xenon-Linux-x86_64.AppImage' },
  { label: 'Linux .deb', file: 'Xenon-Linux-x86_64.deb' },
  { label: 'Linux .rpm', file: 'Xenon-Linux-x86_64.rpm' },
]);

/**
 * The command line of cli.mjs, read strictly: an unknown flag stops the tool.
 * @param {string[]} argv
 * @returns {{ help: true } | { error: string } | { core: string, yes: boolean, skipTests: boolean }}
 */
export function parseArgs(argv) {
  const out = { core: '', yes: false, skipTests: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') return { help: true };
    if (a === '--yes') { out.yes = true; continue; }
    if (a === '--skip-tests') { out.skipTests = true; continue; }
    if (a !== '--core') return { error: 'unknown argument: ' + a };
    const v = String(argv[i + 1] || '').replace(/^v/i, '');
    if (!CORE.test(v)) return { error: '--core needs a version like 5.3.2' };
    out.core = v;
    i++;
  }
  return out;
}

/** The version a branch named after it stands for: v5.3.2 -> 5.3.2. */
export function coreFromBranch(branch) {
  const m = /^v?(\d+\.\d+\.\d+)$/.exec(String(branch || '').trim());
  return m ? m[1] : '';
}

/** The N of a vX.Y.Z-beta.N tag of that version, or 0 when the tag is something else. */
function betaNumber(tag, core) {
  const m = /^v(\d+\.\d+\.\d+)-beta\.(\d{1,4})$/.exec(String(tag || '').trim());
  return m && m[1] === core ? Number(m[2]) : 0;
}

/** The next beta tag of a version, after every beta already tagged. */
export function nextBetaTag(core, tags) {
  const last = (tags || []).reduce((n, t) => Math.max(n, betaNumber(t, core)), 0);
  return `v${core}-beta.${last + 1}`;
}

/** The newest stable tag (no prerelease), or '' when there is none. */
export function latestStable(tags) {
  let best = '';
  for (const t of tags || []) {
    const v = String(t || '').trim();
    if (!/^v\d+\.\d+\.\d+$/.test(v)) continue;
    if (!best || releaseOrder.compare(v.slice(1), best.slice(1)) === 1) best = v;
  }
  return best;
}

/** The text of the [Unreleased] section of CHANGELOG.md, without its heading. */
export function unreleasedSection(changelog) {
  const text = String(changelog || '').replace(/\r\n/g, '\n');
  const start = text.search(/^## \[Unreleased\][^\n]*$/m);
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

/**
 * What a beta needs before it is tagged, from what git and the changelog say.
 * @param {{ branch: string, core?: string, tags: string[], changelog: string }} o
 * @returns {{ ok: true, core: string, tag: string, version: string, since: string, count: number } | { ok: false, error: string }}
 */
export function planBeta(o) {
  const core = o.core || coreFromBranch(o.branch);
  if (!core) return { ok: false, error: `the branch "${o.branch}" is not named after a version: pass --core 5.3.2` };
  const since = latestStable(o.tags);
  if (since && releaseOrder.compare(core, since.slice(1)) !== 1) {
    return { ok: false, error: `${core} is not newer than the last release ${since}: a beta leads to a version not out yet` };
  }
  const count = headlines(unreleasedSection(o.changelog)).length;
  if (!count) return { ok: false, error: 'CHANGELOG.md has nothing under [Unreleased]: a beta needs something to try' };
  const tag = nextBetaTag(core, o.tags);
  return { ok: true, core, tag, version: tag.slice(1), since, count };
}

/** The page of a release on GitHub. */
export const releaseUrl = (tag, repo = DEFAULT_REPO) => `https://github.com/${repo}/releases/tag/${tag}`;

/** The newest stable release the changelog names ("## [v5.3.1] - ..."), or ''. */
export function stableInChangelog(changelog) {
  const m = /^## \[(v\d+\.\d+\.\d+)\]/m.exec(String(changelog || ''));
  return m ? m[1] : '';
}

/** True once a stable Xenon with the beta switch is out: joining is then a switch, not a setup. */
export function switchIsOut(stableTag) {
  const v = String(stableTag || '').replace(/^v/, '');
  return /^\d+\.\d+\.\d+$/.test(v) && (releaseOrder.compare(v, FIRST_STABLE_WITH_SWITCH) ?? -1) >= 0;
}

/**
 * Direct download links to this beta's setups, as Markdown: "[Windows](...) · [macOS](...)".
 * Only the files in `present` when it is given (what the release really carries).
 * @param {string} tag @param {string} [repo] @param {string[]} [present]
 */
export function setupLinks(tag, repo = DEFAULT_REPO, present) {
  return SETUPS
    .filter((s) => !present || present.includes(s.file))
    .map((s) => `[${s.label}](https://github.com/${repo}/releases/download/${tag}/${s.file})`)
    .join(' · ');
}

/** How a first-time tester gets in, true for the stable Xenon people have today. */
function joinLine(o) {
  const links = setupLinks(o.tag, o.repo, o.present);
  const where = links ? `install the setup for your system over your Xenon: ${links}` : 'install the setup for your system from the release page over your Xenon';
  if (switchIsOut(stableInChangelog(o.changelog))) {
    return `**First time?** In Xenon open Settings, General and turn on "Get beta versions": this beta then arrives like any update. Or ${where}.`;
  }
  return `**First time?** To start, ${where}. Your settings, widgets and data stay, and from then on every beta arrives by itself.`;
}

/**
 * The GitHub release body of a beta: how to get it, then the changelog since the last stable.
 * @param {{ tag: string, changelog: string, repo?: string, present?: string[] }} o
 */
export function releaseNotes(o) {
  const since = stableInChangelog(o.changelog);
  const section = unreleasedSection(o.changelog);
  return [
    `This is a beta of the next Xenon: a test version for the people who signed up to try things first. It can have bugs.`,
    '',
    `**Already on a beta?** Xenon finds this one by itself, like any update.`,
    joinLine(o),
    `**Back to stable:** Settings, General, turn off "Get beta versions". You keep this beta until the next stable version, which then installs like any update.`,
    '',
    `Found a bug? Tell us in #beta-testers on the Xenon Discord.`,
    '',
    `## What's new${since ? ` since ${since}` : ''}`,
    '',
    section || 'Fixes and small changes.',
    '',
  ].join('\n');
}

/** Each headline as one line, cut to `room` characters with the rest pointed at. */
function headlineList(items, room) {
  const lines = [];
  let used = 0;
  for (let i = 0; i < items.length; i++) {
    const line = '• ' + items[i].title;
    const tail = `…and ${items.length - i} more on the release page.`;
    if (used + line.length + 1 + tail.length > room) { lines.push(tail); break; }
    lines.push(line);
    used += line.length + 1;
  }
  return lines.join('\n');
}

/**
 * The Discord webhook message for #beta-testers. The role ping is allowed for
 * that one role only: the notes are the changelog, and a stray @everyone in it
 * must never ping anyone.
 * @param {{ tag: string, changelog: string, roleId?: string, repo?: string, present?: string[] }} o
 */
export function discordPayload(o) {
  const version = o.tag.replace(/^v/, '');
  const role = ROLE_ID.test(String(o.roleId || '')) ? String(o.roleId) : '';
  const items = headlines(unreleasedSection(o.changelog));
  const head = [
    `**Already on a beta?** Sit back, Xenon finds it by itself.`,
    joinLine(o),
    '',
    `**What's in it**`,
  ].join('\n');
  const list = items.length ? headlineList(items, DESCRIPTION_MAX - head.length - 1) : 'Fixes and small changes.';
  const description = `${head}\n${list}`;
  return {
    username: 'Xenon Beta',
    content: `${role ? `<@&${role}> ` : ''}Xenon ${version} just landed. Fresh build, still warm.`,
    embeds: [{
      title: `Xenon ${version}`,
      url: releaseUrl(o.tag, o.repo),
      description,
      color: 0x7c8cff,
      footer: { text: 'Found a bug? Tell us right here. Done testing? Settings, General, Get beta versions.' },
    }],
    allowed_mentions: { parse: [], roles: role ? [role] : [] },
  };
}

/**
 * The checks CI runs on a real engine besides npm test (ci.yml), as node argv. npm test
 * alone let v5.3.2-beta.1 out with CI red: these start a copy of server/ alone.
 * @param {string} dir where their logs go
 * @returns {string[][]}
 */
export function engineChecks(dir) {
  const log = (name) => `${dir}/${name}.log`;
  return [
    ['tools/ci/boot-check.mjs', log('boot')],
    ['tools/ci/settings-save-check.mjs', '--list', log('save')],
    ['tools/ci/ai-chat-check.mjs', '--list', log('chat')],
  ];
}

/**
 * What CI says of one commit, from `gh run list --workflow ci.yml --commit <sha> --json
 * databaseId,status,conclusion` (newest first). Only the newest run counts: a push re-run
 * replaces the older one.
 * @param {{ databaseId: number, status: string, conclusion: string }[]} runs
 * @returns {{ state: 'none' } | { state: 'running' | 'green' | 'red', id: number, conclusion?: string }}
 */
export function ciVerdict(runs) {
  const run = Array.isArray(runs) ? runs[0] : null;
  if (!run || !Number.isInteger(run.databaseId)) return { state: 'none' };
  if (run.status !== 'completed') return { state: 'running', id: run.databaseId };
  return { state: run.conclusion === 'success' ? 'green' : 'red', id: run.databaseId, conclusion: run.conclusion };
}

/** A Discord webhook URL, and nothing else, may receive the post. */
export function isDiscordWebhook(url) {
  return /^https:\/\/(?:discord|discordapp)\.com\/api\/webhooks\/\d{17,20}\/[\w-]{20,}$/.test(String(url || ''));
}

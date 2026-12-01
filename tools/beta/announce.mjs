#!/usr/bin/env node
// Tells #beta-testers on Discord that a beta is out, tagging the Beta role.
//   DISCORD_BETA_WEBHOOK=<url> DISCORD_BETA_ROLE_ID=<id> node tools/beta/announce.mjs v5.3.2-beta.1 [assets-dir]
// release.yml runs it once, when the beta is first published. The webhook URL is a
// secret (anyone holding it can post in the channel): it comes from the environment
// only and is never printed, not even in an error.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { filesIn } from './files-in.mjs';
import { discordPayload, isDiscordWebhook } from './lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tag = String(process.argv[2] || '');
if (!/^v\d+\.\d+\.\d+-[0-9A-Za-z.]+$/.test(tag)) {
  console.error('usage: node tools/beta/announce.mjs <beta tag, e.g. v5.3.2-beta.1>');
  process.exit(1);
}

const webhook = process.env.DISCORD_BETA_WEBHOOK || '';
if (!webhook) {
  // The beta is already out; a missing secret only means nobody was told.
  console.log('::warning::DISCORD_BETA_WEBHOOK is not set: the beta is published, but #beta-testers was not told.');
  process.exit(0);
}
if (!isDiscordWebhook(webhook)) {
  console.error('::error::DISCORD_BETA_WEBHOOK is not a Discord webhook URL: nothing was posted.');
  process.exit(1);
}

const payload = discordPayload({
  tag,
  changelog: fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'),
  roleId: process.env.DISCORD_BETA_ROLE_ID || '',
  repo: process.env.GITHUB_REPOSITORY || undefined,
  present: filesIn(process.argv[3]),
});
if (!payload.allowed_mentions.roles.length) {
  console.log('::warning::DISCORD_BETA_ROLE_ID is not set or not a role id: the post tags nobody.');
}

try {
  const res = await fetch(webhook + '?wait=true', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'XenonRelease' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error('Discord answered ' + res.status);
  console.log(`Posted ${tag} to #beta-testers.`);
} catch (e) {
  const why = String(e?.message || e).split(webhook).join('<webhook>');
  console.error(`::error::The beta is published, but the Discord post failed (${why}). Post it by hand: DISCORD_BETA_WEBHOOK=... node tools/beta/announce.mjs ${tag}`);
  process.exit(1);
}

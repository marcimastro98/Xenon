#!/usr/bin/env node
// Tells the maintainer on Discord that a release waits for his Approve of the Windows signing
// (the windows-signing environment), with the link to the run.
//   DISCORD_RELEASE_WEBHOOK=<url> DISCORD_OWNER_ID=<user id> node tools/github/signing-ping.mjs <tag> <run url>
// release.yml runs it when the signing job starts waiting. It never fails the release: a missing
// or broken webhook only warns, since the run still waits on GitHub. The webhook URL is a secret
// (anyone holding it can post in the channel): it comes from the environment only and is never
// printed, not even in an error.
import { fileURLToPath } from 'node:url';
import { isDiscordWebhook } from '../beta/lib.mjs';

const USER_ID = /^\d{17,20}$/;

// The message, mentioning only the maintainer (allowed_mentions), so the phone rings for it
// and no @everyone or role in the text can ever ping anyone else.
export function signingPayload({ tag, runUrl, userId }) {
  const who = USER_ID.test(String(userId || '')) ? `<@${userId}> ` : '';
  return {
    content: `${who}The Windows signing for ${tag} is waiting for your Approve: ${runUrl}`,
    allowed_mentions: { parse: [], users: who ? [String(userId)] : [] },
  };
}

async function main() {
  const [tag = '', runUrl = ''] = process.argv.slice(2);
  if (!/^[\w./-]{1,80}$/.test(tag) || !/^https:\/\/github\.com\//.test(runUrl)) {
    // Never a red run for a message: the signing still waits on GitHub.
    console.log('::warning::usage: node tools/github/signing-ping.mjs <tag or branch> <https://github.com/... run url>; nothing was sent.');
    return;
  }
  const webhook = process.env.DISCORD_RELEASE_WEBHOOK || '';
  if (!isDiscordWebhook(webhook)) {
    console.log(`::warning::DISCORD_RELEASE_WEBHOOK is ${webhook ? 'not a Discord webhook URL' : 'not set'}: nobody was told that the signing waits.`);
    return;
  }
  const payload = signingPayload({ tag, runUrl, userId: process.env.DISCORD_OWNER_ID });
  if (!payload.allowed_mentions.users.length) {
    console.log('::warning::DISCORD_OWNER_ID is not set or not a user id: the message mentions nobody.');
  }
  try {
    const res = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'XenonRelease' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error('Discord answered ' + res.status);
    console.log(`Told the maintainer that ${tag} waits for the signing.`);
  } catch (e) {
    const why = String(e?.message || e).split(webhook).join('<webhook>');
    console.log(`::warning::The Discord message failed (${why}); the run still waits for the Approve on GitHub.`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();

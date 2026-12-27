// Discord widget: members of a voice channel with their avatar beside their
// name. Asked for on Discord (Nov 2026): "for the users that are active on a
// channel, show their Avatar with their name".
//
// The rule that matters most is the one a screenshot cannot show: voice pushes
// arrive several times a second while people talk, and rebuilding the chips on
// each one re-creates every <img>. That is what made the avatars in the
// notification feed blink before (paintNotifs). So the chips are built from who
// is there, and what they are doing is applied to the chips already on screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';
import { appStrings } from './i18n-source.mjs';

// A Windows checkout has CRLF: the patterns below cut on "\n".
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const W = read('../js/discord-widget/discord-widget.js');
const CSS = read('../components/DiscordWidget/DiscordWidget.css');
const LIGHT = read('../styles/themes-light.css');

function fn(name) {
  const at = W.indexOf('function ' + name + '(');
  assert.ok(at > 0, name + ' exists');
  return W.slice(at, W.indexOf('\n  }\n', at));
}

test('who is there decides the markup; speaking and muting do not', () => {
  const shape = fn('memberShape');
  assert.match(shape, /m\.id/);
  assert.match(shape, /m\.name/);
  assert.match(shape, /m\.avatar/);
  for (const live of ['speaking', 'mute', 'deaf', 'localMute']) {
    assert.ok(!shape.includes('m.' + live), `${live} must not rebuild the chips`);
  }
  const fill = fn('fillMembers');
  assert.match(fill, /if \(box\.dataset\.dcShape !== shape\)/);
  assert.match(fill, /syncMemberStates\(box, members\)/, 'an unchanged list only gets its state applied');
});

test('the Channels tab follows the same rule', () => {
  const at = W.indexOf('function paintChannels(');
  const body = W.slice(at, W.indexOf('const frag = document.createDocumentFragment();', at));
  assert.match(body, /membersFor\(c\)\.map\(m => memberShape\(m, false\)\)/);
  assert.doesNotMatch(body, /m\.speaking \? 's'/, 'speaking in the signature rebuilt the whole list on every push');
  assert.match(body, /syncMemberStates\(list, /);
});

test('the live state is classes on the chip, never new markup', () => {
  const apply = fn('applyMemberState');
  for (const cls of ['is-speaking', 'is-deaf', 'is-muted', 'is-local-muted']) {
    assert.match(apply, new RegExp(`classList\\.toggle\\('${cls}'`), cls);
  }
  assert.doesNotMatch(apply, /innerHTML|replaceChildren|appendChild/);
  // Deafened mutes too, but says more: one glyph, the stronger one.
  assert.match(apply, /toggle\('is-muted', !!m\.mute && !m\.deaf\)/);
});

test('an avatar that cannot load leaves the initial, never a broken image', () => {
  const av = fn('memberAvatar');
  assert.match(av, /'dc-av-initial'/);
  assert.match(av, /img\.addEventListener\('error'/);
  assert.match(av, /img\.remove\(\)/);
  assert.match(av, /avatarBad\.add\(picture\)/, 'and the CDN is not asked again on every rebuild');
  assert.match(av, /setAttribute\('aria-hidden', 'true'\)/, 'a screen reader reads the name once, not "G Giulia"');
  assert.match(av, /referrerPolicy = 'no-referrer'/);
});

test('the state glyph sits after the name, at a size that reads', () => {
  // On the 20px avatar an 8px badge could not be made out; Discord's own voice
  // list puts the glyph after the name.
  assert.match(fn('memberChip'), /chip\.append\(memberAvatar\(m, large\), el\('span', 'dc-member-name', m\.name \|\| '—'\), state\)/);
  assert.match(CSS, /\.dc-member-state svg \{ width: 12px; height: 12px;/);
  assert.match(CSS, /\.dc-member\.is-speaking \.dc-av \{ box-shadow: 0 0 0 2px #3bd678; \}/, "Discord's green ring");
  assert.doesNotMatch(CSS, /dc-member-dot/, 'the old dot is gone');
});

test('the faces of the call ask for a picture that stays sharp when large, the Channels tab does not', () => {
  assert.match(fn('memberAvatar'), /large \? String\(m\.avatar \|\| ''\)\.replace\('\?size=64', '\?size=256'\) : m\.avatar/);
  assert.match(fn('fillMembers'), /memberChip\(m, canAdjust\(m\), true\)/);
  const { avatarUrl } = createRequire(import.meta.url)('../discord/rpc-shapes.js');
  assert.match(avatarUrl({ id: '199737254929760257', avatar: 'a'.repeat(32) }), /\?size=64$/, 'the size the page replaces');
});

test('the level under a face follows Discord, and is empty when it is not known or muted for you', () => {
  assert.match(W, /level\.textContent = m\.volume == null \|\| m\.localMute \? '' : String\(m\.volume\)/);
  assert.match(fn('memberChip'), /if \(adjustable\) chip\.appendChild\(levelMark\(\)\)/, 'only where a tap changes it');
});

test('large faces are for every look and fit a third of a Xeneon Edge', () => {
  const big = /@container dcw \(\(min-height: (\d+)px\) and \(min-width: (\d+)px\)\) or \(min-height: (\d+)px\) \{/.exec(CSS);
  const short = /@container dcw \(min-width: (\d+)px\) and \(max-height: (\d+)px\) \{/.exec(CSS);
  assert.ok(big && short);
  assert.equal(Number(short[2]), Number(big[1]) - 1, 'one height decides between them');
  assert.ok(Number(big[2]) > 390, 'a phone column keeps the small faces');
  assert.ok(Number(big[3]) > 600, 'and gets the large ones only in a tile far taller than its usual one (544px)');
  assert.ok(Number(big[2]) <= 525, 'the narrowest room inside a third of the Edge (Retro, measured)');
  assert.match(CSS, /\.dc-wrap \{ container: dcw \/ size; \}/);
});

test('the strip and the Channels tab read on a light theme', () => {
  for (const sel of ['.dc-member.is-speaking', '.dc-member-state', '.dc-guild', '.dc-chan-count']) {
    assert.ok(LIGHT.includes(':root[data-appearance="light"] ' + sel), sel);
  }
});

test('the state named in the tooltip is translated in every language', () => {
  for (const lang of ['it', 'en', 'es', 'fr', 'de', 'pt', 'nl', 'ru', 'ko', 'ja', 'zh']) {
    for (const key of ['discord_w_member_muted', 'discord_w_member_deaf']) assert.ok(appStrings()[lang][key], lang + ' is missing ' + key);
  }
});

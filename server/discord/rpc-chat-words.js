'use strict';
// The words of a Discord message cut into plain pieces: text with its style, mention, link, emoji,
// spoiler, time. Nothing here is HTML: the page draws each piece as text (js/discord-widget/chat-words.js).

const MAX_TEXT = 4000;          // Discord's own limit for one message, with Nitro
const MAX_PARTS = 600;
const MAX_LABEL = 200;

// The tokens Discord leaves in the raw text, in one pass so none is read inside another; code first,
// since nothing inside it is a token.
const TOKEN = new RegExp([
  /```(?:[a-z0-9+#-]+\n)?([\s\S]*?)```/, /`([^`\n]+)`/, /\|\|([\s\S]+?)\|\|/,
  /<@!?(\d{5,25})>/, /<@&(\d{5,25})>/, /<(?:#|id:)(\w{5,25})>/, /<(a?):(\w{1,64}):(\d{5,25})>/, /<t:(-?\d{1,13})(?::[a-zA-Z])?>/,
  /\[([^\]\n]{1,200})\]\(<?(https?:\/\/[^\s<>)]{1,1000})>?\)/, /<?(https?:\/\/[^\s<>]{1,1000})>?/,
  /(\*\*|__|~~)/, /\\([*_~`|>#\\[\]()-])/,
].map((r) => r.source).join('|'), 'gi');
const MARK = 14;                // its group in TOKEN
const STYLE_OF = Object.freeze({ '**': 'bold', __: 'under', '~~': 'strike' });
// One word or phrase between single marks; a mark inside a name (snake_case, 2*3*4) is left alone.
const ITALIC = /(^|[\s("'])([*_])(\S(?:[^*_\n]*\S)?)\2(?=$|[\s)"'.,!?:;])/g;
const LINE_START = /^(#{1,3} |-# |> |>>> )/;

/** How often each paired mark may count: an odd one out stays on the page as it was typed. @param {string} src */
function pairs(src) {
  const left = { '**': 0, __: 0, '~~': 0 };
  for (const m of src.matchAll(TOKEN)) if (m[MARK]) left[m[MARK]] += 1;
  for (const k of Object.keys(left)) left[k] -= left[k] % 2;
  return left;
}

/**
 * The words of a message as a list of pieces.
 * @param {string} content
 * @param {{ users?: Map<string, string>, roles?: Map<string, string>, channelName?: (id: string) => string }} [names]
 */
function messageParts(content, { users = new Map(), roles = new Map(), channelName = () => '' } = {}) {
  const src = (typeof content === 'string' ? content : '').slice(0, MAX_TEXT).replace(/\*{3}/g, '**');
  /** @type {any[]} */
  const parts = [];
  const left = pairs(src);
  /** @type {Record<string, boolean>} */
  const on = {};
  let line = '';                 // 'head' | 'small' | 'quote' while such a line lasts
  let fresh = true;              // at the start of a line
  let cut = false;               // more pieces than the page is given
  const push = (type, value, more) => {
    if (!value) return;
    if (parts.length >= MAX_PARTS) { cut = true; return; }
    const style = [...Object.keys(on).filter((k) => on[k]), ...(line ? [line] : [])];
    const last = parts.at(-1);
    if (type === 'text' && !more && last?.type === 'text' && String(last.style || '') === String(style)) last.text += value;
    else parts.push({ type, text: value, ...(style.length ? { style } : {}), ...more });
    fresh = false;
  };
  const italics = (words) => {
    let from = 0;
    for (const m of words.matchAll(ITALIC)) {
      push('text', words.slice(from, m.index) + m[1]);
      on.italic = true; push('text', m[3]); on.italic = false;
      from = m.index + m[0].length;
    }
    push('text', words.slice(from));
  };
  const words = (chunk) => {
    chunk.split(/(?<=\n)/).forEach((piece) => {
      const start = fresh ? LINE_START.exec(piece) : null;
      if (start) line = start[1][0] === '#' ? 'head' : start[1][0] === '-' ? 'small' : 'quote';
      italics(start ? piece.slice(start[1].length) : piece);
      if (piece.endsWith('\n')) { line = ''; fresh = true; }
    });
  };
  let last = 0;
  for (const m of src.matchAll(TOKEN)) {
    words(src.slice(last, m.index));
    last = m.index + m[0].length;
    const [, block, code, spoiler, user, role, channel, animated, emoji, emojiId, stamp, label, target, link, mark, escaped] = m;
    if (block) push('block', block.replace(/^\n|\n$/g, ''));
    else if (code) push('code', code);
    else if (spoiler) push('spoiler', messageParts(spoiler, { users, roles, channelName }).map((p) => p.label || p.text).join(''));
    else if (user) push('mention', '@' + (users.get(user) || '…'));
    else if (role) push('mention', '@' + (roles.get(role) || '…'));
    else if (channel) push('mention', '#' + (channelName(channel) || '…'));
    else if (emoji) push('emoji', ':' + emoji + ':', { url: 'https://cdn.discordapp.com/emojis/' + emojiId + (animated ? '.gif' : '.png') + '?size=48' });
    else if (stamp) push('time', stamp);
    else if (target) push('link', target, { label: label.slice(0, MAX_LABEL) });
    else if (link) push('link', link);
    else if (mark && left[mark] > 0) { left[mark] -= 1; on[STYLE_OF[mark]] = !on[STYLE_OF[mark]]; }
    else if (mark || escaped) push('text', mark || escaped);
  }
  words(src.slice(last));
  if (cut) parts.push({ type: 'text', text: ' …' });
  return parts;
}

module.exports = { messageParts };

'use strict';
// What an approval card draws as the request it asks about, for the Claude Code, Codex and
// Antigravity tiles. A card shows exactly what it asks about, never rewritten: a cut command would
// show a harmless start while the rest ran unseen, so text longer than a card draws, with more
// lines than it draws, or padded with blank lines or long runs of spaces or tabs (they could push
// the rest out of sight) gets no card, and the agent asks in its own terminal.
// What the card draws as itself is a list, so the card reads as what runs: printable ASCII, line
// breaks and tabs, letters, digits, punctuation and symbols of any script, and up to two marks on a
// letter (an accent, as a Mac folder name spells it). Everything else is drawn as its code: other
// spaces, controls, formats, unassigned or private code points, piled-up marks, and what Unicode
// says renders as nothing (fillers, tag letters, selectors) or the blank braille cell.

const MAX_DETAIL = 800;
const MAX_LINES = 8;
const PADDING_RE = /\n[ \t]*\n|[ \t]{9,}|\t\t/;
const SHOWN_RE = /^[\x20-\x7e\n\t\p{L}\p{N}\p{P}\p{S}]$/u;
const BLANK_RE = /^[\p{Default_Ignorable_Code_Point}⠀]$/u;
const MARK_RE = /^\p{M}$/u;
const LETTER_RE = /^\p{L}$/u;
const MAX_MARKS = 2;

/** @param {string} c */
function codeOf(c) {
  const hex = (c.codePointAt(0) || 0).toString(16);
  return hex.length > 4 ? '\\u{' + hex + '}' : '\\u' + hex.padStart(4, '0');
}

/**
 * The text with everything off the list drawn as its code.
 * @param {string} text
 * @returns {string}
 */
function visible(text) {
  let out = '';
  let marks = -1;   // marks drawn on the letter before; -1 when the last thing drawn was no letter
  for (const c of text) {
    const mark = MARK_RE.test(c);
    const draw = !BLANK_RE.test(c) && (mark ? marks >= 0 && marks < MAX_MARKS : SHOWN_RE.test(c));
    out += draw ? c : codeOf(c);
    if (mark) marks = draw ? marks + 1 : -1;
    else marks = draw && LETTER_RE.test(c) ? 0 : -1;
  }
  return out;
}

/**
 * The text as a card draws it: '' when there is none, null when the card must not draw it.
 * @param {unknown} v
 * @param {number} [max]
 * @returns {string | null}
 */
function cardText(v, max = MAX_DETAIL) {
  if (typeof v !== 'string') return '';
  const text = v.trim();
  if (text.length > max || text.split('\n').length > MAX_LINES || PADDING_RE.test(text)) return null;
  const out = visible(text);
  return out.length > max ? null : out;
}

module.exports = { cardText, visible, MAX_DETAIL, MAX_LINES };

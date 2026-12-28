'use strict';
// Steam's own text files (.vdf, .acf): quoted keys, each with a quoted value or a block in braces. Keys come out in
// lower case, because Steam writes "apps" on one PC and "Apps" on another.

const TOKEN = /"((?:\\.|[^"\\])*)"|([{}])/g;

const block = () => Object.create(null);
const plain = (text) => text.replace(/\\(.)/g, '$1');

/** @param {string} text @returns {Record<string, any>} values as text, blocks as objects; a broken part is left out */
function parseVdf(text) {
  const root = block();
  const open = [root];
  let key = null;
  for (const [, quoted, brace] of String(text).matchAll(TOKEN)) {
    const here = open[open.length - 1];
    if (brace === '{') {
      const next = block();
      if (key !== null) here[key] = next;
      open.push(next);
      key = null;
    } else if (brace === '}') {
      if (open.length > 1) open.pop();
      key = null;
    } else if (key === null) key = plain(quoted).toLowerCase();
    else { here[key] = plain(quoted); key = null; }
  }
  return root;
}

/** The block or value under a chain of keys, or undefined. */
const under = (from, ...keys) => keys.reduce((at, k) => (at && typeof at === 'object' ? at[k] : undefined), from);

module.exports = { parseVdf, under };

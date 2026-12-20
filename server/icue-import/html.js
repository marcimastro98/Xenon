'use strict';
// Reading and rewriting an iCUE widget's index.html. iCUE requires a strict-XML head, so the
// tags read here (meta, script, link) are well formed; the body is only scanned for <script>.
// What changes: inline scripts move to files (the Xenon sandbox refuses inline code), the
// iCUE bridge is loaded first, and references to iCUE's shared `../common/` folder point at the
// copy shipped inside the package. Pure.

const { parseExpression, literalOf } = require('./expressions.js');

const SHARED_DIR = 'icue-common';
const INLINE_PREFIX = 'icue-inline-';
const ATTR_RE = /([A-Za-z_:][-\w:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const META_RE = /<meta\b([^>]*?)\/?>/gi;
const SCRIPT_RE = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
const HANDLER_RE = /<[A-Za-z][^>]*\son[a-z]+\s*=/gi;
const SHARED_REF_RE = /(\b(?:src|href)\s*=\s*["'])\.\.\/common\//g;
const OUTSIDE_REF_RE = /\b(?:src|href)\s*=\s*["'](\.\.\/[^"']*)["']/g;
const ENTITIES = Object.freeze({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', '#39': "'", '#34': '"' });

function decode(text) {
  return text.replace(/&(amp|quot|apos|lt|gt|#39|#34);/g, (_, e) => ENTITIES[e]);
}

function attrsOf(source) {
  const out = {};
  for (const m of source.matchAll(ATTR_RE)) out[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? '');
  return out;
}

// A label may be an expression (`tr('Text')`) or plain text (`Text Color`, as Corsair's own spec
// example writes it): what does not read as an expression is the text itself.
function labelOf(source) {
  const desc = parseExpression(source);
  return desc && 'unsupported' in desc ? { v: String(source).trim() } : desc;
}

function numberOf(source) {
  const v = literalOf(parseExpression(source));
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

/** Every `x-icue-property` meta, in document order, with its expressions parsed. */
function readProperties(html) {
  const props = [];
  for (const m of String(html).matchAll(META_RE)) {
    const a = attrsOf(m[1]);
    if (a.name !== 'x-icue-property' || !a.content || !a['data-type']) continue;
    props.push({
      name: a.content,
      type: a['data-type'],
      label: labelOf(a['data-label']),
      default: parseExpression(a['data-default']),
      values: parseExpression(a['data-values']),
      min: numberOf(a['data-min']),
      max: numberOf(a['data-max']),
      step: numberOf(a['data-step']),
      unit: labelOf(a['data-unit-label']),
      filters: parseExpression(a['data-filters']),
    });
  }
  return props;
}

/** The `x-icue-groups` list: [{ title, properties: [names] }], [] when absent or malformed. */
function readGroups(html) {
  for (const m of String(html).matchAll(SCRIPT_RE)) {
    const a = attrsOf(m[1]);
    if (a.id !== 'x-icue-groups') continue;
    try {
      const list = JSON.parse(m[2]);
      if (!Array.isArray(list)) return [];
      return list
        .filter((g) => g && Array.isArray(g.properties))
        .map((g) => ({ title: labelOf(g.title), properties: g.properties.map(String) }));
    } catch { return []; }
  }
  return [];
}

function isDataScript(attrs) {
  return /json/i.test(attrs.type || '');
}

/**
 * @param {string} html
 * @param {{ headScripts: string[] }} opts files loaded before anything else, in order
 * @returns {{ html: string, inline: Array<{ file: string, code: string }>, handlers: number,
 *   usesShared: boolean, outside: string[] }}
 */
function rewriteHtml(html, opts) {
  const inline = [];
  let out = String(html).replace(SCRIPT_RE, (whole, attrSrc, body) => {
    const attrs = attrsOf(attrSrc);
    if (attrs.src || isDataScript(attrs) || !body.trim()) return whole;
    const file = `${INLINE_PREFIX}${inline.length + 1}.js`;
    inline.push({ file, code: body });
    const type = attrs.type && /module/i.test(attrs.type) ? ' type="module"' : '';
    return `<script${type} src="${file}"></script>`;
  });
  const before = out;
  out = out.replace(SHARED_REF_RE, `$1${SHARED_DIR}/`);
  const usesShared = out !== before;
  const outside = [...out.matchAll(OUTSIDE_REF_RE)].map((m) => m[1]);
  const handlers = (out.match(HANDLER_RE) || []).length;
  const tags = opts.headScripts.map((src) => `<script src="${src}"></script>`).join('');
  const head = /<head\b[^>]*>/i.exec(out);
  if (head) out = out.slice(0, head.index + head[0].length) + tags + out.slice(head.index + head[0].length);
  else out = tags + out;
  return { html: out, inline, handlers, usesShared, outside };
}

module.exports = { SHARED_DIR, readProperties, readGroups, rewriteHtml };

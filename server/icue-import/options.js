'use strict';
// An iCUE widget's settings (`x-icue-property`) as Xenon widget options (manifest `options`,
// docs/WIDGET_SDK.md §4e-ter), so the user sets them in Xenon's own panel. Each property also
// goes into the bridge's config: its iCUE name and type, its default (an expression description,
// see expressions.js) and, when it became an option, which option and which iCUE key each
// choice stands for. A property with no matching option kind keeps its default; it is listed in
// `kept` so the import can say so. Pure.

const { literalOf } = require('./expressions.js');

const OPTION_ID_RE = /^[a-z][a-zA-Z0-9_-]{0,31}$/;
const MAX_OPTIONS = 32;
const MAX_CHOICES = 8;
// iCUE's translation codes against the two-letter codes of Xenon's languages.
const LANGS = Object.freeze({
  en: 'en', de: 'de', es: 'es', fr: 'fr', it: 'it', ja: 'ja', ko: 'ko', pt: 'pt', ru: 'ru', zh_CN: 'zh',
});

function translate(translations, icueLang, key) {
  const table = translations?.[icueLang]?.translation;
  return table && typeof table[key] === 'string' ? table[key] : '';
}

/** A label description as the option label: one text, or a text per language. */
function labelOf(desc, translations) {
  if (!desc) return '';
  if ('v' in desc) return typeof desc.v === 'string' ? desc.v.trim() : '';
  if (!desc.tr) return '';
  const out = {};
  for (const [icueLang, lang] of Object.entries(LANGS)) {
    const text = translate(translations, icueLang, desc.tr).trim();
    if (text) out[lang] = text;
  }
  if (!out.en) out.en = desc.tr;
  return out;
}

/** [{ key, label }] from a combobox or tab-buttons `data-values`, or null. */
function valuesOf(desc) {
  if (!desc || !Array.isArray(desc.arr)) return null;
  const out = [];
  for (const item of desc.arr) {
    if ('v' in item && typeof item.v === 'string') out.push({ key: item.v, label: { v: item.v } });
    else if (item.obj?.key && 'v' in item.obj.key) {
      out.push({ key: String(item.obj.key.v), label: item.obj.value || { v: String(item.obj.key.v) } });
    } else return null;
  }
  return out;
}

function optionFor(prop, optionId, translations) {
  const label = labelOf(prop.label, translations) || prop.name;
  if (prop.type === 'switch') {
    return { option: { id: optionId, kind: 'toggle', label, default: literalOf(prop.default) === true } };
  }
  if (prop.type !== 'combobox' && prop.type !== 'tab-buttons') return null;
  const values = valuesOf(prop.values);
  if (!values || values.length < 2 || values.length > MAX_CHOICES) return null;
  const choices = values.map((v, i) => ({ value: `c${i}`, label: labelOf(v.label, translations) || v.key }));
  const def = values.findIndex((v) => v.key === literalOf(prop.default));
  return {
    option: { id: optionId, kind: 'select', label, choices, default: `c${Math.max(def, 0)}` },
    keys: values.map((v) => v.key),
  };
}

/**
 * @typedef {{ name: string, type: string, label: object|null, default: object|null, values: object|null,
 *   min?: number, max?: number, step?: number }} IcueProperty  one `x-icue-property` (html.js)
 * @typedef {{ name: string, type: string, default: object|null, min?: number, option?: string,
 *   keys?: string[] }} BridgeProperty  what the frame's bridge gets for it
 */

/**
 * @param {IcueProperty[]} props readProperties() of the page
 * @param {Array<{ title: object|null, properties: string[] }>} groups readGroups() of the page
 * @param {object} translations the widget's translation.json
 */
function toOptions(props, groups, translations) {
  const options = [];
  const properties = [];
  const kept = [];
  const usedIds = new Set();
  const made = new Map();
  props.forEach((prop, i) => {
    /** @type {BridgeProperty} */
    const entry = { name: prop.name, type: prop.type, default: prop.default, ...(prop.min !== undefined ? { min: prop.min } : {}) };
    const id = OPTION_ID_RE.test(prop.name) && !usedIds.has(prop.name) ? prop.name : `p${i}`;
    const res = options.length < MAX_OPTIONS ? optionFor(prop, id, translations) : null;
    if (res) {
      usedIds.add(id);
      entry.option = id;
      if (res.keys) entry.keys = res.keys;
      made.set(prop.name, res.option);
    } else kept.push({ name: prop.name, type: prop.type });
    properties.push(entry);
  });
  groups.forEach((g, gi) => {
    const names = g.properties.filter((n) => made.has(n));
    if (!names.length) return;
    const gid = `group${gi}`;
    options.push({ id: gid, kind: 'group', label: labelOf(g.title, translations) || gid });
    for (const name of names) {
      const opt = made.get(name);
      options.push(opt.kind === 'toggle' ? { ...opt, group: gid } : opt);
      made.delete(name);
    }
  });
  for (const opt of made.values()) options.push(opt);
  return { options: options.slice(0, MAX_OPTIONS), properties, kept };
}

module.exports = { toOptions, labelOf, LANGS };

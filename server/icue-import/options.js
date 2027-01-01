'use strict';
// An iCUE widget's settings (`x-icue-property`) as Xenon widget options (manifest `options`,
// docs/WIDGET_SDK.md §4e-ter), so the user sets them in Xenon's own panel. Each property also
// goes into the bridge's config: its iCUE name and type, its default (an expression description,
// see expressions.js) and, when it became an option, which option and which iCUE key each
// choice stands for. A property with no matching option kind keeps its default; it is listed in
// `kept` so the import can say so. Pure.

const { literalOf } = require('./expressions.js');

const OPTION_ID_RE = /^[a-z][a-zA-Z0-9_-]{0,31}$/;
const MAX_OPTIONS = 48;
const MAX_CHOICES = 32;
// The first choice of a list whose iCUE default is worked out when the widget runs (the PC's
// 24-hour setting): the bridge then works it out the same way. In Xenon's languages.
const AUTOMATIC = Object.freeze({
  en: 'Automatic', it: 'Automatico', de: 'Automatisch', es: 'Automático', fr: 'Automatique', ja: '自動',
  ko: '자동', nl: 'Automatisch', pt: 'Automático', ru: 'Автоматически', zh: '自动',
});
// Xenon's own switch on every imported widget drawn at fixed sizes: the host gives the page the whole
// tile (js/custom-widget/canvas-fit.js, FILL_OPTION). Off: a design tuned to the exact slot breaks.
const FILL_OPTION = Object.freeze({
  id: 'xenon-fill', kind: 'toggle', default: false,
  label: Object.freeze({
    en: 'Fill the whole tile', it: 'Riempi tutto il riquadro', de: 'Ganze Kachel ausfüllen', es: 'Llenar todo el recuadro',
    fr: 'Remplir toute la tuile', ja: 'タイル全体に広げる', ko: '타일 전체 채우기', nl: 'Hele tegel vullen',
    pt: 'Preencher todo o bloco', ru: 'Заполнить всю плитку', zh: '填满整个磁贴',
  }),
});
const SENSOR_TYPES = Object.freeze(['temperature', 'load', 'fan', 'pump', 'power', 'voltage']);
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

// A list (combobox, tab-buttons; a switch whose default is worked out at run time): its keys,
// and an Automatic first choice when the default is not a plain value.
function listFor(prop, base, translations, values) {
  const auto = literalOf(prop.default) === undefined && prop.default !== null;
  if (!values || values.length < (auto ? 1 : 2) || values.length + (auto ? 1 : 0) > MAX_CHOICES) return null;
  const choices = values.map((v, i) => ({ value: `c${i}`, label: labelOf(v.label, translations) || v.key }));
  const def = values.findIndex((v) => v.key === literalOf(prop.default));
  return {
    option: {
      ...base, kind: 'select',
      choices: auto ? [{ value: 'auto', label: AUTOMATIC }, ...choices] : choices,
      default: auto ? 'auto' : `c${Math.max(def, 0)}`,
    },
    keys: values.map((v) => v.key),
  };
}

const unitOf = (prop) => (typeof prop.unit?.v === 'string' ? prop.unit.v.trim().slice(0, 8) : '');

// A color, a number or a text keeps a default worked out at run time (a translated text) by
// leaving the option's own default as it is: the bridge works it out while it is unchanged.
function valueFor(prop, base) {
  const lit = literalOf(prop.default);
  if (prop.type === 'color') return { option: { ...base, kind: 'color', default: typeof lit === 'string' ? lit : '#ffffff' } };
  if (prop.type === 'textfield') return { option: { ...base, kind: 'text', default: typeof lit === 'string' ? lit : '' } };
  if (prop.type === 'slider' && typeof prop.min === 'number' && typeof prop.max === 'number' && prop.min < prop.max) {
    const unit = unitOf(prop);
    return {
      option: {
        ...base, kind: 'number', min: prop.min, max: prop.max, step: prop.step > 0 ? prop.step : 1,
        default: typeof lit === 'number' ? lit : prop.min, ...(unit ? { unit } : {}),
      },
    };
  }
  if (prop.type === 'sensors-combobox' || prop.type === 'sensors-factory') {
    const of = prop.default?.fn === 'defaultSensor' && SENSOR_TYPES.includes(prop.default.args?.[0]) ? prop.default.args[0] : '';
    const kind = prop.type === 'sensors-factory' ? 'sensors' : 'sensor';   // a factory is a list, a color each
    return { option: { ...base, kind, ...(of ? { of } : {}) } };
  }
  if (prop.type === 'media-selector') return { option: { ...base, kind: 'media', accept: acceptOf(prop.filters) } };
  return null;
}

// data-filters (`['*.mp4', '*.png']`): pictures, videos or both; both when it names none.
function acceptOf(filters) {
  const lit = literalOf(filters);
  const list = Array.isArray(lit) ? lit.filter((f) => typeof f === 'string') : [];
  const video = list.some((f) => /\.(webm|mp4|mkv|mov|avi|ogg)$/i.test(f));
  const image = list.some((f) => /\.(png|jpe?g|gif|webp|bmp|ico|svg)$/i.test(f));
  return video === image ? ['image', 'video'] : [video ? 'video' : 'image'];
}

function optionFor(prop, optionId, translations) {
  const base = { id: optionId, label: labelOf(prop.label, translations) || prop.name };
  if (prop.type === 'switch') {
    const lit = literalOf(prop.default);
    if (lit !== undefined || prop.default === null) return { option: { ...base, kind: 'toggle', default: lit === true } };
    return listFor(prop, base, translations, [{ key: true, label: { v: 'On' } }, { key: false, label: { v: 'Off' } }]);
  }
  // The list of every time zone: Xenon's own zone picker, '' for the PC's (iCUE's default).
  if (prop.type === 'combobox' && prop.values?.fn === 'timeZones') return { option: { ...base, kind: 'timezone', default: '' } };
  // Corsair's weather widgets search Open-Meteo for a place: Xenon's place option, same ids.
  if (prop.type === 'search-combobox' && /(^|\.)getWeatherLocations$/.test(String(prop.values?.unsupported || ''))) {
    return { option: { ...base, kind: 'place', default: '' } };
  }
  if (prop.type === 'combobox' || prop.type === 'tab-buttons') return listFor(prop, base, translations, valuesOf(prop.values));
  return valueFor(prop, base);
}

/**
 * @typedef {{ name: string, type: string, label: object|null, default: object|null, values: object|null,
 *   min?: number, max?: number, step?: number, unit?: object|null, filters?: object|null }} IcueProperty  one `x-icue-property` (html.js)
 * @typedef {{ name: string, type: string, default: object|null, min?: number, option?: string,
 *   keys?: Array<string|boolean>, untouched?: string|number }} BridgeProperty  what the frame's bridge gets for it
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
    // A default worked out at run time stays the bridge's to work out while the option is untouched.
    const fixed = literalOf(prop.default) !== undefined || prop.default === null;
    const id = OPTION_ID_RE.test(prop.name) && !usedIds.has(prop.name) ? prop.name : `p${i}`;
    const res = options.length < MAX_OPTIONS ? optionFor(prop, id, translations) : null;
    if (res) {
      usedIds.add(id);
      entry.option = id;
      if (res.keys) entry.keys = res.keys;
      if (!fixed && res.option.kind !== 'select') entry.untouched = res.option.default ?? '';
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
      options.push({ ...opt, group: gid });
      made.delete(name);
    }
  });
  for (const opt of made.values()) options.push(opt);
  return { options: options.slice(0, MAX_OPTIONS), properties, kept };
}

/** The widget's options with Xenon's Fill switch first, where its own leave room for one more. */
function withFill(options) {
  return options.length < MAX_OPTIONS && !options.some((o) => o.id === FILL_OPTION.id) ? [FILL_OPTION, ...options] : options;
}

module.exports = { toOptions, withFill, labelOf, LANGS };

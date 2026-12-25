// A Store widget's own choices, shown by Xenon in the menu's panel of that widget
// (manifest `options`, docs/WIDGET_SDK.md §4e-ter): switches, lists, colors, numbers on a
// slider, short texts, a sensor, a picture or video of the person's, a time zone and a place, set there and handed to the widget in `init.options`. Read from a manifest and
// from a stored file, so everything is checked here and nothing is trusted. Shared
// by the package scan, the store and the menu (one normalizer, one stored shape).
'use strict';

const { parseName: parseMediaName } = require('../widget-media/store.js');
const { parsePlace } = require('./places.js');
const { isSensorId } = require('../js/system/sensor-sources.js');

const KINDS = Object.freeze(['toggle', 'select', 'color', 'number', 'text', 'sensor', 'sensors', 'media', 'timezone', 'place', 'group']);
const MAX_OPTIONS = 48;
const MAX_CHOICES = 32;
const TEXT_MAX = 200;
const COLOR_RE = /^#[0-9a-f]{6}$/;
// A list of sensors, each with its color: `id=#rrggbb` joined by commas, neither of which a sensor id
// holds. Up to SENSORS_MAX; '' is the widget's own pick.
const SENSORS_MAX = 16;
const VALUE_MAX = SENSORS_MAX * (160 + '=#rrggbb,'.length);   // the longest value there is: a full list of the longest ids
function sensorListOf(v) {
  if (typeof v !== 'string' || !v) return null;
  const parts = v.split(',');
  if (parts.length > SENSORS_MAX) return null;
  const out = [];
  for (const p of parts) {
    const eq = p.lastIndexOf('=');
    const sensor = p.slice(0, eq);
    const color = p.slice(eq + 1);
    if (eq < 1 || !isSensorId(sensor) || !COLOR_RE.test(color)) return null;
    out.push({ sensor, color });
  }
  return out;
}
// The readings a sensor option can ask for (the `sensors` stream's kinds); any other is dropped.
const SENSOR_OF = Object.freeze(['temperature', 'load', 'fan', 'pump', 'power', 'voltage', 'clock']);
// What a media option takes; both when it names neither.
const MEDIA_ACCEPT = Object.freeze(['image', 'video']);
const LABEL_MAX = 60;
const ID_RE = /^[a-z][a-zA-Z0-9_-]{0,31}$/;
const LANG_RE = /^[a-z]{2}$/;
const MAX_PACKAGES = 96;

const cleanText = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, LABEL_MAX) : '');

// A label is one text, or a text per language ({ en, it, … }). English, or the first
// given, answers for a language it does not have.
function cleanLabel(raw) {
  const one = cleanText(raw);
  if (one) return one;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const [lang, text] of Object.entries(raw)) {
    const t = cleanText(text);
    if (LANG_RE.test(lang) && t) out[lang] = t;
  }
  return Object.keys(out).length ? Object.freeze(out) : null;
}

function labelText(label, lang) {
  if (typeof label === 'string') return label;
  if (!label || typeof label !== 'object') return '';
  return label[lang] || label.en || Object.values(label)[0] || '';
}

function cleanChoices(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (const c of raw.slice(0, MAX_CHOICES)) {
    const value = c && typeof c.value === 'string' && ID_RE.test(c.value) ? c.value : '';
    const label = c ? cleanLabel(c.label) : null;
    if (value && label && !out.some((o) => o.value === value)) out.push(Object.freeze({ value, label }));
  }
  return out.length >= 2 ? Object.freeze(out) : null;
}

// '#rgb' or '#rrggbb', any case, as '#rrggbb'; anything else is null.
function cleanColor(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  const full = /^#[0-9a-f]{3}$/.test(s) ? '#' + [...s.slice(1)].map((c) => c + c).join('') : s;
  return COLOR_RE.test(full) ? full : null;
}

const isControl = (ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127;
const stripControl = (v) => [...v].filter((ch) => !isControl(ch)).join('');
const cleanTextValue = (v) => (typeof v === 'string' ? stripControl(v).slice(0, TEXT_MAX) : null);

// A number option's range: finite, min below max, a positive step; the default on the range.
function numberOption(base, raw) {
  const [min, max] = [Number(raw.min), Number(raw.max)];
  if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) return null;
  const step = Number(raw.step) > 0 && Number(raw.step) <= max - min ? Number(raw.step) : 1;
  const def = Number.isFinite(Number(raw.default)) ? Math.min(max, Math.max(min, Number(raw.default))) : min;
  const unit = cleanText(raw.unit).slice(0, 8);
  return { ...base, min, max, step, default: def, ...(unit ? { unit } : {}) };
}

function kindFields(base, raw) {
  switch (raw.kind) {
    case 'toggle': return { ...base, default: raw.default === true };
    case 'color': return { ...base, default: cleanColor(raw.default) || '#ffffff' };
    case 'number': return numberOption(base, raw);
    case 'text': return { ...base, default: cleanTextValue(raw.default) || '' };
    case 'sensor':
    case 'sensors': return { ...base, default: '', ...(SENSOR_OF.includes(raw.of) ? { of: raw.of } : {}) };
    case 'timezone': return { ...base, default: '' };
    case 'place': return { ...base, default: '' };
    case 'media': {
      const accept = Array.isArray(raw.accept) ? MEDIA_ACCEPT.filter((a) => raw.accept.includes(a)) : [];
      return { ...base, default: '', accept: accept.length ? accept : [...MEDIA_ACCEPT] };
    }
    default: {
      const choices = cleanChoices(raw.choices);
      if (!choices) return null;
      const known = choices.some((c) => c.value === raw.default);
      return { ...base, choices, default: known ? raw.default : choices[0].value };
    }
  }
}

function cleanOption(raw, groups) {
  if (!raw || typeof raw !== 'object' || !KINDS.includes(raw.kind)) return null;
  const id = typeof raw.id === 'string' && ID_RE.test(raw.id) ? raw.id : '';
  const label = cleanLabel(raw.label);
  if (!id || !label) return null;
  if (raw.kind === 'group') return { id, kind: 'group', label };
  const base = { id, kind: raw.kind, label, ...(typeof raw.group === 'string' && groups.has(raw.group) ? { group: raw.group } : {}) };
  return kindFields(base, raw);
}

// The manifest's `options`, in order; an entry that is not right is left out, never guessed.
function normalizeDeclared(raw) {
  if (!Array.isArray(raw)) return Object.freeze([]);
  const out = [];
  const groups = new Set();
  for (const entry of raw.slice(0, MAX_OPTIONS)) {
    const opt = cleanOption(entry, groups);
    if (!opt || out.some((o) => o.id === opt.id)) continue;
    if (opt.kind === 'group') groups.add(opt.id);
    out.push(Object.freeze(opt));
  }
  return Object.freeze(out);
}

const settable = (declared) => declared.filter((o) => o.kind !== 'group');

// An IANA zone this engine knows ('' is the PC's own).
const ZONE_RE = /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+){0,2}$/;
function isTimeZone(v) {
  if (typeof v !== 'string' || v.length > 64 || !ZONE_RE.test(v)) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: v }); return true; } catch { return false; }
}

// A file this option keeps (widget-media/store.js), of a kind it takes.
function mediaFits(opt, v) {
  const m = parseMediaName(v);
  if (!m || m.option !== opt.id) return false;
  const kind = ['.webm', '.mp4'].includes(m.ext) ? 'video' : 'image';
  return opt.accept.includes(kind);
}

function validValue(opt, v) {
  switch (opt.kind) {
    case 'toggle': return typeof v === 'boolean';
    case 'color': return typeof v === 'string' && COLOR_RE.test(v);
    case 'number': return typeof v === 'number' && Number.isFinite(v) && v >= opt.min && v <= opt.max;
    case 'text': return typeof v === 'string' && v.length <= TEXT_MAX && stripControl(v) === v;
    case 'sensor': return v === '' || isSensorId(v);
    case 'sensors': return v === '' || !!sensorListOf(v);
    case 'media': return v === '' || mediaFits(opt, v);
    case 'timezone': return v === '' || isTimeZone(v);
    case 'place': return v === '' || !!parsePlace(v);
    default: return opt.choices.some((c) => c.value === v);
  }
}

// What a change from the menu or Bit (always text) means for this option.
function parsed(opt, value) {
  if (opt.kind === 'toggle') return value === 'on' ? true : value === 'off' ? false : null;
  if (opt.kind === 'color') return cleanColor(value);
  if (opt.kind === 'number') return typeof value === 'string' && value.trim() !== '' ? Number(value) : null;
  return value;
}

// What the widget is told: every declared choice, the stored one when it is still valid.
function resolve(declared, stored) {
  const saved = stored && typeof stored === 'object' ? stored : {};
  const out = {};
  for (const opt of settable(declared || [])) {
    out[opt.id] = Object.prototype.hasOwnProperty.call(saved, opt.id) && validValue(opt, saved[opt.id]) ? saved[opt.id] : opt.default;
  }
  return out;
}

// One change from the menu: 'on'/'off' for a switch, the value for a list, '#rrggbb' for a
// color, a number as text, the text itself, a sensor id or a list `id=#rrggbb,…` ('' for the widget's own pick). Null
// when the option or the value is not one the widget declared.
function applyChange(declared, stored, id, value) {
  const opt = settable(declared || []).find((o) => o.id === id);
  if (!opt) return null;
  const v = parsed(opt, value);
  if (!validValue(opt, v)) return null;
  return { ...resolve(declared, stored), [id]: v };
}

// The options as Bit reads and sets them (list_widget_options, list_layer_widgets): id,
// kind, the value now and the choices of a list. English words: the AI says them its own way.
function describe(declared, values) {
  const now = values && typeof values === 'object' ? values : {};
  return settable(declared || []).map((o) => ({
    id: o.id, kind: o.kind, label: labelText(o.label, 'en'), value: now[o.id],
    ...(o.kind === 'select' ? { choices: o.choices.map((c) => c.value) } : {}),
    ...(o.kind === 'number' ? { min: o.min, max: o.max, step: o.step, ...(o.unit ? { unit: o.unit } : {}) } : {}),
    ...((o.kind === 'sensor' || o.kind === 'sensors') && o.of ? { of: o.of } : {}),
    ...(o.kind === 'media' ? { accept: o.accept } : {}),
  }));
}

// The stored file: { [packageId]: { [optionId]: true|false|number|'text' } }. Shape only:
// whether a value is still one the widget offers is resolve()'s question.
function normalizeStored(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [pkg, values] of Object.entries(raw).slice(0, MAX_PACKAGES)) {
    if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(pkg) || !values || typeof values !== 'object' || Array.isArray(values)) continue;
    const clean = {};
    for (const [id, v] of Object.entries(values).slice(0, MAX_OPTIONS)) {
      const ok = typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= VALUE_MAX && stripControl(v) === v);
      if (ID_RE.test(id) && ok) clean[id] = v;
    }
    out[pkg] = clean;
  }
  return out;
}

// A widget's stored values without the pictures picked for it: their files go with the widget.
function withoutMedia(values) {
  return Object.fromEntries(Object.entries(values || {}).filter(([id, v]) => parseMediaName(v)?.option !== id));
}

module.exports = { KINDS, MAX_OPTIONS, MAX_CHOICES, TEXT_MAX, SENSORS_MAX, VALUE_MAX, withoutMedia, sensorListOf, normalizeDeclared, labelText, resolve, applyChange, normalizeStored, describe };

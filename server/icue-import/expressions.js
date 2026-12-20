'use strict';
// The JavaScript expressions an iCUE widget writes in its settings (`data-default`, `data-label`,
// `data-values` of an `x-icue-property` meta): iCUE evaluates them, the Xenon sandbox forbids eval.
// So the import reads the few forms widgets use and turns each into a plain description the
// frame's bridge (`server/sdk-example/icue-bridge.js`) resolves at start:
//   { v: value }                        a literal: string, number, boolean, null
//   { tr: 'key' }                       tr('key'), the widget's own translation
//   { fn: 'tempUnit' }                  iCUE.defaultTemperatureUnit()
//   { fn: 'defaultSensor', args: [...] } plugins.Sensorsdataprovider.getDefaultSensorId(Block)(type, kind)
//   { arr: [...] } / { obj: { k: ... } } an array or object of the above
// Anything else is { unsupported: source }, and the property keeps no default. Pure.

const MAX_SOURCE = 2000;
const MAX_DEPTH = 6;

const KNOWN_CALLS = Object.freeze({
  'tr': { fn: 'tr', arity: 1 },
  'iCUE.defaultTemperatureUnit': { fn: 'tempUnit', arity: 0 },
  'iCUE.defaultTimeZone': { fn: 'timeZone', arity: 0 },
  'iCUE.allTimeZones': { fn: 'timeZones', arity: 0 },
  'iCUE.default24HourFormat': { fn: 'hourFormat', arity: 0 },
  'plugins.Sensorsdataprovider.getDefaultSensorIdBlock': { fn: 'defaultSensor', arity: 2 },
  'window.plugins.Sensorsdataprovider.getDefaultSensorIdBlock': { fn: 'defaultSensor', arity: 2 },
});

class ParseError extends Error {}

function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1;
      let out = '';
      while (j < src.length && src[j] !== c) {
        if (src[j] === '\\' && j + 1 < src.length) { out += src[j + 1]; j += 2; continue; }
        out += src[j++];
      }
      if (j >= src.length) throw new ParseError('unterminated string');
      tokens.push({ t: 'str', v: out });
      i = j + 1;
      continue;
    }
    const num = /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(src.slice(i));
    if (num && (c === '-' || /[\d.]/.test(c))) { tokens.push({ t: 'num', v: Number(num[0]) }); i += num[0].length; continue; }
    const id = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*/.exec(src.slice(i));
    if (id) { tokens.push({ t: 'id', v: id[0] }); i += id[0].length; continue; }
    if ('[]{}(),:'.includes(c)) { tokens.push({ t: c }); i++; continue; }
    throw new ParseError(`unexpected "${c}"`);
  }
  return tokens;
}

function parseValue(ts, depth) {
  if (depth > MAX_DEPTH) throw new ParseError('too deep');
  const tok = ts.next();
  if (!tok) throw new ParseError('unexpected end');
  if (tok.t === 'str' || tok.t === 'num') return { v: tok.v };
  if (tok.t === '[') return parseList(ts, depth, ']', (items) => ({ arr: items }));
  if (tok.t === '{') return parseObject(ts, depth);
  if (tok.t !== 'id') throw new ParseError(`unexpected ${tok.t}`);
  if (tok.v === 'true' || tok.v === 'false') return { v: tok.v === 'true' };
  if (tok.v === 'null') return { v: null };
  const call = KNOWN_CALLS[tok.v];
  if (!call || !ts.peekIs('(')) throw new ParseError(`unknown ${tok.v}`);
  ts.next();
  const args = parseList(ts, depth, ')', (items) => items);
  if (args.length !== call.arity || !args.every((a) => 'v' in a && typeof a.v === 'string')) {
    throw new ParseError(`bad arguments to ${tok.v}`);
  }
  if (call.fn === 'tr') return { tr: args[0].v };
  return call.arity ? { fn: call.fn, args: args.map((a) => a.v) } : { fn: call.fn };
}

function parseList(ts, depth, close, wrap) {
  const items = [];
  if (ts.peekIs(close)) { ts.next(); return wrap(items); }
  for (;;) {
    items.push(parseValue(ts, depth + 1));
    const sep = ts.next();
    if (sep?.t === close) return wrap(items);
    if (sep?.t !== ',') throw new ParseError(`expected , or ${close}`);
  }
}

function parseObject(ts, depth) {
  const obj = {};
  if (ts.peekIs('}')) { ts.next(); return { obj }; }
  for (;;) {
    const key = ts.next();
    if (!key || (key.t !== 'str' && key.t !== 'id')) throw new ParseError('bad key');
    if (!ts.next() || ts.last().t !== ':') throw new ParseError('expected :');
    obj[key.v] = parseValue(ts, depth + 1);
    const sep = ts.next();
    if (sep?.t === '}') return { obj };
    if (sep?.t !== ',') throw new ParseError('expected , or }');
  }
}

function stream(tokens) {
  let i = 0;
  return {
    next: () => tokens[i++],
    last: () => tokens[i - 1],
    peekIs: (t) => !!tokens[i] && tokens[i].t === t,
    done: () => i >= tokens.length,
  };
}

/** @param {unknown} source @returns {object|null} null for an empty or missing expression */
function parseExpression(source) {
  if (source == null) return null;
  const src = String(source).trim();
  if (!src) return null;
  if (src.length > MAX_SOURCE) return { unsupported: src.slice(0, 80) };
  try {
    const ts = stream(tokenize(src));
    const out = parseValue(ts, 0);
    if (!ts.done()) throw new ParseError('trailing input');
    return out;
  } catch (e) {
    if (e instanceof ParseError) return { unsupported: src.slice(0, 80) };
    throw e;
  }
}

/** A description holding nothing the bridge must resolve at run time, as its plain value. */
function literalOf(desc) {
  if (!desc) return undefined;
  if ('v' in desc) return desc.v;
  if (desc.arr) {
    const out = desc.arr.map(literalOf);
    return out.includes(undefined) ? undefined : out;
  }
  if (desc.obj) {
    const out = {};
    for (const [k, d] of Object.entries(desc.obj)) {
      const v = literalOf(d);
      if (v === undefined) return undefined;
      out[k] = v;
    }
    return out;
  }
  return undefined;
}

module.exports = { parseExpression, literalOf };

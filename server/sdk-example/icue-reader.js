// A widget converted from iCUE that reads its settings by name with generated code:
//   new Function('return typeof ' + name + " !== 'undefined' ? " + name + ' : undefined')()
// iCUE allows it; the Xenon sandbox refuses all code made from text, so the widget fell back to its
// own defaults and no setting did anything. Here `Function` understands a body that only reads
// (names, properties, plain values, comparisons, a choice between them) and answers it with no code
// generated: there is no call and no assignment in what it accepts. Any other body goes to the
// browser's own Function, which the sandbox refuses as before. Shipped only to a widget that uses it.
// A name nobody declared reads as undeclared; so does a top-level `let` of the widget's own, which
// another script cannot see.
(function () {
  'use strict';

  const vars = window.__xenonIcueVars || {};
  const cfg = window.__xenonIcue || {};
  const NativeFunction = window.Function;
  const BODY_MAX = 2000;
  const TOKEN_RE = /\s*(?:([A-Za-z_$][\w$]*)|(\d+(?:\.\d+)?)|'([^'\\\n]*)'|"([^"\\\n]*)"|(===|!==|==|!=|&&|\|\||\?\?|[?:;!.()[\]{}]))/y;
  const WORDS = { undefined: undefined, null: null, true: true, false: false };
  const RESERVED = new Set(['return', 'try', 'catch', 'typeof', 'new', 'function', 'var', 'let', 'const', 'if', 'delete', 'void', 'await', 'this']);
  const COMPARE = {
    '===': (a, b) => a === b,
    '!==': (a, b) => a !== b,
    '==': (a, b) => a == b,   // the widget's own loose comparison
    '!=': (a, b) => a != b,
  };
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  function tokensOf(source) {
    const text = source.trim();
    const out = [];
    TOKEN_RE.lastIndex = 0;
    while (TOKEN_RE.lastIndex < text.length) {
      const m = TOKEN_RE.exec(text);
      if (!m) return null;
      if (m[1] !== undefined) out.push({ name: m[1] });
      else if (m[2] !== undefined) out.push({ value: Number(m[2]) });
      else if (m[5] !== undefined) out.push({ op: m[5] });
      else out.push({ value: m[3] !== undefined ? m[3] : m[4] });
    }
    return out;
  }

  const declared = (name) => has(vars, name) || name in window || (name === 'uniqueId' && 'uniqueId' in cfg);
  function read(name) {
    if (has(vars, name)) return vars[name].get();
    if (name in window) return window[name];
    if (declared(name)) return cfg.uniqueId;
    throw new ReferenceError(`${name} is not defined`);
  }

  // Each rule gives a function that works the value out when called, so a reader made once and kept
  // answers with the setting as it is now. What is not understood throws, and `readerOf` gives null.
  function parser(tokens) {
    let at = 0;
    const isOp = (op) => tokens[at] !== undefined && tokens[at].op === op;
    const isWord = (word) => tokens[at] !== undefined && tokens[at].name === word;
    const takeOp = (op) => isOp(op) && ++at > 0;
    const takeWord = (word) => isWord(word) && ++at > 0;
    const need = (ok) => { if (!ok) throw new SyntaxError('not a plain read'); };
    function name() {
      const t = tokens[at++];
      need(t && t.name !== undefined);
      return t.name;
    }

    function primary() {
      if (takeOp('(')) { const inner = choice(); need(takeOp(')')); return inner; }
      const t = tokens[at++];
      need(t && t.op === undefined);
      if (t.name === undefined) return () => t.value;
      if (has(WORDS, t.name)) return () => WORDS[t.name];
      need(!RESERVED.has(t.name));
      return Object.assign(() => read(t.name), { bare: t.name });
    }
    function member() {
      let of = primary();
      for (;;) {
        const owner = of;
        if (takeOp('.')) { const key = name(); of = () => owner()[key]; }
        else if (takeOp('[')) { const key = choice(); need(takeOp(']')); of = () => owner()[key()]; }
        else return of;
      }
    }
    function unary() {
      if (takeOp('!')) { const v = unary(); return () => !v(); }
      if (!takeWord('typeof')) return member();
      const v = unary();
      return () => (v.bare && !declared(v.bare) ? 'undefined' : typeof v());
    }
    function compare() {
      const left = unary();
      const op = tokens[at] && tokens[at].op;
      if (!op || !has(COMPARE, op)) return left;
      at += 1;
      const right = unary();
      return () => COMPARE[op](left(), right());
    }
    function all() {
      let left = compare();
      while (takeOp('&&')) { const a = left; const b = compare(); left = () => a() && b(); }
      return left;
    }
    function any() {
      let left = all();
      for (;;) {
        const a = left;
        if (takeOp('||')) { const b = all(); left = () => a() || b(); }
        else if (takeOp('??')) { const b = all(); left = () => a() ?? b(); }
        else return left;
      }
    }
    function choice() {
      const test = any();
      if (!takeOp('?')) return test;
      const yes = choice();
      need(takeOp(':'));
      const no = choice();
      return () => (test() ? yes() : no());
    }
    function answer() {
      need(takeWord('return'));
      const v = choice();
      takeOp(';');
      return v;
    }
    function guarded() {
      need(takeOp('{'));
      const tried = answer();
      need(takeOp('}') && takeWord('catch'));
      if (takeOp('(')) { name(); need(takeOp(')')); }
      need(takeOp('{'));
      const otherwise = answer();
      need(takeOp('}'));
      return () => { try { return tried(); } catch { return otherwise(); } };
    }

    return function body() {
      if (tokens[0] && tokens[0].value === 'use strict') { at = 1; takeOp(';'); }
      const v = takeWord('try') ? guarded() : answer();
      need(at === tokens.length);
      return v;
    };
  }

  function readerOf(args) {
    if (args.length !== 1 || typeof args[0] !== 'string' || args[0].length > BODY_MAX) return null;
    const tokens = tokensOf(args[0]);
    if (!tokens) return null;
    try {
      const value = parser(tokens)();
      return function () { return value(); };
    } catch { return null; }
  }

  const make = (args) => readerOf(args) || Reflect.construct(NativeFunction, args);
  // A proxy, so `instanceof Function` and `Function.prototype` stay the browser's.
  window.Function = new Proxy(NativeFunction, {
    apply: (_target, _self, args) => make(args),
    construct: (_target, args) => make(args),
  });
})();

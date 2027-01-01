'use strict';
// Preloaded into a side copy's engine (gear.mjs fakePc, NODE_OPTIONS): a PC that has a pump screen, lights and
// fans, on a computer that has none. Everything about them is answered here, so nothing real is lit, drawn on
// or driven, and no pump action reaches the engine. XENON_FAKE_PC: `live` has a pump and lights Xenon reaches
// at once, `steps` the ones that need a page of their own. Invented names.
const http = require('node:http');
const Module = require('node:module');
const { Readable } = require('node:stream');

const LIVE = {
  pump: { brand: 'corsair', model: 'CORSAIR iCUE LINK LCD', shape: 'round', way: 'direct', on: false },
  lights: { count: 4, names: ['iCUE LINK System Hub', 'DOMINATOR TITANIUM RGB', 'K70 RGB PRO'], place: 'case', ready: true, on: false },
};
const STEPS = {
  pump: { brand: 'nzxt', model: 'NZXT Kraken Plus', shape: 'square', way: 'cam', on: false },
  lights: { count: 1, names: [], place: 'case', ready: false, on: false },
};
const FANS = ['Front', 'Rear', 'Top'].map((name, n) => ({ id: `lhm:chip0:${n}`, name, kind: 'fan', place: name.toLowerCase(), rpm: 800 - n * 40, duty: 31, xenon: false, planned: null, why: 'unchecked', leave: false, checked: false, problem: null, identify: 'not-driving' }));
// A PC whose fans were never measured, in the shape of server/airflow/actions.js view().
const AIRFLOW = () => ({
  at: Date.now(), state: 'off', drive: 'off', mode: 'auto', why: null, reasons: [], fans: FANS, liquid: null, check: null, lastCheck: null, checkEnded: null, shadow: null,
  health: { slow: [], dust: { cpu: null, gpu: null }, cleaned: null, gain: {} }, unavailable: {}, slider: 50,
  options: { night: { on: true, from: 23, to: 7 }, callQuiet: true, allowZero: false, riseAlert: true },
});
const LIGHTING = { ok: true, enabled: false, animation: { style: 'none' }, devices: [{ id: 'a' }], providers: [] };
const ROUTES = {
  '/api/starter/hardware': () => ({ ok: true, ...(process.env.XENON_FAKE_PC === 'steps' ? STEPS : LIVE), fans: { count: FANS.length, on: false } }),
  '/api/lighting/status': () => LIGHTING, '/api/lighting/effects': () => LIGHTING, '/api/lighting/animation': () => LIGHTING,
  '/pump': () => ({ ok: true, screens: {} }),
  '/airflow': AIRFLOW,
};

// The Fans page is in the menu only where there are fans to drive.
const load = Module._load;
Module._load = function (request, ...rest) {
  const made = load.call(this, request, ...rest);
  return /(^|\/)airflow\/index\.js$/.test(request) ? { ...made, menuState: async () => AIRFLOW() } : made;
};

const answer = (res, said) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(said)); };

// An action for the pump is answered here; every other one goes to the engine, its body read again.
function actions(handle, server, req, res) {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    let type = '';
    try { type = String(JSON.parse(body.toString()).type); } catch { /* not ours to judge: the engine does */ }
    if (type.startsWith('pump')) { answer(res, { ok: true, direct: { state: 'drawing' } }); return; }
    const again = Object.assign(Readable.from([body]), { headers: req.headers, method: req.method, url: req.url, socket: req.socket, connection: req.socket });
    handle.call(server, again, res);
  });
}

const create = http.createServer;
http.createServer = function (...args) {
  const at = args.findIndex((a) => typeof a === 'function');
  if (at >= 0) {
    const handle = args[at];
    args[at] = function (req, res) {
      const path = String(req.url).split('?')[0];
      if (path === '/actions/run' && req.method === 'POST') { actions(handle, this, req, res); return; }
      if (!ROUTES[path]) { handle.call(this, req, res); return; }
      req.resume();
      answer(res, ROUTES[path]());
    };
  }
  return create.apply(this, args);
};

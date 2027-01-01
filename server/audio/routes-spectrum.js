'use strict';
// A page says what its widgets on screen want to hear (spectrum-watch.js); the readings go out over
// SSE as `audiospectrum`. Gated like /sdk/socket (isSdkSensitive in server.js), so no other site can
// start it, and open to a paired device: it hears nothing but the same numbers.

const { readBody } = require('../http/read-body.js');
const { spectrumWatch } = require('./spectrum-watch.js');

const BODY_MAX_BYTES = 4096;

async function watch(req, _res, { json }) {
  try {
    const body = JSON.parse(await readBody(req, BODY_MAX_BYTES) || '{}');
    json(spectrumWatch.watch(body?.page, body?.sources));
  } catch { json({ ok: false, error: 'bad_request' }); }
}

module.exports = { routes: { 'POST /sdk/spectrum': watch }, stop: spectrumWatch.stop };

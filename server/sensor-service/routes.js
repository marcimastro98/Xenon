'use strict';
// GET /api/sensor-service: whether the elevated sensor service is running and
// whether its scripts are older than this engine's, so Settings can offer the
// one prompt that brings it level; whether a frame reader is installed (`fpsReader`,
// null where Xenon has none to install); and, where it is, whether Windows lets it
// read frame rates (fps-access.js). Reads only; it starts nothing.

const { instance } = require('./reader.js');
const fpsAccess = require('./fps-access.js');
const fpsMonitor = require('../performance/fps-monitor.js');
const { bundledIsPinned } = require('../performance/presentmon-launch.js');

const presentMonHere = () => fpsMonitor.backend === 'presentmon' && fpsMonitor.isAvailable();

async function fpsAccessState() {
  try { return presentMonHere() ? await fpsAccess.instance().refresh() : null; }
  catch { return null; }
}

async function readState(req, res, { json }) {
  try {
    const service = await instance().state({ pinnedPresentMon: presentMonHere() && await bundledIsPinned() });
    json({ ok: true, service, fpsReader: fpsMonitor.backend === 'presentmon' ? fpsMonitor.isAvailable() : null, fpsAccess: await fpsAccessState() });
  }
  catch { json({ ok: false, service: null, fpsReader: null, fpsAccess: null }); }
}

module.exports = { routes: { 'GET /api/sensor-service': readState }, readState };

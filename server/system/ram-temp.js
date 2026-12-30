// The hottest RAM stick in °C, for who turned it on (Settings → Sensor sources), else null.
// Read apart from the other sensors and never waited for: the first reading looks for the
// sticks, which takes seconds. RAM warms slowly, so every ten seconds is enough.

const { nativeCollectors } = require('./native-collectors.js');
const { collectorNum } = require('./sensor-values.js');
const { SENSORS_SCRIPT } = require('./script-paths.js');
const { sensorService } = require('../sensor-service/engine-reader.js');
const { runCollector } = require('./pwsh-worker.js');
const { hub } = require('../settings/current.js');
const { createLazyReading } = require('./lazy-reading.js');

const EVERY_MS = 10000;
const STALE_MS = 30000;

// macOS has no collector for it, so there it stays null.
async function readRamTemp() {
  if (nativeCollectors) return nativeCollectors.ramTemp ? nativeCollectors.ramTemp() : null;
  const data = (await sensorService.ram()) || await runCollector(SENSORS_SCRIPT, ['ram'], 10000);
  return data.ramTemp;
}

/** @param {{ wanted: () => boolean, read: () => Promise<unknown>, now?: () => number }} deps */
function createRamTemp({ wanted, read, now }) {
  return createLazyReading({ everyMs: EVERY_MS, staleMs: STALE_MS, wanted, now, read: () => read().then(collectorNum) });
}

const ramTemp = createRamTemp({ wanted: () => hub.settings?.ramTemp === true, read: readRamTemp });

module.exports = { ramTemp, createRamTemp };

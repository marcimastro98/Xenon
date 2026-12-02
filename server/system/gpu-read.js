// Reads the graphics card, one reading at a time, and keeps the last answer.

const { nativeCollectors } = require('./native-collectors.js');
const { collectorNum, normalizeGpuFans } = require('./sensor-values.js');
const { GPU_SCRIPT } = require('./script-paths.js');
const { runCollector } = require('./pwsh-worker.js');
const { sensorReads } = require('./sensor-reads-state.js');
const { sensorRateMs } = require('./sensor-rate.js');

// A reading that carried no answer keeps the last one for a while, so a card that reports
// [N/A] now and then does not blink the tile to "--". Not for good: a reading that stopped
// coming is dropped after this, so the tile hides it instead of showing a number that froze
// (#180, a GPU temperature that stood still through a game), and the log says why.
const HOLD_MS = 30000;
const answeredAt = {};
let failing = false;

function held(field, value, now) {
  if (value !== null && value !== undefined) { answeredAt[field] = now; return value; }
  return now - (answeredAt[field] || 0) < HOLD_MS ? sensorReads.gpuCache[field] : null;
}

const roundNum = (v) => (collectorNum(v) === null ? null : Math.round(collectorNum(v)));

async function getGpuInfo() {
  const age = Date.now() - sensorReads.gpuCache.updatedAt;
  if (age < sensorRateMs()) return sensorReads.gpuCache;
  if (sensorReads.gpuPending) return sensorReads.gpuPending;
  sensorReads.gpuPending = (async () => {
  try {
    const data = nativeCollectors ? await nativeCollectors.gpu() : await runCollector(GPU_SCRIPT, [], 12000);
    const now = Date.now();
    sensorReads.gpuCache = {
      gpu: held('gpu', data.gpu, now),
      gpuName: data.gpuName || sensorReads.gpuCache.gpuName || null,
      gpuTemp: held('gpuTemp', data.gpuTemp, now),
      vramUsed: held('vramUsed', data.vramUsed, now),
      vramTotal: held('vramTotal', data.vramTotal, now),
      gpuWatts: held('gpuWatts', collectorNum(data.gpuWatts), now),
      gpuFanRpm: held('gpuFanRpm', roundNum(data.gpuFanRpm), now),
      gpuFanPct: held('gpuFanPct', roundNum(data.gpuFanPct), now),
      // Per-fan RPM straight from the card's tachometers. `null` means the read
      // carried no answer at all (keep the last list); an empty array means the
      // card reported no fans (drop it) — see normalizeGpuFans.
      gpuFans: held('gpuFans', normalizeGpuFans(data.gpuFans), now) || [],
      // Core and memory clock in MHz, held like every other reading here.
      gpuClockMHz: held('gpuClockMHz', roundNum(data.gpuClockMHz), now),
      vramClockMHz: held('vramClockMHz', roundNum(data.vramClockMHz), now),
      updatedAt: now,
    };
    if (failing) console.log('gpu: reading again');
    failing = false;
  } catch (e) {
    // Nothing answered: what was held ages like a reading that carried no answer.
    const now = Date.now();
    for (const field of Object.keys(answeredAt)) {
      if (now - answeredAt[field] >= HOLD_MS) sensorReads.gpuCache[field] = field === 'gpuFans' ? [] : null;
    }
    sensorReads.gpuCache.updatedAt = now;
    if (!failing) console.warn('gpu: reading failed: ' + e?.message);
    failing = true;
  }
  sensorReads.gpuPending = null;
  return sensorReads.gpuCache;
  })();
  return sensorReads.gpuPending;
}

module.exports = { getGpuInfo };

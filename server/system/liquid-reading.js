// An AIO's liquid (coolant) temperature as Airflow read it last, for the `system` payload: the
// pump screen, the Fans tile, Deck keys, Bit and widgets. Airflow reads it only while it runs
// (server/airflow/index.js hands over each status), so an old number goes after LIQUID_FRESH_MS.

const LIQUID_FRESH_MS = 10000;
const last = { value: null, at: 0 };

/** @param {number|null} value °C, or null without a trusted reading @param {number} at */
function rememberLiquid(value, at) {
  last.value = Number.isFinite(value) ? value : null;
  last.at = Number.isFinite(at) ? at : 0;
}

/** °C, or null without a fresh one: a stopped engine leaves no old number behind. */
function liquidTemp(now = Date.now()) {
  return last.value != null && now - last.at <= LIQUID_FRESH_MS ? last.value : null;
}

module.exports = { rememberLiquid, liquidTemp, LIQUID_FRESH_MS };

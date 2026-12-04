'use strict';
// The unit hardware temperatures are shown in (CPU, GPU, an AIO's coolant): Settings' own
// hwTempUnit, or with 'auto' the weather's unit. Every temperature is kept in Celsius; the
// browser has the same rule (js/system/readings.js hwTempIsF).

/** @param {{ hwTempUnit?: unknown, tempUnit?: unknown } | null | undefined} s @returns {'c'|'f'} */
function hwTempUnitOf(s) {
  if (s?.hwTempUnit === 'c' || s?.hwTempUnit === 'f') return s.hwTempUnit;
  return s?.tempUnit === 'f' ? 'f' : 'c';
}

module.exports = { hwTempUnitOf };

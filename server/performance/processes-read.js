'use strict';
// The programs running now, the busiest and the largest: from the collector on macOS and Linux, from processes.ps1 in
// the warm PowerShell worker on Windows. null where nothing can say.

const { nativeCollectors } = require('../system/native-collectors.js');
const { runPowerShellWorker } = require('../system/pwsh-worker.js');
const { POWERSHELL_SUPPORTED } = require('../powershell/supported.js');
const { parseJsonOutput } = require('../powershell/read-json.js');
const { PROCESSES_SCRIPT } = require('./script-paths.js');
const { PROCESSES_TOP } = require('./processes-stream-timing.js');
const { normalizeProcesses } = require('./processes-normalize.js');

const WAIT_MS = 9000;

async function readProcesses() {
  if (nativeCollectors && typeof nativeCollectors.processes === 'function') return normalizeProcesses(await nativeCollectors.processes(PROCESSES_TOP));
  if (!POWERSHELL_SUPPORTED) return null;
  // runPowerShellWorker, NOT runCollector: runCollector falls back to a one-shot spawn, and this script spawned per
  // call would pay its priming sleep every time. If the worker is gone, the honest answer is "unavailable", not a
  // version that costs 25x more and reports a 250ms window as if it were the poll interval.
  return normalizeProcesses(parseJsonOutput(await runPowerShellWorker(PROCESSES_SCRIPT, [String(PROCESSES_TOP)], WAIT_MS)));
}

module.exports = { readProcesses };

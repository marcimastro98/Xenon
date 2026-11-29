// Reads the processor from Node itself: a snapshot of its busy and idle time, and its name.

const os = require('node:os');

function cpuSnapshot() {
  return os.cpus().map(cpu => {
    const times = cpu.times;
    const total = times.user + times.nice + times.sys + times.idle + times.irq;
    return { idle: times.idle, total };
  });
}

// Node says "unknown" where the system names no model (Linux on ARM: a Raspberry Pi,
// a Snapdragon laptop, a cloud server): that is no name, and the tile then shows none.
function getCpuName() {
  try {
    const cpus = os.cpus();
    const name = cpus && cpus.length && cpus[0].model
      ? cpus[0].model.replace(/\s+/g, ' ').replace(/\(R\)|\(TM\)|CPU\s+@.*$/g, '').trim()
      : '';
    return name && name.toLowerCase() !== 'unknown' ? name : null;
  } catch { }
  return null;
}

module.exports = { cpuSnapshot, getCpuName };

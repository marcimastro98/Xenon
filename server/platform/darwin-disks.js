'use strict';
// macOS disks in the shapes the Windows readers give: the volumes df and mount list, and each
// disk's reads and writes from ioreg.

const { run, runSoft, splitLines } = require('./darwin-read.js');

// --- Disks: df + mount, matching getAllDisksInfo()'s drive object shape ------
// Only `/` and real volumes under /Volumes are surfaced. Everything under
// /System/Volumes is an APFS role volume (Preboot, VM, Update, the Data volume
// itself) that shares one container with `/`, so listing them would show the
// same disk four times with four different "used" numbers.
//
// Used is computed as total - free rather than read from df's Used column. On an
// APFS volume group the `/` row reports only the sealed system volume as used
// (about 10 GB) while its Available reflects the whole shared container, so the
// Used column would tell the user a 900 GB disk is 1% full.
function skipVolume(target) {
  if (target === '/') return false;
  if (!target.startsWith('/Volumes/')) return true;
  const name = target.slice('/Volumes/'.length);
  return /^(Recovery|Preboot|Update|xarts|iSCPreboot|Hardware)$/i.test(name) ||
         name.startsWith('com.apple.TimeMachine') ||
         name.startsWith('.timemachine');
}

// `mount` prints: /dev/disk3s5 on /System/Volumes/Data (apfs, local, journaled)
function parseMountTypes(out) {
  const types = new Map();
  for (const line of splitLines(out)) {
    const m = line.match(/^(\S+)\s+on\s+(.+?)\s+\(([^,)]+)/);
    if (m) types.set(m[2], m[3].trim());
  }
  return types;
}

// `df -k -P -l` prints 1024-byte blocks with the mount point last.
function parseDisks(out, mountTypes) {
  const types = mountTypes instanceof Map ? mountTypes : new Map();
  const drives = [];
  const seen = new Set();
  for (const line of splitLines(String(out || '').trim()).slice(1)) {
    const m = line.match(/^(\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)%\s+(.*)$/);
    if (!m) continue;
    const target = m[6].trim();
    if (!target || skipVolume(target)) continue;
    if (seen.has(target)) continue;
    seen.add(target);
    // df -k reports 1024-byte blocks; the rest of Xenon speaks bytes.
    const total = Number(m[2]) * 1024;
    const free = Number(m[4]) * 1024;
    if (!(total > 0)) continue;
    const used = Math.max(0, total - free);
    drives.push({
      drive: target,
      total,
      used,
      free,
      percent: Math.round((used / total) * 100),
      label: target === '/' ? 'System' : target.split('/').filter(Boolean).pop() || '',
      fileSystem: types.get(target) || '',
      driveType: target === '/' ? 'Fixed' : 'Removable',
    });
  }
  return drives;
}

async function disks() {
  try {
    // -l keeps this to local filesystems: a stale network mount can wedge df.
    const [dfOut, mountOut] = await Promise.all([
      run('df', ['-k', '-P', '-l'], 5000),
      runSoft('mount', [], 5000),
    ]);
    const drives = parseDisks(dfOut, parseMountTypes(mountOut || ''));
    return drives.length ? drives : null;
  } catch {
    return null;
  }
}

// --- Per-disk I/O: ioreg ----------------------------------------------------
// Asked for on Discord for an SDK monitoring widget. `iostat` is the obvious
// tool and the wrong one here: on macOS it reports COMBINED transfers per disk,
// with no read/write split, which is half of what was asked for. The IOKit
// registry has both, as cumulative counters on each IOBlockStorageDriver. The
// counters sit on the driver and the disk's name on the whole-disk IOMedia right
// under it, so `ioreg -l -d 2` prints the two together (a real Mac, 30 Nov 2026):
//
//   +-o IOBlockStorageDriver  <class IOBlockStorageDriver, ...>
//     "Statistics" = {"Bytes (Read)"=123,"Operations (Read)"=4,
//                     "Bytes (Write)"=567,"Operations (Write)"=8, ...}
//   +-o APPLE SSD AP1024Z Media  <class IOMedia, ...>
//     "Whole" = Yes
//     "BSD Name" = "disk0"
//
// Only drivers are counted: the APFS containers below a disk carry their own
// Statistics, and adding them would count the same bytes twice.
// server.js turns the counters into rates with the same inter-poll delta it
// uses for the network ones.
//
// Pure, so the shape can be checked without a Mac. Everything is optional: a
// registry that prints something else yields no disks rather than wrong ones.
function readStats(chunk) {
  const stats = /"Statistics"\s*=\s*\{([^}]*)\}/.exec(chunk);
  if (!stats) return null;
  const num = (key) => {
    const g = new RegExp('"' + key.replace(/[().*+?^$|[\]{}\\]/g, '\\$&') + '"\\s*=\\s*(\\d+)').exec(stats[1]);
    return g ? Number(g[1]) : null;
  };
  const readBytes = num('Bytes (Read)');
  const writeBytes = num('Bytes (Write)');
  if (readBytes === null && writeBytes === null) return null;
  return {
    readsCompleted: num('Operations (Read)') || 0,
    writesCompleted: num('Operations (Write)') || 0,
    readBytes: readBytes || 0,
    writeBytes: writeBytes || 0,
  };
}

function parseIoregDisks(out) {
  const text = String(out || '');
  const disks = [];
  // Split on the object headers ioreg prints ("+-o Name <class …>") and parse
  // each one alone. A fixed window around the Statistics block is not enough:
  // the identity fields of the PREVIOUS disk are inside it, and every row after
  // the first came back wearing the first disk's name.
  let pending = null; // a driver's counters, waiting for the disk under it
  for (const chunk of text.split(/^[\s|]*\+-o /m)) {
    const pick = (key) => {
      const g = new RegExp('"' + key + '"\\s*=\\s*"([^"]*)"').exec(chunk);
      return g ? g[1] : '';
    };
    const header = /^(.*?)\s+<class (\w+)/.exec(chunk);
    if (header && header[2] === 'IOBlockStorageDriver') {
      const stats = readStats(chunk);
      pending = stats ? { stats, model: pick('Product Name') || pick('Model'), serial: pick('Serial Number') } : null;
      if (!pending || !pick('BSD Name')) continue; // the name comes with the media below
    } else if (!pending || !/"Whole"\s*=\s*Yes/.test(chunk)) {
      continue;
    }
    const id = pick('BSD Name');
    if (!id) continue;
    const media = header && header[2] === 'IOMedia' ? header[1].replace(/\s+Media$/, '') : '';
    disks.push(Object.assign({
      id,
      model: (pending.model || media).trim() || id,
      serial: (pending.serial || '').trim(),
    }, pending.stats));
    pending = null;
  }
  // One entry per BSD name: a storage stack can present the same disk twice.
  const seen = new Set();
  return disks.filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true)));
}

async function diskIo() {
  const out = await runSoft('ioreg', ['-r', '-c', 'IOBlockStorageDriver', '-w0', '-l', '-d', '2'], 5000);
  if (out === null) return [];
  const found = parseIoregDisks(out);
  if (!found.length) return [];
  // Which volumes sit on each disk, from the mount table the space collector
  // already reads. `df` prints /dev/disk3s1s1 — the disk is the leading
  // `diskN`.
  let mounts = [];
  try {
    const df = await run('df', ['-k', '-P', '-l'], 5000);
    mounts = splitLines(df).slice(1).map((l) => l.trim().split(/\s+/)).filter((f) => f.length >= 6)
      .map((f) => ({ dev: f[0], mount: f.slice(5).join(' ') }))
      .filter((r) => r.dev.startsWith('/dev/'));
  } catch { /* no mount info: the rows simply carry none */ }
  for (const d of found) {
    d.volumes = mounts
      .filter((r) => new RegExp('^/dev/' + d.id + '(s\\d|$)').test(r.dev))
      .map((r) => ({ mount: r.mount, label: '', fstype: '' }));
    // No temperature on this platform: SMART is not exposed to an unprivileged
    // process, and inventing a number is worse than saying there isn't one.
    d.temperature = null;
    d.sizeBytes = null;
    d.kind = '';
  }
  return found;
}

module.exports = { skipVolume, parseMountTypes, parseDisks, disks, parseIoregDisks, diskIo };

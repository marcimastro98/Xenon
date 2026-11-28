'use strict';
// How big a drive is and how much of it is free, read from the file system with no index: the
// overview's bar, and the disk tile's drives while the index is still learning them.

const fs = require('node:fs');

// A mapped network drive that is offline can keep statfs waiting for long: the answer goes
// without it rather than holding the whole status.
const STATFS_WAIT_MS = 1500;

/** @param {string} root @returns {Promise<null | { capacity: number, free: number, used: number }>} */
async function readVolume(root) {
  try {
    const v = await fs.promises.statfs(root);
    const capacity = Number(v.bsize) * Number(v.blocks);
    const free = Number(v.bsize) * Number(v.bavail);
    if (!Number.isFinite(capacity) || capacity <= 0 || !Number.isFinite(free)) return null;
    return { capacity, free: Math.max(0, free), used: Math.max(0, capacity - free) };
  } catch {
    return null;   // a configured folder can disappear between requests
  }
}

/** @param {string} root @param {number} [waitMs] */
async function volumeOf(root, waitMs = STATFS_WAIT_MS) {
  let timer = null;
  const late = new Promise((resolve) => { timer = setTimeout(resolve, waitMs, null); });
  try {
    return await Promise.race([readVolume(root), late]);
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { volumeOf, STATFS_WAIT_MS };

'use strict';
// The parts of a backup that are read from files of their own (server.js buildBackup). One that cannot be read just now, as
// when another program has its file open, does not stop the others: it is left out, and the person is told which.

/** @returns {{ part: <T, N>(name: string, read: () => Promise<T>, none: N) => Promise<T | N>, leftOut: string[] }} */
function createBackupParts() {
  const leftOut = [];
  async function part(name, read, none) {
    try { return await read(); } catch (e) {
      console.error(`Backup without ${name}:`, e.message);
      leftOut.push(name);
      return none;
    }
  }
  return { part, leftOut };
}

module.exports = { createBackupParts };

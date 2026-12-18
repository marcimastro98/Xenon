'use strict';
// Frame rows from the sensor service's PresentMon (server/fps-relay.ps1), handed
// to fpsmon.js and fps-game-session.js in the shape of the PresentMon child they
// spawn themselves: `stdout`, `stderr`, `kill()` and a 'close' event.
//
// Why: the engine never runs elevated, so its own PresentMon reads only when the
// user is in Performance Log Users AND signed in again since, and not at all
// while some games run. The service runs as SYSTEM: when it offers a reader
// (service.json "fps", same scripts as this engine), the engine reads through it.
//
// A reader is asked for by touching fps-main or fps-game-<pid> in the service's
// want folder (reader.js wantFps), then read from "\\.\pipe\<pipe>-<kind>". The
// service makes the pipe within its idle tick, starts PresentMon once the engine
// is connected, and ends it when the pipe closes or the requests stop.

const net = require('net');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const CHECK_EVERY_MS = 5000;     // the heartbeat is read again at most this often
const WANT_EVERY_MS = 3000;      // fps-relay.ps1 forgets a request after 10 s
const CONNECT_RETRY_MS = 500;
const CONNECT_WAIT_MS = 15000;   // the service sees a request within 2 s and waits 30 s for us

/**
 * @typedef {{ fpsPipe(): Promise<{ pipe: string, error: string|null }|null>, wantFps(kind: string, pid?: string|number): Promise<void> }} FpsService
 * @typedef {EventEmitter & { stdout: PassThrough, stderr: PassThrough, kill: () => void }} ServiceReader
 * @param {{ service: () => FpsService, connect?: (path: string) => import('net').Socket, platform?: string,
 *   now?: () => number, timers?: { setTimeout: Function, clearTimeout: Function, setInterval: Function, clearInterval: Function } }} opts
 */
function createServiceSource({
  service, connect = net.connect, platform = process.platform, now = Date.now,
  timers = { setTimeout, clearTimeout, setInterval, clearInterval },
}) {
  const enabled = platform === 'win32';
  let info = null;
  let checkedAt = -Infinity;
  let pending = null;

  async function refresh() {
    if (!enabled) return null;
    checkedAt = now();
    try { info = await service().fpsPipe(); } catch { info = null; }
    return info;
  }

  // For callers that cannot wait (fpsmon's start): the last answer, read again
  // in the background at most every CHECK_EVERY_MS.
  function current() {
    if (enabled && !pending && now() - checkedAt >= CHECK_EVERY_MS) {
      pending = refresh().finally(() => { pending = null; });
    }
    return info;
  }

  // One reader, as a PresentMon child would look. Its end reason goes to stderr
  // as an "error:" line, which createStderrTail (fps-reader-log.js) logs.
  /** @param {'main'|'game'} kind @param {string} pid @param {{ pipe: string }} where @returns {ServiceReader} */
  function open(kind, pid, where = info) {
    const reader = /** @type {ServiceReader} */ (Object.assign(new EventEmitter(), {
      stdout: new PassThrough(), stderr: new PassThrough(), kill: () => {},
    }));
    const pipePath = '\\\\.\\pipe\\' + where.pipe + '-' + kind;
    const startedAt = now();
    let socket = null;
    let retry = null;
    let done = false;
    const ask = () => { service().wantFps(kind, pid).catch(() => {}); };
    ask();
    const asking = timers.setInterval(ask, WANT_EVERY_MS);

    // Asynchronous like a child's 'close': a caller clears its own handle right
    // after kill(), and its close handler checks that handle. setImmediate, so the
    // reason written to stderr reaches its listener first.
    function end(code, signal, why) {
      if (done) return;
      done = true;
      timers.clearInterval(asking);
      if (retry) timers.clearTimeout(retry);
      if (socket) socket.destroy();
      if (why) reader.stderr.write('error: ' + why + '\n');
      setImmediate(() => {
        reader.stdout.end();
        reader.stderr.end();
        reader.emit('close', code, signal);
      });
    }

    function attempt() {
      retry = null;
      if (done) return;
      const s = connect(pipePath);
      s.once('connect', () => {
        if (done) { s.destroy(); return; }
        socket = s;
        s.on('data', (d) => reader.stdout.write(d));
      });
      s.on('error', (/** @type {NodeJS.ErrnoException} */ e) => {
        if (done) return;
        if (socket === s) { end(1, null, 'the sensor service reader failed (' + (e.code || e.message) + ')'); return; }
        s.destroy();
        if (now() - startedAt < CONNECT_WAIT_MS) retry = timers.setTimeout(attempt, CONNECT_RETRY_MS);
        else end(1, null, 'the sensor service did not open its frame reader (' + (e.code || e.message) + ')');
      });
      s.on('close', () => { if (socket === s) end(0, null, 'the sensor service reader ended'); });
    }

    attempt();
    reader.kill = () => end(null, 'SIGTERM', null);
    return reader;
  }

  return { refresh, current, open };
}

let shared = null;
function instance() {
  if (!shared) {
    const sensorService = require('../sensor-service/reader.js');
    shared = createServiceSource({ service: () => sensorService.instance() });
  }
  return shared;
}

module.exports = { createServiceSource, instance, CHECK_EVERY_MS, WANT_EVERY_MS, CONNECT_WAIT_MS };

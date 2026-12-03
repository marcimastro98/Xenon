'use strict';
// The OpenRGB SDK wire (OpenRGB's NetworkProtocol.h): packet ids, one TCP connection to its SDK
// server and the controller description, read as protocol 4 (OpenRGB 1.0 still serves that layout
// to a client that asks for it). openrgb.js decides which controllers Xenon paints.

const net = require('net');

// Packet IDs (OpenRGB NetworkProtocol).
const PKT = {
  SET_CLIENT_NAME: 50,
  REQUEST_CONTROLLER_COUNT: 0,
  REQUEST_CONTROLLER_DATA: 1,
  REQUEST_PROTOCOL_VERSION: 40,
  // Sent unasked to every client, whatever its protocol, when OpenRGB rescans or
  // (1.0) a USB device comes or goes: controller indexes may have moved.
  DEVICE_LIST_UPDATED: 100,
  RGBCONTROLLER_UPDATELEDS: 1050,
  RGBCONTROLLER_SETCUSTOMMODE: 1100,
};
const CLIENT_PROTOCOL = 4;
const DEFAULT_PORT = 6742;

function splitHostPort(host) {
  const s = String(host || '').trim();
  const m = s.match(/^(.+):(\d+)$/);
  return m ? { ip: m[1], port: Number(m[2]) } : { ip: s, port: DEFAULT_PORT };
}

function header(deviceId, packetId, dataLen) {
  const h = Buffer.alloc(16);
  h.write('ORGB', 0, 'ascii');
  h.writeUInt32LE(deviceId >>> 0, 4);
  h.writeUInt32LE(packetId >>> 0, 8);
  h.writeUInt32LE(dataLen >>> 0, 12);
  return h;
}

// One live SDK connection. Each reply goes to the request waiting for its packet id, so a
// notice OpenRGB sends unasked is never read as a reply.
class Client {
  constructor(ip, port) {
    this.ip = ip; this.port = port;
    this.sock = null;
    this.buf = Buffer.alloc(0);
    this.waiters = [];       // [{ id, resolve }]: each reply goes to the request of its own packet id
    this.controllers = [];   // [{ index, numLeds }]
    this.proto = CLIENT_PROTOCOL;
    this.stale = false;      // OpenRGB's device list changed: read it again before the next frame
    this.closed = false;     // closed before the socket was up: it is dropped as it connects
  }

  connect() {
    return new Promise((resolve, reject) => {
      const sock = net.createConnection({ host: this.ip, port: this.port });
      sock.setNoDelay(true);
      const onErr = (e) => { sock.destroy(); reject(e); };
      sock.once('error', onErr);
      sock.setTimeout(2500, () => onErr(new Error('timeout')));
      sock.once('connect', () => {
        if (this.closed) { onErr(new Error('closed')); return; }
        sock.setTimeout(0);
        sock.removeListener('error', onErr);
        sock.on('error', () => this.close());
        sock.on('close', () => this.close());
        sock.on('data', (d) => { this.buf = Buffer.concat([this.buf, d]); this._drain(); });
        this.sock = sock;
        resolve(undefined);
      });
    });
  }

  _drain() {
    while (this.buf.length >= 16) {
      if (this.buf.toString('ascii', 0, 4) !== 'ORGB') { this.buf = Buffer.alloc(0); break; }
      const id = this.buf.readUInt32LE(8);
      const len = this.buf.readUInt32LE(12);
      if (this.buf.length < 16 + len) break;
      const data = this.buf.subarray(16, 16 + len);
      this.buf = this.buf.subarray(16 + len);
      if (id === PKT.DEVICE_LIST_UPDATED) { this.stale = true; continue; }
      const at = this.waiters.findIndex((w) => w.id === id);
      if (at >= 0) this.waiters.splice(at, 1)[0].resolve(data);
    }
  }

  _read(id, timeoutMs) {
    return new Promise((resolve, reject) => {
      const waiter = { id, resolve: (data) => { clearTimeout(t); resolve(data); } };
      const t = setTimeout(() => {
        const i = this.waiters.indexOf(waiter);
        if (i >= 0) this.waiters.splice(i, 1);
        reject(new Error('read timeout'));
      }, timeoutMs || 2500);
      this.waiters.push(waiter);
    });
  }

  _send(packetId, deviceId, data) {
    if (!this.sock) return;
    const body = data || Buffer.alloc(0);
    this.sock.write(Buffer.concat([header(deviceId, packetId, body.length), body]));
  }

  /** Every controller the server has, read only: [{ index, name, vendor, type, numLeds }]. */
  async enumerate() {
    this.stale = false;
    this._send(PKT.SET_CLIENT_NAME, 0, Buffer.from('XenonEdge\0', 'ascii'));
    // Negotiate protocol version.
    const pv = Buffer.alloc(4); pv.writeUInt32LE(CLIENT_PROTOCOL, 0);
    this._send(PKT.REQUEST_PROTOCOL_VERSION, 0, pv);
    try { const r = await this._read(PKT.REQUEST_PROTOCOL_VERSION, 1500); this.proto = Math.min(CLIENT_PROTOCOL, r.readUInt32LE(0)); } catch { this.proto = 1; }
    this._send(PKT.REQUEST_CONTROLLER_COUNT, 0, Buffer.alloc(0));
    const count = (await this._read(PKT.REQUEST_CONTROLLER_COUNT, 2000)).readUInt32LE(0);
    const all = [];
    for (let i = 0; i < count; i++) {
      const req = Buffer.alloc(4); req.writeUInt32LE(this.proto, 0);
      this._send(PKT.REQUEST_CONTROLLER_DATA, i, req);
      all.push({ index: i, ...parseController(await this._read(PKT.REQUEST_CONTROLLER_DATA, 2500), this.proto) });
    }
    return all;
  }

  /** The controllers Xenon paints from now on, each switched to direct mode once. */
  claim(controllers) {
    this.controllers = controllers.map((c) => ({ index: c.index, numLeds: c.numLeds }));
    for (const c of this.controllers) this._send(PKT.RGBCONTROLLER_SETCUSTOMMODE, c.index, Buffer.alloc(0));
  }

  paint(color) {
    if (!this.sock) return;
    for (const c of this.controllers) {
      if (!c.numLeds) continue;
      const body = Buffer.alloc(4 + 2 + c.numLeds * 4);
      body.writeUInt32LE(body.length, 0);
      body.writeUInt16LE(c.numLeds, 4);
      for (let i = 0; i < c.numLeds; i++) {
        const o = 6 + i * 4;
        body[o] = color.r; body[o + 1] = color.g; body[o + 2] = color.b; body[o + 3] = 0;
      }
      this._send(PKT.RGBCONTROLLER_UPDATELEDS, c.index, body);
    }
  }

  close() {
    this.closed = true;
    if (this.sock) { try { this.sock.destroy(); } catch { /* ignore */ } this.sock = null; }
    for (const w of this.waiters) { try { w.resolve(Buffer.alloc(0)); } catch { /* ignore */ } }
    this.waiters = [];
    this.controllers = [];
  }
}

// Walk a controller-data blob to read its name, vendor and LED count. The layout
// is version-dependent; we also accumulate zone LED counts as a fallback. Name +
// vendor let us leave Corsair devices to iCUE (avoid fighting over them).
function parseController(buf, proto) {
  try {
    let o = 0;
    const u16 = () => { const v = buf.readUInt16LE(o); o += 2; return v; };
    const u32 = () => { const v = buf.readUInt32LE(o); o += 4; return v; };
    const i32 = () => { const v = buf.readInt32LE(o); o += 4; return v; };
    const readStr = () => { const len = u16(); const s = buf.toString('utf8', o, o + len); o += len; return s.replace(/\0+$/, ''); };
    const skipStr = () => { const len = u16(); o += len; };

    u32();                       // data_size
    const type = u32();          // device type (RGBControllerInterface.h: 1 = memory)
    const name = readStr();      // name
    const vendor = proto >= 1 ? readStr() : ''; // vendor
    skipStr();                   // description
    skipStr();                   // version
    skipStr();                   // serial
    skipStr();                   // location

    const numModes = u16();
    i32();            // active mode
    for (let m = 0; m < numModes; m++) {
      skipStr();      // mode name
      i32();          // value
      u32();          // flags
      u32();          // speed_min
      u32();          // speed_max
      if (proto >= 3) { u32(); u32(); } // brightness_min/max
      u32();          // colors_min
      u32();          // colors_max
      u32();          // speed
      if (proto >= 3) u32();            // brightness
      u32();          // direction
      u32();          // color_mode
      const nc = u16(); o += nc * 4;    // mode colours
    }

    let zoneSum = 0;
    const numZones = u16();
    for (let z = 0; z < numZones; z++) {
      skipStr();      // zone name
      i32();          // zone type
      u32();          // leds_min
      u32();          // leds_max
      zoneSum += u32(); // leds_count
      const matrixLen = u16();
      if (matrixLen > 0) o += matrixLen;
      if (proto >= 4) {
        const numSeg = u16();
        for (let s = 0; s < numSeg; s++) { skipStr(); i32(); u32(); u32(); }
      }
    }

    const numLeds = u16();
    return { name, vendor, type, numLeds: numLeds > 0 ? numLeds : zoneSum };
  } catch {
    return { name: '', vendor: '', type: -1, numLeds: 0 };
  }
}

module.exports = { PKT, DEFAULT_PORT, Client, parseController, header, splitHostPort };

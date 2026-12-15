// A stand-in for an OpenRGB SDK server (protocol 4, as OpenRGB 1.0 serves an older client), for the
// tests of the OpenRGB provider: it answers the reads and keeps every packet it got.
import net from 'node:net';

export const DRAM = 1;
export const COOLER = 3;
export const MOTHERBOARD = 0;
export const PKT = { COUNT: 0, DATA: 1, VERSION: 40, NAME: 50, LIST_UPDATED: 100, UPDATELEDS: 1050, CUSTOM: 1100 };

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n, 0); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0, 0); return b; };
const text = (s) => { const t = Buffer.from(s + '\0', 'utf8'); return Buffer.concat([u16(t.length), t]); };
export const header = (dev, id, len) => Buffer.concat([Buffer.from('ORGB'), u32(dev), u32(id), u32(len)]);

// RGBControllerInterface.h
export const PER_LED = 1 << 5;
export const AUTOMATIC_SAVE = 1 << 9;
export const DIRECT = { name: 'Direct', flags: PER_LED };
// Corsair memory below protocol 4 (RGBController_CorsairDRAM.cpp): no Direct, and its Custom
// mode stores every change in the module.
export const CUSTOM_SAVES = { name: 'Custom', flags: PER_LED | AUTOMATIC_SAVE };

// A protocol 4 mode (per-LED colours, none of its own).
const mode = ({ name, flags }) => Buffer.concat([
  text(name), u32(0), u32(flags), u32(0), u32(0), u32(0), u32(0), u32(0), u32(0), u32(0), u32(0), u32(0), u32(1), u16(0),
]);

// A protocol 4 controller: its modes, one zone of `leds`, no segments.
function blob({ name, vendor, type, leds, modes = [DIRECT] }) {
  const body = Buffer.concat([
    u32(type), text(name), text(vendor), text('d'), text('1'), text('s'), text('l'),
    u16(modes.length), u32(0), ...modes.map(mode),
    u16(1), text('Zone'), u32(0), u32(leds), u32(leds), u32(leds), u16(0), u16(0),
    u16(leds),
  ]);
  return Buffer.concat([u32(body.length + 4), body]);
}

export async function fakeServer(list, { beforeCount, port = 0 } = {}) {
  const state = { list, got: [], sockets: new Set() };
  const server = net.createServer((sock) => {
    state.sockets.add(sock);
    sock.on('close', () => state.sockets.delete(sock));
    sock.on('error', () => {});
    let buf = Buffer.alloc(0);
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 16) {
        const dev = buf.readUInt32LE(4);
        const id = buf.readUInt32LE(8);
        const len = buf.readUInt32LE(12);
        if (buf.length < 16 + len) break;
        const body = buf.subarray(16, 16 + len);
        buf = buf.subarray(16 + len);
        state.got.push({ id, dev, body });
        const reply = (pid, data, at = 0) => sock.write(Buffer.concat([header(at, pid, data.length), data]));
        if (id === PKT.VERSION) reply(PKT.VERSION, u32(4));
        else if (id === PKT.COUNT) { beforeCount?.(sock); reply(PKT.COUNT, u32(state.list.length)); }
        else if (id === PKT.DATA) reply(PKT.DATA, blob(state.list[dev]), dev);
      }
    });
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  state.host = '127.0.0.1:' + server.address().port;
  state.ids = (id) => state.got.filter((p) => p.id === id);
  state.listChanged = () => { for (const s of state.sockets) s.write(header(0, PKT.LIST_UPDATED, 0)); };
  state.dropClients = () => { for (const s of state.sockets) s.destroy(); };
  state.close = () => new Promise((r) => { for (const s of state.sockets) s.destroy(); server.close(r); });
  return state;
}

// A check that throws is not ready yet (a controller nothing was sent to has no last packet to read);
// it still fails at the deadline, with that cause.
export const until = async (fn, ms = 3000) => {
  const end = Date.now() + ms;
  let why;
  while (Date.now() < end) {
    try { if (fn()) return; } catch (e) { why = e; }
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error('timed out', why ? { cause: why } : undefined);
};
export const RED = { r: 255, g: 0, b: 0 };
export const BLUE = { r: 0, g: 0, b: 255 };
export const painted = (srv) => [...srv.ids(PKT.UPDATELEDS).pop().body.subarray(6, 10)];
export const freePort = async () => {
  const s = net.createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const { port } = /** @type {net.AddressInfo} */ (s.address());
  await new Promise((r) => s.close(r));
  return port;
};

#!/usr/bin/env node
// What Xenon does with a running OpenRGB SDK server, on real hardware: every controller with its
// type, LEDs and the mode OpenRGB would paint it in, which ones Xenon paints and why the others
// are left alone, and what runs on this PC that drives Corsair lights.
//
//   node tools/openrgb-check/check.mjs [host[:port]]                 read only: changes no light
//   node tools/openrgb-check/check.mjs [host] --paint 255,40,0       paints through Xenon's provider,
//                                                                      reads the colours back, lets go
//   node tools/openrgb-check/check.mjs [host] --paint 255,40,0 --rescan
//        also asks OpenRGB to look for devices again while Xenon paints: Xenon must read the new
//        list and paint it again with no new frame.
// Exit code 1 when a check fails. On Windows it needs the repo's node_modules (koffi).
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sdk = require('../../server/lighting-providers/openrgb-sdk.js');
const provider = require('../../server/lighting-providers/openrgb.js');

const REQUEST_RESCAN_DEVICES = 140;   // NetworkProtocol.h
const DEVICE_TYPES = ['motherboard', 'memory', 'graphics card', 'cooler', 'LED strip', 'keyboard', 'mouse'];

function parseArgs(argv) {
  const args = { host: '127.0.0.1', paint: null, rescan: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--paint') {
      const [r, g, b] = String(argv[++i] || '').split(',').map(Number);
      if (![r, g, b].every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) throw new Error('--paint wants r,g,b (0-255)');
      args.paint = { r, g, b };
    } else if (argv[i] === '--rescan') args.rescan = true;
    else args.host = argv[i];
  }
  if (args.rescan && !args.paint) throw new Error('--rescan needs --paint');
  return args;
}

// The colours a controller holds now: OpenRGB keeps one per LED, the last field of its data.
function colorsOf(buf, numLeds) {
  const at = buf.length - 2 - numLeds * 4;
  if (at < 0 || buf.readUInt16LE(at) !== numLeds) return null;
  const out = [];
  for (let i = 0; i < numLeds; i++) {
    const v = buf.readUInt32LE(at + 2 + i * 4);
    out.push({ r: v & 0xff, g: (v >> 8) & 0xff, b: (v >> 16) & 0xff });
  }
  return out;
}

/** Every controller, with its colours, from one read-only connection. */
async function readAll(ip, port) {
  const client = new sdk.Client(ip, port);
  try {
    await client.connect();
    const all = await client.enumerate();
    for (const c of all) {
      const req = Buffer.alloc(4); req.writeUInt32LE(client.proto, 0);
      client._send(sdk.PKT.REQUEST_CONTROLLER_DATA, c.index, req);
      c.colors = colorsOf(await client._read(sdk.PKT.REQUEST_CONTROLLER_DATA, 2500), c.numLeds);
    }
    return { all, proto: client.proto };
  } finally {
    client.close();
  }
}

function why(c, pick) {
  if (pick.controllers.some((p) => p.index === c.index)) return 'Xenon paints it';
  if (!sdk.paintsWithoutSaving(c)) return 'left alone: its paint mode saves every change';
  if (provider._isCorsairController(c) && c.type === 1) return 'left alone: Corsair memory, iCUE or another program could be driving it';
  if (provider._isCorsairController(c)) return "left alone: Corsair, iCUE's or Xenon's own";
  return 'left alone';
}

function report(all, pick) {
  for (const c of all) {
    const mode = sdk.customMode(c.modes);
    const now = c.modes[c.activeMode]?.name ?? '?';
    console.log(`#${c.index} ${c.name} (${c.vendor || 'no vendor'}, ${DEVICE_TYPES[c.type] ?? 'type ' + c.type}, ${c.numLeds} LEDs)`);
    console.log(`   modes: ${c.modes.map((m) => m.name).join(', ') || 'none'}; now: ${now}; painted in: ${mode ? mode.name : 'none'}`);
    console.log(`   ${why(c, pick)}`);
  }
}

const same = (a, b) => a.r === b.r && a.g === b.g && a.b === b.b;
const allPainted = (all, ids, color) => all.filter((c) => ids.has(c.index)).every((c) => c.colors?.length && c.colors.every((x) => same(x, color)));

async function untilPainted(ip, port, ids, color, ms) {
  const end = Date.now() + ms;
  let sawOther = false;
  while (Date.now() < end) {
    const { all } = await readAll(ip, port).catch(() => ({ all: [] }));
    if (all.length && allPainted(all, ids, color)) return { ok: true, sawOther };
    sawOther = true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return { ok: false, sawOther };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { ip, port } = sdk.splitHostPort(args.host);
  let failed = false;

  console.log(`Programs on this PC that drive Corsair lights: ${(await provider._othersOnCorsair()).join(', ') || 'none'}`);
  const before = await readAll(ip, port);
  const pick = await provider._chosen(before.all, ip);
  console.log(`OpenRGB at ${sdk.joinHostPort(ip, port)}, protocol ${before.proto}, ${before.all.length} controllers`);
  report(before.all, pick);

  const found = await provider.probe(args.host);
  console.log(`Adding it in Xenon shows: ${found ? `${found.model}, ${found.ledCount} LEDs` : 'nothing (probe failed)'}`);
  const afterProbe = await readAll(ip, port);
  const untouched = afterProbe.all.every((c, i) => c.activeMode === before.all[i]?.activeMode);
  console.log(`Adding it changed no mode: ${untouched ? 'yes' : 'NO'}`);
  if (!found || !untouched) failed = true;

  if (args.paint) {
    const device = { host: args.host };
    const ids = new Set(pick.controllers.map((c) => c.index));
    await provider.write(device, args.paint);
    const first = await untilPainted(ip, port, ids, args.paint, 5000);
    const { all } = await readAll(ip, port);
    const others = all.filter((c) => !ids.has(c.index) && c.activeMode !== before.all[c.index]?.activeMode);
    console.log(`Painted ${ids.size} controllers: ${first.ok ? 'every LED holds the colour' : 'NOT every LED holds the colour'}; modes now: ${all.filter((c) => ids.has(c.index)).map((c) => c.modes[c.activeMode]?.name).join(', ')}`);
    console.log(`Controllers left alone keep their mode: ${others.length ? 'NO: ' + others.map((c) => c.name).join(', ') : 'yes'}`);
    if (!first.ok || others.length) failed = true;
    if (args.rescan) {
      const asker = new sdk.Client(ip, port);
      await asker.connect();
      asker._send(REQUEST_RESCAN_DEVICES, 0, Buffer.alloc(0));
      await new Promise((r) => setTimeout(r, 300));
      asker.close();
      const again = await untilPainted(ip, port, ids, args.paint, 30000);
      console.log(`After a rescan Xenon painted again with no new frame: ${again.ok ? 'yes' : 'NO'} (the colour was gone in between: ${again.sawOther ? 'yes' : 'no'})`);
      if (!again.ok) failed = true;
    }
    await provider.release(device);
  }
  console.log(failed ? 'FAIL' : 'OK');
  process.exitCode = failed ? 1 : 0;
}

main().catch((e) => { console.error(e.stack || String(e)); process.exitCode = 1; });

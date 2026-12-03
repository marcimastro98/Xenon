'use strict';
// Game controllers that put their battery in reports they already send, so these only
// listen. Layouts as in HaloBattery (MIT). Nothing else may be sent: a feature report 06
// switches an 8BitDo's report mode, and 80 02 changes the USB state of a Switch pad. The one
// exception is the Ultimate 2's fixed query below, a read 8BitDo's own app sends.

const { ids, percentOfSteps, reading, validPercent } = require('./ids');

// The puck reports about every 2.5 s while a controller is awake.
const STEAM_REPORT = 0x43;
const STEAM_BYTES = 15;
const STEAM_CHARGING = 2;
const STEAM_STATES = new Set([1, STEAM_CHARGING, 4]);
const STEAM_LISTEN_MS = 3000;

async function readSteam(io) {
  const isStatus = (r) => r[0] === STEAM_REPORT && r.length >= STEAM_BYTES && STEAM_STATES.has(r[1]);
  const r = await io.listen(isStatus, STEAM_LISTEN_MS);
  return r ? reading(validPercent(r[2]), r[1] === STEAM_CHARGING) : [];
}

// A 0 there is padding, not a level, so the listening goes on past it.
const EIGHTBITDO_REPORT = 0x04;
const AT_EIGHTBITDO_STATUS = 14;
const LEVEL_BITS = 0x7F;
const EIGHTBITDO_CHARGING = 0x80;
const EIGHTBITDO_LISTEN_MS = 400;

async function read8BitDo(io) {
  const isStatus = (r) => r[0] === EIGHTBITDO_REPORT && (r[AT_EIGHTBITDO_STATUS] & LEVEL_BITS) > 0;
  const r = await io.listen(isStatus, EIGHTBITDO_LISTEN_MS);
  if (!r) return [];
  const status = r[AT_EIGHTBITDO_STATUS];
  return reading(validPercent(status & LEVEL_BITS), (status & EIGHTBITDO_CHARGING) !== 0);
}

// The 8BitDo Ultimate 2 Wireless on its 2.4G receiver in X-input mode: Windows sees a wired
// Xbox pad, so the level is asked on the receiver's configuration channel (FF7A). The query
// and the answer are from 8bitdo-ultimate2-linux (MIT, docs/PROTOCOL.md), read from 8BitDo's
// Ultimate Software: the receiver answers for the pad behind it, byte 18 is the percent, and
// there is no charging flag. Nothing answers while the pad is off or on its cable. The pad
// only serves this channel while the host keeps reading its X-input reports, which Windows'
// own driver always does and Linux's does not, so it is asked only where XInput runs.
const ULTIMATE2_QUERY = [0x81, 0x04, 0x21, 0x01, 0x00, 0x00, 0x06];
const ULTIMATE2_ANSWER = [0x02, 0x04, 0x04, 0x00, 0x21, 0x01];
const AT_ULTIMATE2_LEVEL = 18;
const ULTIMATE2_REPLY_MS = 500;

async function readUltimate2(io) {
  const isAnswer = (r) => r.length > AT_ULTIMATE2_LEVEL && ULTIMATE2_ANSWER.every((b, i) => r[i] === b);
  const r = await io.ask(ULTIMATE2_QUERY, isAnswer, ULTIMATE2_REPLY_MS);
  return r ? reading(validPercent(r[AT_ULTIMATE2_LEVEL])) : [];
}

// Heard only in the full report modes: a pad in its simple Bluetooth mode has no level.
const SWITCH_REPORTS = new Set([0x21, 0x30, 0x31]);
const SWITCH_STEPS = 4;
const SWITCH_CHARGING = 0x10;
const SWITCH_LISTEN_MS = 500;

async function readSwitch(io) {
  const r = await io.listen((x) => SWITCH_REPORTS.has(x[0]) && x.length >= 3, SWITCH_LISTEN_MS);
  return r ? reading(validPercent(percentOfSteps(r[2] >> 5, SWITCH_STEPS)), (r[2] & SWITCH_CHARGING) !== 0) : [];
}

module.exports = [
  { label: 'Steam Controller', kind: 'controller', products: ids(0x28DE, [0x1304, 0x1305]), page: 0xFF00, usage: 1, listenOnly: true, read: readSteam },
  { label: '8BitDo Pro 3', kind: 'controller', products: ids(0x2DC8, [0x6009]), page: 1, listenOnly: true, read: read8BitDo },
  { label: '8BitDo Ultimate 2 Wireless', kind: 'controller', products: ids(0x2DC8, [0x310B]), page: 0xFF7A, usage: 1, size: 64, xinputHost: true, read: readUltimate2 },
  { label: 'Nintendo Switch controller', kind: 'controller', products: ids(0x057E, [0x2009, 0x2006, 0x2007]), page: 1, listenOnly: true, read: readSwitch },
];

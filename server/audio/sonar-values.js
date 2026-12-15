'use strict';
// SteelSeries GG Sonar: the check of its saved setting, the channel and mix names it knows, the
// state widgets get while it is off, and the conversions between Xenon's 0..100 and Sonar's 0..1.

// Sonar's own role names, in the order its mixer shows them, then the master. `chatRender` is
// the chat a person hears, `chatCapture` the microphone.
const SONAR_ROLES = Object.freeze(['game', 'chatRender', 'media', 'aux', 'chatCapture']);
const SONAR_CHANNELS = Object.freeze([...SONAR_ROLES, 'master']);
// The two mixes of stream mode: what the person hears, and what the stream gets.
const SONAR_MIXES = Object.freeze(['monitoring', 'streaming']);
const SONAR_MODES = Object.freeze(['classic', 'stream']);

// The disabled shape carries the same keys as the live one (`mixes` only exists in stream
// mode), so a widget reads one shape whether Sonar is on, off or unreachable.
const SONAR_OFF_STATE = Object.freeze({
  enabled: false, connected: false, mode: '', channels: Object.freeze([]),
  chatMix: Object.freeze({ available: false, balance: 0, state: '' }),
});

// Opt-in, off by default, nothing else: GG publishes its own address, and Sonar asks for no token.
function normalizeSonarSettings(v) {
  const s = v && typeof v === 'object' ? v : {};
  return { enabled: s.enabled === true };
}

// A number from a key or a widget, or null when there is none. '' and null are not 0, and
// text must be a plain decimal: Number() alone would read '0x10' as 16.
const DECIMAL = /^\s*[-+]?(\d+\.?\d*|\.\d+)\s*$/;
function numberOf(value) {
  if (typeof value === 'string' && !DECIMAL.test(value)) return null;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// 0..100 → 0..1, clamped: Sonar answers 200 to 1.5 and changes nothing, so it never sees one.
function unitFromPct(pct) { return clamp(pct, 0, 100) / 100; }
// -100..100 → -1..1 for the chat mix; out of range Sonar answers 400.
function balanceFromPct(pct) { return clamp(pct, -100, 100) / 100; }
// Sonar's 0..1 → a whole percent, what a fader shows. Anything that is not a number reads 0.
function pctFromUnit(unit) {
  const n = numberOf(unit);
  return n === null ? 0 : Math.round(clamp(n, 0, 1) * 100);
}
function pctFromBalance(balance) {
  const n = numberOf(balance);
  return n === null ? 0 : Math.round(clamp(n, -1, 1) * 100);
}

// A value to put in a URL path: at most four decimals, never an exponent (1e-7 is not a number
// Sonar's route parser takes).
function pathNumber(n) { return String(Math.round(n * 10000) / 10000); }

module.exports = {
  SONAR_ROLES, SONAR_CHANNELS, SONAR_MIXES, SONAR_MODES, SONAR_OFF_STATE,
  normalizeSonarSettings, numberOf, unitFromPct, balanceFromPct, pctFromUnit, pctFromBalance, pathNumber,
};

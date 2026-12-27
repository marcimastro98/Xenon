'use strict';
// Whether this PC answers paired devices. Two ways: the switch the person turned on (kept in the
// settings), or a door LENT to one pairing, from "Show the code" (js/usage-ask/phone-step.js) until
// somebody comes in. A lent door is only in memory: it is written down when a phone is in, and shuts
// by itself once its code has run out and no other took its place. So a page closed half way, a
// browser that dies or an engine that restarts all leave it shut, with nobody having to say so.
// A door the person opened is never lent, and so never shut from here.

const { hub } = require('../settings/current.js');

const GRACE_MS = 30 * 1000; // the page asks for the next code within seconds of the last one's end

/** @type {NodeJS.Timeout | null} */
let lent = null;

const isOn = () => hub.settings?.remoteAccess?.enabled === true;
const isLent = () => !!lent;
const isOpen = () => isOn() || isLent();

/** Ends the loan, whatever the reason. True when there was one. */
function takeBack() {
  if (!lent) return false;
  clearTimeout(lent);
  lent = null;
  return true;
}

/**
 * Opens the door for a code that lasts until `expiresAt`; `onShut` runs if it shuts by itself.
 * A new code renews the loan. False, and nothing done, when the switch is on.
 */
function lend(expiresAt, onShut) {
  if (isOn()) return false;
  takeBack();
  lent = setTimeout(() => { lent = null; onShut(); }, Math.max(0, expiresAt - Date.now()) + GRACE_MS);
  lent.unref?.();
  return true;
}

let last = Promise.resolve();

/**
 * What moves the door, one request at a time: a phone coming in saves twice (the device, then the
 * switch), and a cancel or a switch pressed in between left the two saying different things. Read
 * the request's body first, or a slow one would hold everyone.
 * @template T @param {() => Promise<T>} work @returns {Promise<T>}
 */
function inTurn(work) {
  const mine = last.then(work);
  last = mine.then(() => {}, () => {});
  return mine;
}

module.exports = { isOpen, isLent, lend, takeBack, inTurn, GRACE_MS };

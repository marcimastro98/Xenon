'use strict';
// The Bit's page on xenon-app.com, said in its room (room.js), on the line under its number: a link to its
// page when it is there; else a tap that opens the switch at the top of its sheet (room-panels.js site()),
// worded as an offer ("Show it on xenon-app.com") for a Bit born before a new one went on the site by
// default (30 Nov 2026, server/bit/publish.js showNew) that was never asked, and as a fact once it said no.
// The server keeps the choice (POST /api/bit/publish); the sheet's switch makes it.
(() => {
  // Only a Bit with the hub's number has a page; one born here does not.
  const canShow = (bit) => !!(bit?.hatched && bit.number && !bit.local);
  const HOST = 'xenon-app.com';

  // Its words with the address kept whole: on a narrow stage the line breaks at a space, never at the hyphen.
  // One inline run inside the flex button, so the spaces around the address stay.
  function worded(el, text) {
    const at = text.indexOf(HOST);
    if (at < 0) return el;
    const words = makeEl('span', 'broom-site-words');
    words.append(text.slice(0, at), makeEl('span', 'broom-site-host', HOST), text.slice(at + HOST.length));
    el.replaceChildren(words);
    return el;
  }

  /**
   * The line under its number, or null for a Bit with no page to have.
   * @param {object} bit the server's view (GET /api/bit)
   * @param {{ say: Function, signal: AbortSignal }} h the room's hands
   * @param {() => void} openSheet opens its sheet, where the switch is
   */
  function line(bit, h, openSheet) {
    if (!canShow(bit)) return null;
    const page = window.BitCard?.paint.pageOf(bit) || '';
    if (bit.shown && page) {
      const link = worded(makeEl('a', 'broom-site is-on', h.say('mybit_site_here')), h.say('mybit_site_here'));
      link.href = page;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      return link;
    }
    const offer = bit.prefs?.siteAsked !== true; // never said no: it is offered, not reported
    const words = h.say(offer ? 'mybit_site' : 'mybit_site_away');
    const go = worded(makeEl('button', offer ? 'broom-site is-offer' : 'broom-site', words), words);
    go.type = 'button';
    go.addEventListener('click', openSheet, { signal: h.signal });
    return go;
  }

  window.BitRoomSite = Object.freeze({ line });
})();

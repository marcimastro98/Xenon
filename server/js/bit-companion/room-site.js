'use strict';
// The Bit's page on xenon-app.com, said in its room (room.js). Under its number, whether it is there: a link
// to its page, or a tap that opens the switch at the top of its sheet (room-panels.js site()). And for a Bit
// born before a new one went on the site by default (30 Nov 2026, server/bit/publish.js showNew), one question
// in the room's dock until it is answered: Show it, or Not now (prefs.siteAsked). The server keeps the choice
// (POST /api/bit/publish, /api/bit/prefs); every answer goes through the room's hands.
(() => {
  // Only a Bit with the hub's number has a page; one born here does not.
  const canShow = (bit) => !!(bit?.hatched && bit.number && !bit.local);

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
      const link = makeEl('a', 'broom-site is-on', h.say('mybit_site_here'));
      link.href = page;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      return link;
    }
    const go = makeEl('button', 'broom-site', h.say('mybit_site_away'));
    go.type = 'button';
    go.addEventListener('click', openSheet, { signal: h.signal });
    return go;
  }

  /** Whether the dock asks: a page it could have, not shown, never answered. */
  const asks = (bit) => canShow(bit) && bit.shown !== true && bit.prefs?.siteAsked !== true;

  /**
   * The dock's question: what its page shows, then Show it or Not now.
   * @param {{ say: Function, post: Function, told: Function, note: Function, signal: AbortSignal }} h
   */
  function ask(h) {
    const yes = Object.assign(makeEl('button', 'broom-btn is-main', h.say('mybit_site_yes')), { type: 'button' });
    const no = Object.assign(makeEl('button', 'broom-btn', h.say('mybit_site_later')), { type: 'button' });
    const answer = async (path, body, failed) => {
      yes.disabled = true;
      no.disabled = true;
      const out = await h.post(path, body);
      if (out.ok) { h.told(out); h.note(''); return; }
      if (out.bit) h.told({ ok: true, bit: out.bit });
      yes.disabled = false;
      no.disabled = false;
      h.note(h.say(out.error === 'taken_down' ? 'mybit_site_taken_down' : failed));
    };
    yes.addEventListener('click', () => answer('/api/bit/publish', { public: true }, 'mybit_site_failed'), { signal: h.signal });
    no.addEventListener('click', () => answer('/api/bit/prefs', { siteAsked: true }, 'mybit_save_failed'), { signal: h.signal });
    const acts = makeEl('div', 'broom-acts');
    acts.append(yes, no);
    const box = makeEl('div', 'broom-site-ask');
    box.append(makeEl('p', 'broom-line', h.say('mybit_site_ask')), acts);
    return box;
  }

  window.BitRoomSite = Object.freeze({ line, asks, ask });
})();

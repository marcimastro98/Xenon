'use strict';
// Bit's pocket: what opens when the person taps their own Bit (companion.js, tile.js, desk.js through the menu's
// window). What Bit has to tell now and the one thing it says today (pocket-now.js), seen as it opens; the quick keys
// chosen from what this PC can run (GET /api/bit/pocket), four or eight with the supporters' extra (perks.js); a
// field to ask Bit, its room and the choice of keys. On the dashboard beside the Bit tapped; alone in the menu's
// window (`sheet`) it fills it, and a key closes the window before it runs (POST /screen-menu `run`).
(() => {
  let ui = null;   // { root, card, anchor, sheet, ac, told, now, words, keysBox, foot, edit, bit, ask, choices, usual, picking, minutes, tick }

  const prefs = () => window.BitApp?.state()?.prefs || {};
  const post = (path, body) => fetch(SERVER + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).then((r) => r.json()).catch(() => ({ ok: false }));

  function close() {
    if (!ui) return;
    const { root, anchor } = ui;
    const focused = root.contains(document.activeElement);
    ui.ac.abort();
    clearInterval(ui.tick);
    root.remove();
    ui = null;
    if (focused) anchor?.focus?.(); // back on the Bit tapped, also from a screen this opens
  }

  // Closed by the person: out of the notch it goes back into the island first (pocket-notch.js).
  function leave() {
    const root = ui?.root;
    if (!root) return;
    const done = () => { if (ui?.root === root) close(); };
    if (window.BitPocketNotch) window.BitPocketNotch.leave(root, done); else done();
  }

  function failed() {
    window.XenonToast?.show({ type: 'error', message: t('mybit_pocket_failed') });
  }

  /** Does what a key or a line asks: { run } a Deck action, { open } a screen, { ask } a question for Bit. */
  async function act(what) {
    const sheet = ui?.sheet;
    // Its own little window over the desktop Bit (js/ai/sheet-page.js): every screen opens in the menu's window.
    const away = sheet && document.documentElement.classList.contains('is-pocket-window');
    close();
    if (away) window.XenonSheet?.back(); // gone at once: a screenshot key must not catch it
    if (what.again) { window.BitTold.openAgain(what.again); return; }   // only the dashboard has any (ai/bit-told.js)
    if (what.chat || what.ask) {
      if (sheet) await post('/screen-menu', { sheet: { open: 'chat' }, ...(what.ask ? { ask: what.ask } : {}) });
      else if (what.ask && typeof window.aiAsk === 'function') window.aiAsk(what.ask);
      else window.DashboardOpen?.run({ open: 'chat' });
      return;
    }
    if (what.room) {
      if (away) await post('/screen-menu', { sheet: { open: 'bitroom' } }); else window.BitSheet?.open();
      return;
    }
    if (what.open) {
      // Alone in the menu's window, the window becomes that screen, as the menu's own rows do.
      const req = { open: String(what.open).split(':')[0] };
      if (away) { await post('/screen-menu', { sheet: req }); return; }
      const address = sheet && window.DashboardOpen?.sheetAddress(req);
      if (address) window.location.href = address; else window.DashboardOpen?.run(req);
      return;
    }
    if (!what.run) return;
    const r = sheet ? await post('/screen-menu', { run: what.run }) : await post('/actions/run', what.run);
    if (r?.ok === false) failed();
  }

  function button(cls, text, onClick) {
    const b = makeEl('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', onClick, { signal: ui.ac.signal });
    return b;
  }

  function keyButton(c, onClick, text = t(c.label)) {
    const b = button('bitp-key', '', onClick);
    // The icon in its round dot, the way a Mac's Control Center draws a control; filled when it is on.
    const dot = makeEl('span', 'bitp-key-dot');
    const icon = window.XenonMenuIcons?.make(document, c.icon);
    if (icon) dot.append(icon);
    b.append(dot, makeEl('span', 'bitp-key-label', text));
    return b;
  }

  // A tap on the timer key asks how long; one of these starts it.
  const MINUTES = Object.freeze([5, 15, 25, 60]);
  function minutesRow(c) {
    return MINUTES.map((n) => keyButton(c, () => act({ run: { ...c.act.run, minutes: String(n) } }), t('mybit_pocket_minutes').replace('{n}', String(n))));
  }

  // While a timer runs the timer key says so: the time left, a second at a time, and a tap stops it.
  function timerKey(c) {
    const on = window.BitTimer?.now();
    if (!on) return keyButton(c, () => { ui.minutes = c; drawKeys(); });
    const b = keyButton({ ...c, label: 'mybit_pocket_timer_stop' }, () => act({ run: { type: 'timerCancel', label: on.label } }));
    const time = makeEl('span', 'bitp-key-time', window.BitTimer.clock(on.left));
    b.append(time);
    clearInterval(ui.tick);
    ui.tick = setInterval(() => {
      const now = window.BitTimer?.now();
      if (now) time.textContent = window.BitTimer.clock(now.left);
      else { clearInterval(ui.tick); window.BitTimer?.load(); } // over: another may still run (the menu's window has no stream)
    }, 1000);
    return b;
  }

  // The mic key says what a tap does: mute it, or, muted, turn it back on (mic-now.js).
  function micKey(c) {
    const muted = !!window.BitMic?.muted();
    const b = keyButton(muted ? { ...c, label: 'mybit_pocket_mic_on' } : c, () => act(c.act));
    b.setAttribute('aria-pressed', String(muted));
    return b;
  }

  // The person's keys among what this PC runs; the usual four when they chose none.
  function chosen() {
    const ids = (prefs().keys || []).length ? prefs().keys : ui.usual;
    return ids.map((id) => ui.choices.find((c) => c.id === id)).filter(Boolean);
  }

  async function saveKeys(ids) {
    const r = await post('/api/bit/prefs', { keys: ids });
    if (r?.error === 'locked') { window.BitPerks?.offer(r.perk, () => saveKeys(ids)); return; }
    if (!r?.ok || !r.bit) { failed(); return; }
    window.BitApp?.heard(r.bit);
    drawKeys();
  }

  function pickRow() {
    const ids = chosen().map((c) => c.id);
    const full = ids.length >= (window.BitPerks?.keys() ?? 4);
    const closed = full && window.BitPerks?.locked('moreKeys'); // a key more opens the extra
    return ui.choices.map((c) => {
      const on = ids.includes(c.id);
      const b = keyButton(c, () => saveKeys(on ? ids.filter((id) => id !== c.id) : [...ids, c.id]));
      b.setAttribute('aria-pressed', String(on));
      b.disabled = full && !on && !closed;
      if (closed && !on) window.BitPerks.mark(b, 'moreKeys');
      return b;
    });
  }

  function drawKeys() {
    if (!ui) return;
    const box = ui.keysBox;
    clearInterval(ui.tick);
    // A redraw while the person moves through the keys keeps them where they were.
    const focused = [...box.children].indexOf(document.activeElement);
    box.replaceChildren();
    box.classList.toggle('is-picking', ui.picking);
    for (const el of ui.foot.children) el.hidden = (el === ui.edit) !== ui.picking;
    if (!ui.choices) { box.append(makeEl('p', 'bitp-note', t(ui.choices === null ? 'mybit_pocket_loading' : 'mybit_pocket_failed'))); return; }
    if (ui.picking) box.append(...pickRow());
    else if (ui.minutes) box.append(...minutesRow(ui.minutes));
    else box.append(...chosen().map((c) => (c.id === 'timer' ? timerKey(c) : c.id === 'mic' ? micKey(c) : keyButton(c, () => act(c.act)))));
    if (focused >= 0) box.children[Math.min(focused, box.children.length - 1)]?.focus();
  }

  // Choosing the keys, or done: the list of every key is taller than the four, so the card is placed again.
  function pickKeys(on) {
    ui.picking = on;
    ui.minutes = null;
    drawKeys();
    if (!ui.sheet) placeBy(ui.card, ui.anchor);
  }

  function iconButton(icon, label, onClick) {
    const b = button('bitp-icon', '', onClick);
    b.setAttribute('aria-label', label);
    b.title = label;
    const svg = window.XenonMenuIcons?.make(document, icon);
    if (svg) b.append(svg);
    return b;
  }

  // A question typed here is answered in the pocket (pocket-ask.js); Enter with nothing typed opens the chat.
  // Made once per open: a redraw of the keys (a timer's second) must not lose what is being typed.
  function footRow() {
    const form = makeEl('form', 'bitp-ask');
    const field = makeEl('input', 'bitp-ask-field');
    Object.assign(field, { type: 'text', placeholder: t('mybit_pocket_ask_hint'), autocomplete: 'off', enterKeyHint: 'send' });
    field.setAttribute('aria-label', t('mybit_pocket_ask'));
    form.append(field);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = field.value.trim();
      if (q && ui.ask) ui.ask.ask(q, field); else act(q ? { ask: q } : { chat: true });
    }, { signal: ui.ac.signal });
    return [form, iconButton('home', t('mybit_pocket_room'), () => act({ room: true })), iconButton('sliders', t('mybit_pocket_edit'), () => pickKeys(true))];
  }

  async function loadKeys() {
    try {
      const r = await fetch(SERVER + '/api/bit/pocket').then((res) => res.json());
      if (!ui || r?.ok !== true || !Array.isArray(r.choices)) throw new Error('no keys');
      ui.choices = r.choices;
      ui.usual = Array.isArray(r.usual) ? r.usual : [];
    } catch {
      if (ui) ui.choices = false;
    }
    drawKeys();
  }

  // Beside the Bit that was tapped: over it when there is room, else under it.
  function placeBy(card, anchor) {
    const s = anchor?.isConnected ? anchor.getBoundingClientRect() : null;
    card.classList.toggle('is-centred', !s);
    if (!s) { card.style.left = card.style.top = ''; return; }
    // In layout px, the ones written back: under the interface scale's CSS zoom a rect and the
    // window read in screen px (grid/page-zoom.js), and the card landed off screen.
    const z = window.XenonPageZoom ? window.XenonPageZoom.screenPerLayoutPx() : 1;
    const r = { left: s.left / z, top: s.top / z, bottom: s.bottom / z, width: s.width / z };
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth / z - w - 8);
    const top = r.top - h - 8 >= 8 ? r.top - h - 8 : Math.min(r.bottom + 8, innerHeight / z - h - 8);
    card.style.left = Math.round(left) + 'px';
    card.style.top = Math.round(Math.max(8, top)) + 'px';
  }

  // The rows on top, drawn again when the day's thing comes, is done or goes (day.js). The notch's own Bit stays in
  // the first; the button pressed is gone, so its focus goes to the line saying what it did.
  const dayWords = () => JSON.stringify(window.BitDay?.words() || null);
  function drawNow() {
    const focused = ui.now.contains(document.activeElement);
    ui.words = dayWords();
    const ask = (question, shown, note) => { if (ui.ask) ui.ask.ask(question, ui.foot.querySelector('input'), shown, note); else act({ ask: question }); };
    const rows = window.BitPocketNow.rows(ui.told, { act, ask, button, failed, moved });
    if (ui.bit) rows[0].prepend(ui.bit);
    ui.now.replaceChildren(...rows);
    if (focused) { const line = rows.at(-1).querySelector('.bitp-line'); line.tabIndex = -1; line.focus(); }
  }

  // Taller or shorter now: placed again, so all of it stays in the window.
  const moved = () => { if (ui && !ui.sheet) placeBy(ui.card, ui.anchor); };

  function dayChanged() {
    window.BitDay?.read();
    if (dayWords() === ui.words) return;
    drawNow();
    moved();
  }

  /** @param {{ anchor?: Element, sheet?: boolean }} [o] */
  function open(o = {}) {
    if (ui) { close(); return; }
    const root = makeEl('div', 'bitp' + (o.sheet ? ' is-sheet' : ''));
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', t('mybit_pocket_title'));
    const card = makeEl('div', 'bitp-card');
    ui = { root, card, anchor: o.anchor, sheet: !!o.sheet, ac: new AbortController(), told: window.BitPocketNow.told(), now: makeEl('div', 'bitp-tells'), keysBox: makeEl('div', 'bitp-keys'), choices: null, usual: [], picking: false, minutes: null, tick: 0 };
    // The list of every key is taller than the four: placed again so it stays in the window.
    ui.edit = button('bitp-btn is-done', t('mybit_pocket_edit_done'), () => pickKeys(false));
    ui.foot = makeEl('div', 'bitp-foot');
    ui.foot.append(...footRow(), ui.edit);
    ui.now.setAttribute('aria-live', 'polite');
    drawNow();
    const notch = window.BitPocketNotch?.on() ? window.BitPocketNotch.parts(ui.now.firstChild, leave) : null; // pocket-notch.js
    ui.bit = notch?.bit;
    ui.ask = window.BitPocketAsk?.make(act);
    card.append(...(notch ? [notch.band] : []), ui.now, ui.keysBox, ...(ui.ask ? [ui.ask.box] : []), ui.foot);
    root.append(card);
    root.addEventListener('click', (e) => { if (e.target === root) leave(); }, { signal: ui.ac.signal });
    addEventListener('xenon-bit', drawKeys, { signal: ui.ac.signal }); // its keys, once its Bit is read (menu's window)
    addEventListener('xenon-bit-day', dayChanged, { signal: ui.ac.signal }); // the day's thing (day.js)
    addEventListener('xenon-bit-told', () => { drawNow(); moved(); }, { signal: ui.ac.signal }); // a step left was done
    addEventListener('xenon-bit-timer', drawKeys, { signal: ui.ac.signal }); // a timer started or stopped (timer-now.js)
    addEventListener('xenon-bit-mic', drawKeys, { signal: ui.ac.signal }); // the microphone muted or live (mic-now.js)
    addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); leave(); } }, { signal: ui.ac.signal, capture: true });
    document.body.append(root);
    if (ui.bit) window.BitApp?.mount(ui.bit, { mood: 'idle', fidgets: true, look: () => window.BitApp.personal() });
    drawKeys();
    if (!o.sheet) placeBy(card, o.anchor);
    window.BitApp?.seen?.('pocket');
    const sign = window.BitSignals?.top()?.kind;
    if (sign) window.BitApp?.seen?.(`sign.${sign}`); // which sign was seen, never what it was about
    window.BitSignals?.seen();
    window.BitDay?.read();
    window.BitTold?.tidy();
    window.BitTimer?.load(); // the menu's window has no stream: what runs now
    window.BitMic?.load(); // and whether the microphone is muted
    loadKeys().then(() => { if (ui && !o.sheet) placeBy(card, o.anchor); });
    return true;
  }

  window.BitPocket = Object.freeze({ open, close, leave, placeBy, isOpen: () => !!ui });
})();

'use strict';
// The guided setup of the person's Bit, in its room's drawer (room.js, room-panels.js). It opens by itself in
// every room that opens until it is done: right after the egg hatches and, while it is due, each time Xenon
// opens (companion.js opens the room then, and loads this file only while it is due). A new Bit is asked on
// its stage instead (birth-talk.js), so this is for a Bit from before. Its steps: where to see it (the
// dashboard's bar, and the other screens where the shell draws it), how it gets around there (a tap on an
// effect plays it on the big Bit; only where it goes onto other screens), what it can do. Done on the last
// step (prefs.setup, kept by the server, so no other screen offers it again); every choice stays in its
// settings afterwards.
(() => {
  const CAN = ['mybit_guide_can_react', 'mybit_guide_can_room', 'mybit_guide_can_chat'];
  const offered = new WeakSet(); // the rooms it opened in by itself
  let step = 0;

  /** True until the person has been through it: a hatched Bit without prefs.setup. */
  const due = (bit) => bit?.ok === true && bit.hatched === true && bit.prefs?.setup !== true;

  /** 'setup' the first time a room fills while it is due (that room only), else null. */
  function first(bit, room) {
    if (!due(bit) || !room || offered.has(room)) return null;
    offered.add(room);
    step = 0;
    return 'setup';
  }

  const line = (text) => makeEl('p', 'bitc-line', text);

  function button(text, main, onClick, h) {
    const b = makeEl('button', main ? 'bitc-seg-btn is-main' : 'bitc-seg-btn', text);
    b.type = 'button';
    b.addEventListener('click', onClick, { signal: h.signal });
    return b;
  }

  // Where: the dashboard's bar, then the other screens where the shell draws it.
  function where(bit, h, P) {
    const p = bit.prefs || {};
    return [P.placeRow(p, h), ...P.deskParts(p, h, { brief: true })];
  }

  // A tap on an effect plays it on the big Bit. On a phone the drawer covers it, so it steps aside meanwhile
  // (.is-watching, BitCompanion.css): a class, as the redraw that keeps the choice leaves it on the drawer.
  async function preview(b) {
    const sprite = b.closest('.broom')?.querySelector('.broom-bit');
    const drawer = b.closest('.broom-drawer');
    if (!sprite || !b.dataset.value || !window.BitWarp) return;
    drawer?.classList.add('is-watching');
    try { await window.BitWarp.move(sprite, b.dataset.value); } finally { drawer?.classList.remove('is-watching'); }
  }

  // How it gets around on the other screens: on foot, teleporting or staying put, and the effects.
  function moves(bit, h, P) {
    const p = bit.prefs || {};
    const warp = P.warp(p, h);
    for (const b of warp.querySelectorAll('button')) b.addEventListener('click', () => preview(b), { signal: h.signal });
    return [P.roam(p, h), line(h.say('mybit_guide_moves_line')), warp];
  }

  const can = (_bit, h) => CAN.map((key) => line(h.say(key)));

  // How it moves only where it goes onto other screens: the dashboard's Bit stays in its bar.
  const roams = (bit) => window.BitRoomDesk?.shown() === true && bit?.prefs?.desk !== 'off';
  const stepsOf = (bit) => (roams(bit) ? [[where, 'mybit_guide_where'], [moves, 'mybit_guide_moves'], [can, 'mybit_guide_can']]
    : [[where, 'mybit_guide_where'], [can, 'mybit_guide_can']]);

  // The drawer is drawn again on the next step; the focus goes to its question.
  function go(n, e, h) {
    const drawer = e.target.closest('.broom-drawer');
    step = n;
    h.redraw();
    drawer?.querySelector('[data-guide-step]')?.focus({ preventScroll: true });
  }

  function nav(at, total, h) {
    const row = makeEl('div', 'bitc-acts');
    if (at > 0) row.append(button(h.say('mybit_guide_back'), false, (e) => go(at - 1, e, h), h));
    const last = at === total - 1;
    row.append(button(h.say(last ? 'mybit_guide_done' : 'mybit_guide_next'), true, (e) => (last ? done(h) : go(at + 1, e, h)), h));
    return row;
  }

  // Done only on its last step: closed before, or with an answer that fails, it is offered again next time.
  async function done(h) {
    h.close();
    const out = await h.post('/api/bit/prefs', { setup: true });
    if (out.ok) h.told(out);
  }

  /**
   * The setup drawer at its current step.
   * @param {object} bit the server's view of the Bit (GET /api/bit)
   * @param {{ say: Function, num: Function, post: Function, told: Function, redraw: Function, close: Function,
   *   signal: AbortSignal }} h the room's hands
   * @returns {{ title: string, body: HTMLElement } | null}
   */
  function build(bit, h) {
    const P = window.BitPanels?.parts;
    if (!P || !bit?.hatched) return null;
    const steps = stepsOf(bit);
    const at = Math.min(step, steps.length - 1);
    const [draw, ask] = steps[at];
    const part = makeEl('section', 'bitc-part');
    const question = makeEl('h3', 'bitc-part-title', h.say(ask));
    question.tabIndex = -1;
    question.dataset.guideStep = String(at);
    part.append(line(h.say('mybit_guide_step', { n: h.num(at + 1), total: h.num(steps.length) })), question, ...draw(bit, h, P));
    const body = makeEl('div', 'broom-panel-body');
    body.append(part, nav(at, steps.length, h));
    return { title: h.say('mybit_guide_title'), body };
  }

  window.BitSetup = Object.freeze({ due, first, build });
})();

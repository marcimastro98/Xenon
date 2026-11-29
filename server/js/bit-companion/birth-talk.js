'use strict';
// A new Bit's first talk, on its birth stage (birth.js) right after its hello: its name, its page on
// xenon-app.com (a Bit born with the hub's number is there by default, server/bit/publish.js showNew: it says so,
// and a tap hides it), where it stands in the dashboard (the pictures of the two top bars, bar-pick.js) and, where
// the shell draws it on the desktop (room-desk.js), whether it also goes out onto the other screens, which ones and
// how it gets around there. With no dashboard ("widgets only") no bar.
// One short question at a time in its own words, and a tap answers and moves on. Each answer is saved when it
// is given, through the same routes as its room, so Esc leaves with what is chosen so far; the room's drawer
// has every choice afterwards.
(() => {
  const NAME_MAX = 24; // server/bit: a longer name is refused
  const SETTLE_MS = 600; // the hello moved on by itself: a tap meant for its Next may land on the name's

  const prefsNow = () => window.BitApp?.state()?.prefs || {};
  const outside = () => window.BitRoomDesk?.shown() === true;
  // 'Widgets only': no dashboard to stand in, so after its name it asks only about the desktop, where the hidden
  // page that replaces the dashboard draws it (desk-driver.js).
  const noDashboard = () => window.UsageMode?.widgetsOnly(typeof hubSettings !== 'undefined' && hubSettings ? hubSettings.usageMode : '') === true;
  // Only a Bit with the hub's number has a page on the site.
  const hasPage = () => { const b = window.BitApp?.state(); return !!(b?.number && !b.local); };
  // What comes after its page, and after its name; null: the talk ends there.
  const afterSite = () => (noDashboard() ? (outside() ? ask : null) : bar);
  const afterName = () => (hasPage() ? site : afterSite());
  const goOn = (t, step) => (step ? go(t, step) : t.end.done());

  function button(cls, text, onClick, signal) {
    const b = makeEl('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', onClick, { signal });
    return b;
  }

  // Its name: Next keeps the one it has when the field is left empty or unchanged.
  function name(t) {
    const { say, post, told, note, signal } = t.u.hands;
    const had = window.BitApp?.state()?.name || '';
    const form = makeEl('form', 'bbirth-name');
    const input = makeEl('input', 'bbirth-name-input');
    Object.assign(input, { type: 'text', maxLength: NAME_MAX, value: had, placeholder: say('mybit_name_hint'), autocomplete: 'off', spellcheck: false });
    input.setAttribute('aria-label', say('mybit_name'));
    const next = makeEl('button', 'bitc-seg-btn is-main', say(afterName() ? 'mybit_guide_next' : 'mybit_guide_done'));
    next.type = 'submit';
    form.append(input, next);
    const shown = performance.now();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const value = input.value.trim();
      // Its Next sits where the hello's did: that tap, a moment late, does not skip the name (28 Nov 2026).
      if (!value && t.auto && performance.now() - shown < SETTLE_MS) return;
      if (value && value !== had) {
        const out = await post('/api/bit/name', { name: value });
        if (!out.ok) { note(say(out.error === 'bad_name' ? 'mybit_name_bad' : 'mybit_save_failed')); input.focus(); return; }
        told(out);
      }
      note('');
      goOn(t, afterName());
    }, { signal });
    return { line: say('mybit_talk_name'), parts: [form], focus: input };
  }

  // Its page on the site: up already (it says so; Hide me takes it down), or, when that did not go through, a
  // question. Either answer is saved before it moves on; one that fails stays, with its note.
  function site(t) {
    const { say, num, post, told, note, signal } = t.u.hands;
    const bit = window.BitApp?.state() || {};
    const shown = bit.shown === true;
    const answer = async (want) => {
      let out = await post('/api/bit/publish', { public: want });
      // Not now with no hub: it is not on the site anyway, so the answer is kept here alone.
      if (!out.ok && !want && !shown && out.error !== 'taken_down') out = await post('/api/bit/prefs', { siteAsked: true });
      if (out.ok) told(out);
      else if (out.bit) told({ ok: true, bit: out.bit });
      if (!out.ok && out.error !== 'taken_down') { note(say(want || shown ? 'mybit_site_failed' : 'mybit_save_failed')); return; }
      // Taken off the site by Xenon: it says why, and the talk goes on.
      note(out.ok ? '' : say('mybit_site_taken_down'));
      goOn(t, afterSite());
    };
    const keep = button('bitc-seg-btn is-main', say(shown ? 'mybit_talk_site_keep' : 'mybit_talk_site_show'), () => (shown ? goOn(t, afterSite()) : answer(true)), signal);
    const away = button('bitc-seg-btn', say(shown ? 'mybit_talk_site_hide' : 'mybit_site_later'), () => answer(false), signal);
    const acts = makeEl('div', 'bitc-acts');
    acts.append(away, keep);
    return { line: say(shown ? 'mybit_talk_site_on' : 'mybit_talk_site_ask', { n: num(bit.number) }), parts: [acts], focus: keep };
  }

  // Where it stands in the dashboard: one tap on a picture, or Hidden, and on.
  function bar(t) {
    const { say } = t.u.hands;
    const P = window.BitPanels?.parts;
    const named = window.BitApp?.state()?.name;
    const line = named ? say('mybit_talk_bar_named', { name: named }) : say('mybit_talk_bar');
    const picked = () => (outside() ? go(t, ask) : t.end.done());
    const box = window.BitBarPick && P
      ? window.BitBarPick.build(prefsNow(), t.u.hands, { title: say('mybit_in_dashboard'), setPref: P.setPref, picked })
      : null;
    if (!box) return { line, parts: [button('bitc-seg-btn is-main', say('mybit_guide_next'), picked, t.u.hands.signal)] };
    return { line, parts: [box], focus: box.querySelector('[aria-pressed="true"]') || box.querySelector('button') };
  }

  // This Bit, live, in a drawing.
  function liveBit(cls) {
    const node = makeEl('span', `bbirth-desk-bit ${cls}`);
    const hold = window.BitApp ? window.BitApp.TILE_HOLD.filter((n) => n !== 'overlay-frozen') : [];
    window.BitApp?.mount(node, { mood: 'idle', fidgets: true, look: () => window.BitApp.personal(), hold });
    return node;
  }

  // What each answer means, drawn: the dashboard's screen with Bit in its bar, and another screen with a bar
  // along its bottom (a taskbar, a Dock) where Bit walks only when it goes out. With one screen in all (a
  // laptop alone) the dashboard is a window on it, over that bar. Drawn, not shot, so it reads the same on
  // every system.
  const alone = () => window.BitRoomDesk?.alone() === true;
  // A Mac with a notch: out there it lives in the black around the camera (bit_desk/island.rs), which the
  // picture shows growing a wing each side when it does.
  const notched = () => window.BitRoomDesk?.notched?.() === true && prefsNow().deskNotch !== false;

  function deskPicture(out) {
    const pic = makeEl('span', 'bbirth-desk-pic');
    pic.setAttribute('aria-hidden', 'true');
    if (noDashboard()) return bareScreen(pic, out);
    const dash = makeEl('span', alone() ? 'bbirth-desk-win' : 'bbirth-desk-scr is-dash');
    const top = makeEl('span', 'bbirth-desk-top');
    top.append(liveBit('is-bar'));
    const tiles = makeEl('span', 'bbirth-desk-tiles');
    tiles.append(...[0, 1, 2].map(() => makeEl('i', '')));
    dash.append(top, tiles);
    const other = makeEl('span', alone() ? 'bbirth-desk-scr is-one' : 'bbirth-desk-scr is-other');
    const task = makeEl('span', 'bbirth-desk-task');
    task.append(...[0, 1, 2, 3, 4].map(() => makeEl('i', '')));
    other.append(task);
    if (alone()) other.prepend(dash);
    if (notched()) other.append(makeEl('span', out ? 'bbirth-desk-notch is-island' : 'bbirth-desk-notch'));
    if (out) other.append(liveBit(notched() ? 'is-notch' : 'is-task'));
    pic.append(...(alone() ? [other] : [dash, other]));
    return pic;
  }

  // 'Widgets only': a screen with its bar (or its notch) and nothing of the dashboard's.
  function bareScreen(pic, out) {
    const scr = makeEl('span', 'bbirth-desk-scr is-one');
    const task = makeEl('span', 'bbirth-desk-task');
    task.append(...[0, 1, 2, 3, 4].map(() => makeEl('i', '')));
    scr.append(task);
    if (notched()) scr.append(makeEl('span', out ? 'bbirth-desk-notch is-island' : 'bbirth-desk-notch'));
    if (out) scr.append(liveBit(notched() ? 'is-notch' : 'is-task'));
    pic.append(scr);
    return pic;
  }

  // The question's line: out of the dashboard, or onto the desktop when there is none; in the notch on a Mac.
  function askLine() {
    if (noDashboard()) return notched() ? 'mybit_talk_desk_free_notch' : 'mybit_talk_desk_free';
    if (notched()) return alone() ? 'mybit_talk_desk_notch_one' : 'mybit_talk_desk_notch';
    return alone() ? 'mybit_talk_desk_one' : 'mybit_talk_desk';
  }

  // Whether it goes out onto the other screens too (a new Bit does, prefs desk 'all'): two pictures to tap.
  function ask(t) {
    const { say, signal } = t.u.hands;
    const P = window.BitPanels?.parts;
    const card = (out, key, onClick) => {
      const b = button(`bbirth-desk-card${out ? ' is-main' : ''}`, '', onClick, signal);
      b.append(deskPicture(out), makeEl('span', 'bbirth-desk-name', say(key)));
      return b;
    };
    const yes = card(true, noDashboard() ? 'mybit_talk_desk_yes_free' : 'mybit_talk_desk_yes', async () => {
      if (prefsNow().desk === 'off') await P?.setPref({ desk: 'all' }, t.u.hands);
      go(t, how);
    });
    const no = card(false, noDashboard() ? 'mybit_talk_desk_no_free' : 'mybit_talk_desk_no', async () => { await P?.setPref({ desk: 'off' }, t.u.hands); t.end.done(); });
    const row = makeEl('div', 'bbirth-desk');
    row.append(no, yes);
    return { line: say(askLine()), parts: [row], focus: yes };
  }

  // Out there: which screens (all of them to begin with, and only when there are two to pick from) and how
  // it gets around; then Done.
  function howParts(t) {
    const P = window.BitPanels?.parts;
    const p = prefsNow();
    return { where: window.BitRoomDesk?.screensOf(p, t.u.hands, { setPref: P?.setPref }) || null, moves: P?.roam(p, t.u.hands) || null };
  }
  const howRows = (t) => Object.values(howParts(t)).filter(Boolean);

  function how(t) {
    const { say, signal } = t.u.hands;
    const { where, moves } = howParts(t);
    t.rows = makeEl('div', 'bbirth-rows');
    t.rows.append(...[where, moves].filter(Boolean));
    const acts = makeEl('div', 'bitc-acts');
    acts.append(button('bitc-seg-btn is-main', say('mybit_guide_done'), () => t.end.done(), signal));
    // Nothing else says it can be moved or sized; in the notch, that it stays there and where the Dock is chosen.
    const tip = makeEl('p', 'bbirth-tip', say(notched() ? 'mybit_talk_notch_tip' : alone() ? 'mybit_talk_drag_one' : 'mybit_talk_drag'));
    // With no screen to pick, it asks only how it moves: "where do I go" with nothing to choose read wrong.
    return { line: say(where ? 'mybit_talk_how' : 'mybit_talk_how_one'), parts: [t.rows, tip, acts], focus: t.rows.querySelector('button') };
  }

  // One step on the stage: its line in the balloon over its head, then what answers it; the focus on the first answer.
  function go(t, step) {
    t.rows = null;
    const view = step(t);
    const box = makeEl('section', 'bbirth-where bbirth-talk');
    box.append(...view.parts);
    t.u.bubble.replaceChildren(makeEl('p', 'bbirth-say', view.line));
    t.u.words.replaceChildren(t.u.title, box, t.u.note);
    if (step !== name) t.u.player?.play('hop');
    view.focus?.focus({ preventScroll: true });
  }

  // A choice saved (the server's word): the rows again, since the screens follow what is picked, with the
  // focus back on the same button.
  function heard(t) {
    if (!t.rows) return;
    const at = [...t.rows.querySelectorAll('button')].indexOf(document.activeElement);
    t.rows.replaceChildren(...howRows(t));
    if (at >= 0) t.rows.querySelectorAll('button')[at]?.focus({ preventScroll: true });
  }

  /**
   * Starts the talk on the stage, from its name.
   * @param {{ bubble: HTMLElement, words: HTMLElement, title: HTMLElement, note: HTMLElement, player?: { play: Function } | null,
   *   hands: { say: Function, num: Function, post: Function, told: Function, note: Function, signal: AbortSignal } }} u the stage
   * @param {{ done: () => void }} end what Done, or an answer that ends it, calls: the stage leaves
   * @param {{ auto?: boolean }} [opts] auto: the hello moved on by itself, not by its Next
   * @returns {{ heard: () => void }} to be told when the Bit's state changes
   */
  function start(u, end, opts = {}) {
    const t = { u, end, rows: null, auto: opts.auto === true };
    go(t, name);
    return { heard: () => heard(t) };
  }

  window.BitBirthTalk = Object.freeze({ start });
})();

'use strict';
// The first rows of Bit's pocket (pocket.js): what Bit has to tell now (signals.js) with the one thing to do about it,
// then a step the person left for later (ai/bit-told.js), then the one thing it tells today about this PC (day.js).
// With none of them, what it is doing.
(() => {
  const say = (key, vars = {}) => String(t(key)).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  const pick = (keys) => keys[Math.floor(Math.random() * keys.length)];

  // What each sign says, and what may be done about it.
  const NOW = Object.freeze({
    done: { line: 'mybit_sig_done' },
    ask: { line: 'mybit_sig_ask' },
    soon: { line: 'mybit_sig_soon', plain: 'mybit_sig_soon_plain' },
    bell: { line: 'mybit_sig_bell', go: 'mybit_sig_bell_more', act: (v) => ({ run: { type: 'timerStart', label: v.label || 'Bit', minutes: '5' } }) },
    disk: { line: 'mybit_sig_disk', go: 'mybit_sig_disk_go', act: (v) => ({ ask: say('mybit_sig_disk_q', v) }) },
  });

  // What it is doing, in a line of its own, when it has nothing to tell: one picked at random each time.
  const DOING = Object.freeze({
    game: ['mybit_doing_game_1', 'mybit_doing_game_2'],
    code: ['mybit_doing_code_1', 'mybit_doing_code_2', 'mybit_doing_code_3', 'mybit_doing_code_4'],
    sleep: ['mybit_doing_sleep_1', 'mybit_doing_sleep_2'],
    idle: ['mybit_doing_idle_1', 'mybit_doing_idle_2', 'mybit_doing_idle_3'],
  });

  // Born today: it says what it will do from now on (server/bit-daily/).
  function meetsThePc() {
    const bit = window.BitApp?.state();
    return bit?.hatched === true && bit.prefs?.daily !== false && new Date(bit.born).toDateString() === new Date().toDateString();
  }

  function doing() {
    if (meetsThePc()) return t('bitday_first');
    const moments = window.BitMoments;
    if (moments?.gaming?.()) return t(pick(DOING.game));
    const who = moments?.working?.() ? moments.workingWith?.() : '';
    if (who) return say(pick(DOING.code), { who });
    return t(pick(moments?.pace?.() === 'asleep' ? DOING.sleep : DOING.idle));
  }

  function rowOf(cls, line, kind) {
    const row = makeEl('div', cls);
    const sign = kind && window.BitSigns?.svg(kind);
    if (sign) row.append(sign);
    row.append(makeEl('p', 'bitp-line', line));
    return row;
  }

  function signRow(sign, { act, button }) {
    const said = NOW[sign.kind];
    const row = rowOf('bitp-now', say(said.plain && !sign.vars?.title ? said.plain : said.line, sign.vars), sign.kind);
    if (said.go) row.append(button('bitp-btn is-main', t(said.go), () => act(said.act(sign.vars))));
    return row;
  }

  function leftRow({ act, button }, under) {
    const msg = window.BitTold?.unfinished();
    if (!msg) return null;
    const row = rowOf('bitp-now', msg.title);
    row.append(button(under ? 'bitp-btn' : 'bitp-btn is-main', t('rn_see'), () => act({ again: msg })));
    return row;
  }

  // The pictures its button found: a tap opens one on the PC. One that is gone meanwhile leaves its place.
  function pictures(ids, { button, failed }) {
    const strip = makeEl('div', 'bitp-pics');
    ids.forEach((id, i) => {
      const b = button('bitp-pic', '', async () => { if ((await window.BitDay.openPicture(id)).ok === false) failed(); });
      b.setAttribute('aria-label', say('bitday_open_picture', { n: i + 1 }));
      b.append(Object.assign(makeEl('img'), { alt: '', decoding: 'async', onerror: () => b.remove(), src: window.BitDay.picture(id) }));
      strip.append(b);
    });
    return strip;
  }

  // Its button does it here and now, without the AI; its question goes to Bit's AI and is answered in the pocket.
  // `under` a sign with a button of its own, its button is a plain one: that sign comes first.
  function dayRow(pocket, under) {
    const { act, ask, button, failed } = pocket;
    const D = window.BitDay;
    const words = D?.words();
    if (!words) return null;
    const row = rowOf('bitp-now is-day', words.line, 'day');
    const answers = makeEl('div', 'bitp-answers');
    // Marked, not disabled: a disabled button lets go of the keyboard's focus.
    let busy = false;
    const wait = (on) => { busy = on; answers.setAttribute('aria-busy', String(on)); };
    function showPictures(ids) {
      const focused = answers.contains(document.activeElement);
      const strip = pictures(ids, pocket);
      answers.before(strip);
      answers.firstChild.remove();
      if (!answers.children.length) answers.remove();
      if (focused) strip.firstChild.focus();
      pocket.moved();
    }
    const press = async (what) => {
      if (busy) return;
      wait(true);
      const out = await D.did(what); // done, the row is drawn again as it stands now ('xenon-bit-day')
      wait(false);
      if (out.open) act({ open: out.open });
      else if (out.pics) showPictures(out.pics);
      else if (!out.ok) failed();
    };
    if (words.go) answers.append(button(under ? 'bitp-btn' : 'bitp-btn is-main', words.go, () => press('go')));
    if (words.undo) answers.append(button('bitp-btn', words.undo, () => press('undo')));
    if (words.ask) answers.append(button('bitp-btn', words.ask, () => { D.did('why'); ask(words.question, words.ask, words.note); }));
    if (answers.children.length) row.append(answers);
    return row;
  }

  /** What it has to tell as the pocket opens: read then, its line stays until the pocket closes. */
  function told() {
    const top = window.BitSignals?.top();
    return top && NOW[top.kind] ? top : null;
  }

  /**
   * @param {{ kind: string, vars: any } | null} sign what told() answered as the pocket opened
   * @param {{ act: (what: object) => void, ask: (question: string, shown: string, note: string) => void, failed: () => void,
   *   moved: () => void, button: (cls: string, text: string, onClick: () => void) => HTMLElement }} pocket
   *   moved: a row is taller now
   * @returns {HTMLElement[]} one to three rows
   */
  function rows(sign, pocket) {
    const pressed = !!sign && !!NOW[sign.kind].go;   // one main button at a time: the first row that has one
    const left = leftRow(pocket, pressed);
    const all = [sign && signRow(sign, pocket), left, dayRow(pocket, pressed || !!left)].filter(Boolean);
    return all.length ? all : [rowOf('bitp-now is-quiet', doing())];
  }

  window.BitPocketNow = Object.freeze({ told, rows });
})();

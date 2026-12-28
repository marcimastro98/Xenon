// docs/bit-square/now.js: what is happening on the square, beside it: a few places, each kept until its
// scene ends, and a press goes there. Names come from the hub: text, never markup. Needs crowd.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const V = S.life;
  const { now, say, num } = S.words;
  const SLOTS = 3;
  const EVERY = 0.8; // seconds between two looks at what goes on
  const list = document.getElementById('sq-now');
  const count = document.getElementById('sq-count');

  let visit = () => {};
  let told = -EVERY;
  const rows = Array.from({ length: SLOTS }, () => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    const row = { li, button, event: null };
    button.addEventListener('click', () => row.event && visit(row.event.a));
    li.append(button);
    li.hidden = true;
    list.append(li);
    return row;
  });

  const bold = (a) => {
    const name = document.createElement('b');
    name.textContent = a.bit.label;
    return name;
  };
  function write(row, event) {
    row.event = event;
    row.button.replaceChildren(...now(event.say).map((part) => part.text ?? bold(part.name === 'other' ? event.other : event.a)));
    row.li.hidden = false;
  }
  // One's own Bit, then what a paid thing does, take the place of the rest; Xenon's own Bits come last.
  const weight = (e) => (e.a.bit.house ? -1 : (e.a.me ? 2 : 0) + (e.a.bit.star ? 1 : 0));
  const full = (e) => e.a.bit.house && rows.some((r) => r.event?.a.bit.house); // one of them is enough
  function look(all) {
    if (V.t - told < EVERY) return;
    told = V.t;
    for (const row of rows) if (row.event && !V.events.includes(row.event)) row.event = null;
    const news = V.events.filter((e) => !rows.some((r) => r.event?.a === e.a)).sort((p, q) => weight(q) - weight(p));
    for (const e of news) {
      if (full(e)) continue;
      const row = rows.find((r) => !r.event) || rows.find((r) => weight(r.event) < Math.min(1, weight(e)));
      if (!row) break;
      write(row, e);
    }
    const text = all ? say('count', { out: num(S.crowd.shown()), all: num(all) }) : '';
    if (count.textContent !== text) count.textContent = text;
  }
  S.now = Object.freeze({
    look,
    onVisit: (go) => {
      visit = go;
    },
  });
})();

'use strict';

// Bit tells once what this PC's hardware can do with Xenon: the screen on the pump, the lights, the
// fans, those found here and not used yet (js/first-run/gear.js). For whoever has had Xenon since before
// the first run showed it, and for a first run that went by before the PC had answered. The card is the
// first run's own step in small: the same picture, the same switches that light the real thing. Told once
// per PC (`gear` in the hints, js/xenon-hints.js); a PC with nothing to show is not marked, so a pump
// bought next year is still told about.
// A part left on that needs its page gets a key that opens it, here after Done and, after the first run,
// in a card of its own (gear.js fileNext).
// Loaded by js/bit-companion/companion.js on the PC's own dashboard, and by screen-alerts.html for "widgets only".
(() => {
  const ID = 'gear:found';
  const HINT = 'gear';
  const t = (key, words) => {
    const v = typeof window.t === 'function' ? window.t(key) : '';
    return v && v !== key ? v : words;
  };
  const Gear = () => window.XenonGear;

  /** Only what is still to be shown: a part used meanwhile is left out. */
  const left = (gear) => {
    const ids = gear ? Gear().toShow(gear) : [];
    return ids.length ? Object.fromEntries(Gear().PARTS.map((id) => [id, ids.includes(id) ? gear[id] : null])) : null;
  };

  const NAMES = { pump: ['gear_part_pump', 'a screen on your pump'], lights: ['gear_part_lights', 'RGB lights'], fans: ['gear_part_fans', 'fans'] };

  // It names what was found: "a few things" left people asking which ones.
  const words = (gear) => {
    const ids = Gear().toShow(gear);
    if (ids.length === 1) return t(`gear_card_text_${ids[0]}`, 'I looked at your PC and found something Xenon can use.');
    const parts = new Intl.ListFormat(typeof lang === 'string' ? lang : 'en').format(ids.map((id) => t(...NAMES[id])));
    return t('gear_card_text', 'I looked at your PC and found {parts}. Try here what Xenon can do with them: a second tap puts everything back.').replace('{parts}', () => parts);
  };

  // ── What is left to do ─────────────────────────────────────────
  const KEYS = { pump: ['gear_next_pump', 'Set up the pump'], lights: ['gear_next_lights', 'Set up the lights'], fans: ['gear_next_fans', 'Set up the fans'] };

  // One done, the others are told again another day.
  function keysOf(gear, ids, close) {
    const box = makeEl('div', 'bm-answers');
    box.append(...ids.map((id) => {
      const key = makeEl('button', 'bm-answer', t(...KEYS[id]));
      key.type = 'button';
      if (ids.length > 1) key.append(makeEl('small', '', Gear().needOf(gear, id)));
      key.addEventListener('click', () => {
        const over = window.BitMessages.surface === 'screen';
        close();
        Gear().fileNext(gear, ids.filter((other) => other !== id), over);
        Gear().openPage(gear, id, over);
      });
      return key;
    }));
    return box;
  }

  // The open card says what is left: its own title and words, whatever it was about before.
  function tellNext(body, gear, ids, close) {
    const words = Gear().nextWords(gear, ids);
    const card = body.parentElement;
    card.setAttribute('aria-label', words.title);
    card.querySelector('.bm-title').textContent = words.title;
    body.replaceChildren(makeEl('p', 'bm-text', words.body));
    body.after(keysOf(gear, ids, close));
  }

  // Asked again as it opens: a part may be set up already, or gone.
  function drawNext(body, close, asked) {
    Gear().read(true).then((all) => {
      if (!all || !body.isConnected) return;
      const gear = left(all);
      const ids = asked.filter((id) => gear?.[id]);
      if (ids.length) tellNext(body, gear, ids, close); else close();
    });
    return null;
  }

  // ── The card ───────────────────────────────────────────────────
  function draw(body, _foot, close, msg) {
    const asked = Gear().nextOf(msg.id);
    if (asked.length) return drawNext(body, close, asked);
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'bm-go';
    go.textContent = t('gear_card_done', 'Done');
    go.hidden = true;
    let done = close;
    go.addEventListener('click', () => done());
    // Asked again as it opens: it may have waited days.
    Gear().read(true).then(async (all) => {
      const gear = left(all);
      if (!gear || !await Gear().prepare() || !body.isConnected) return;
      const picture = window.XenonGearPicture.create(gear);
      const rows = window.XenonGearRows.create(gear, { tr: t, el: makeEl, onPick: (ids) => picture.pick(ids) });
      const box = makeEl('div', 'fg-card');
      box.append(picture.node, rows.node);
      body.append(box);
      go.hidden = false;
      done = () => {
        const ids = Gear().pagesOf(gear, rows.picks());
        picture.stop();
        if (!ids.length) { close(); return; }
        go.remove();
        tellNext(body, gear, ids, close);
      };
    });
    return go;
  }

  /** Is there still something to do in this card? The chat keeps it only then (js/ai/bit-told.js). */
  async function again(msg) {
    const gear = left(await Gear().read(true));
    const asked = Gear().nextOf(msg.id);
    return !!gear && (!asked.length || asked.some((id) => gear[id]));
  }

  // ── Filing ─────────────────────────────────────────────────────
  async function fileIfDue() {
    const M = window.BitMessages;
    if (!M || window.UsageAsk?.shouldAsk() || window.SurfacePicker?.shouldAsk() || document.querySelector('.ua-overlay')) return;   // the first run shows them itself
    const seen = await window.XenonHints?.seen(true);
    if (!seen || seen.includes(HINT)) return;
    const gear = left(await Gear().read());
    if (!gear) return;
    const text = words(gear);
    await window.XenonHints.once(HINT, () => M.file([{
      id: ID, kind: 'gear', surface: 'dashboard', title: t('gear_card_title', 'Your PC can do more than you see'), line: M.firstLine(text), body: text,
    }]));
  }

  function init() {
    window.BitMessages?.kind('gear', { extra: draw, again, card: { quiet: 'bm_not_now' } });
    if (window.BitMessages?.surface === 'screen') return;   // the picture needs a dashboard: here only what is left to do
    const cards = window.XenonStartupCards;
    if (typeof cards?.whenReady === 'function') cards.whenReady(fileIfDue); else fileIfDue();
  }

  if (document.readyState === 'complete') init();
  else addEventListener('load', init, { once: true });
})();

'use strict';

// Bit tells once what this PC's hardware can do with Xenon: the screen on the pump, the lights, the
// fans, those found here and not used yet (js/first-run/gear.js). For whoever has had Xenon since before
// the first run showed it, and for a first run that went by before the PC had answered. The card is the
// first run's own step in small: the same picture, the same switches that light the real thing. Its
// button opens the page of what still needs one. Told once per PC (`gear` in the hints, js/xenon-hints.js);
// a PC with nothing to show is not marked, so a pump bought next year is still told about.
// Loaded by js/bit-companion/companion.js on the PC's own dashboard.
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

  const words = (gear) => {
    const one = Gear().toShow(gear);
    if (one.length > 1) return t('gear_card_text', 'I looked at your PC and found things Xenon can light up. Try them here: a second tap puts everything back.');
    return t(`gear_card_text_${one[0]}`, t('gear_card_text', 'I looked at your PC and found something Xenon can light up.'));
  };

  // ── The card ───────────────────────────────────────────────────
  function draw(body, _foot, close) {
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
      const picture = window.XenonGearPicture.create(gear, t);
      const rows = window.XenonGearRows.create(gear, { tr: t, el: makeEl, onPick: (ids) => picture.pick(ids) });
      const box = makeEl('div', 'fg-card');
      box.append(picture.node, rows.node);
      body.append(box);
      go.hidden = false;
      done = () => {
        const page = Gear().pagesOf(gear, rows.picks())[0];
        picture.stop();
        close();
        if (page) Gear().openPage(gear, page);
      };
    });
    return go;
  }

  // ── Filing ─────────────────────────────────────────────────────
  async function fileIfDue() {
    const M = window.BitMessages;
    if (!M || window.UsageAsk?.shouldAsk() || document.querySelector('.ua-overlay')) return;   // the first run shows them itself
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
    window.BitMessages?.kind('gear', { extra: draw, card: { quiet: 'bm_not_now' } });
    const cards = window.XenonStartupCards;
    if (typeof cards?.whenReady === 'function') cards.whenReady(fileIfDue); else fileIfDue();
  }

  if (document.readyState === 'complete') init();
  else addEventListener('load', init, { once: true });
})();

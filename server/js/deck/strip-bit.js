// The person's own Bit on the strip under a Deck's keys (now-strip.js): it dances while music plays, wears
// its headset during a call and takes its camera while the screen is recorded or live, and like every Bit of
// theirs works beside Claude Code and shows what it has to tell (js/bit-companion/moments.js). Every quarter
// of an hour it goes to sit on an empty key for a minute, never on one with something to press.
// Off with one switch in its room (prefs.deck). A page without BitApp (a Deck in its own window) has none.
// window.DeckStripBit.
'use strict';

(() => {
  const DANCE = ['dance', 'sway', 'headbang', 'shuffle', 'moonwalk', 'whistle'];
  const CALM = ['doubleBlink', 'lookAround', 'antennaSpark', 'wink', 'stretch', 'yawn', 'wave', 'hop'];
  const WEARS = { call: 'headset', muted: 'headset', live: 'camera', rec: 'camera' };   // what goes on -> its thing for it
  const VISIT_EVERY_MS = 15 * 60 * 1000;
  const VISIT_MS = 60 * 1000;
  let timer = 0;
  let visit = null;   // { host, strip, timer }

  const bitNow = () => window.BitApp?.state() || null;
  const wanted = () => { const bit = bitNow(); return !!(bit?.hatched && bit.prefs?.deck !== false); };
  const make = (tag, cls) => Object.assign(document.createElement(tag), { className: cls });

  // What it wears, with its thing for what is going on over it.
  const looks = new Map();   // the look of each outfit, kept: a player reads it at every frame
  function lookFor(np) {
    const A = window.BitApp;
    const extra = np.dataset.bitWears || '';
    if (!extra) return A.personal();
    const worn = [...(bitNow()?.worn || []), extra];
    const key = `${bitNow()?.seed}|${worn.join()}`;
    if (!looks.has(key)) { looks.clear(); looks.set(key, A.dressed(worn)); }
    return looks.get(key) || A.personal();
  }

  const dancing = () => typeof mediaData !== 'undefined' && mediaData?.playbackStatus === 'Playing';

  // Its moves between one thing and the next: to the music, or small ones and what its own things are for.
  function movesOf(np) {
    const D = window.Xenon?.bitDirector;
    const acts = (lookFor(np)?.ids || []).map((id) => D?.actOf(id)?.id).filter(Boolean);
    return dancing() ? [...DANCE, ...acts] : [...CALM, ...acts];
  }

  function stand(host, np) {
    host.moves = [];   // the player reads this same list before every move
    window.BitApp.mount(host, { mood: 'idle', fidgets: host.moves, look: () => lookFor(np) });
    host.moves.push(...movesOf(np));
    window.BitSigns?.paint();
  }

  /** Puts it on a strip just built, or takes it off one: now that it hatched, or its switch changed. */
  function join(np) {
    let host = np.querySelector('.deck-np-bit');
    if (!wanted()) { if (visit?.strip === np) back(); host?.parentNode.remove(); np.classList.remove('has-bit'); sizes.unobserve(np); return; }
    if (host) return;
    host = make('button', 'deck-np-bit');
    host.type = 'button';
    host.setAttribute('data-own-bit', '');
    host.setAttribute('aria-label', typeof window.t === 'function' ? window.t('mybit_open') : 'Bit');
    host.addEventListener('click', (e) => { e.stopPropagation(); window.BitCompanion?.tap(host); });
    const seat = make('div', 'deck-np-seat');
    seat.append(host);
    np.insertBefore(seat, np.querySelector('.deck-np-actions'));
    np.classList.add('has-bit');
    stand(host, np);
    sizes.observe(np);
    if (!timer) timer = setInterval(goSit, VISIT_EVERY_MS);
  }

  /** The music started or stopped, or something began or ended: `ids`, what the strip says is going on. */
  function heard(np, ids) {
    if (ids) np.dataset.bitWears = ids.map((id) => WEARS[id]).find(Boolean) || '';
    const host = np.querySelector('.deck-np-bit');
    const now = `${dancing()}|${np.dataset.bitWears || ''}|${bitNow()?.worn}`;
    if (!host?.moves || host.dataset.now === now) return;   // told at every word on the media: only a change counts
    host.dataset.now = now;
    host.moves.splice(0, host.moves.length, ...movesOf(np));
    window.BitApp?.playerFor(host)?.refresh();
  }

  // What goes on comes first: a chip with no room of its own wraps out of sight (DeckPanelNow.css), but still
  // asks for the room, so it steps out of the row and the Bit has what is left, unless the title needs it to be
  // read whole. Looked at again when a word changes length or the strip its size.
  const sizes = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      if (target.isConnected) fit(target, true);
      else sizes.unobserve(target);
    }
  });
  function fit(np, again = false) {
    if (!np.classList.contains('has-bit')) return;
    const chips = [...np.querySelectorAll('.deck-now-chip')];
    const title = np.querySelector('.deck-np-title');
    const now = `${title?.textContent}|${np.classList.contains('is-idle')}|${chips.map((c) => `${c.dataset.now}${c.textContent.length}`)}`;
    if (np.dataset.fit === now && !again) return;
    np.dataset.fit = now;
    np.classList.remove('is-full');
    for (const c of chips) c.classList.remove('is-out');
    const out = chips.filter((c) => c.offsetTop > chips[0].offsetTop);
    for (const c of out) c.classList.add('is-out');
    np.classList.toggle('is-full', !!title && title.scrollWidth > title.clientWidth);
  }

  // ── On an empty key ──
  function back() {
    if (!visit) return;
    clearTimeout(visit.timer);
    visit.host.remove();
    visit.strip.classList.remove('is-away');
    document.removeEventListener('pointerdown', back, true);
    visit = null;
    window.BitApp?.sweep();
  }

  function goSit() {
    back();
    const strips = [...document.querySelectorAll('.deck-np.has-bit')].filter((np) => np.offsetParent && window.BitApp.playerFor(np.querySelector('.deck-np-bit'))?.running);
    if (!strips.length) { if (!document.querySelector('.deck-np.has-bit')) { clearInterval(timer); timer = 0; } return; }
    const np = strips[0];
    const player = window.BitApp.playerFor(np.querySelector('.deck-np-bit'));
    const free = [...(np.closest('.deck-device')?.querySelectorAll('.deck-grid > .deck-key.is-empty:not(.is-editing)') || [])];
    if (player.pace !== 'live' || player.mood !== 'idle' || !free.length) return;
    const host = make('span', 'deck-key-bit');
    host.setAttribute('data-own-bit', '');
    host.setAttribute('aria-hidden', 'true');
    free[Math.floor(Math.random() * free.length)].append(host);
    stand(host, np);
    window.BitApp.playerFor(host)?.play('hello');
    np.classList.add('is-away');
    // A press anywhere is someone at work: it goes back at once, out of the way.
    document.addEventListener('pointerdown', back, true);
    visit = { host, strip: np, timer: setTimeout(back, VISIT_MS) };
  }

  addEventListener('xenon-bit', () => {
    looks.clear();
    document.querySelectorAll('.deck-np').forEach((np) => { if (!np.closest('.deck-style-preview-root')) { join(np); heard(np); } });
  });

  window.DeckStripBit = Object.freeze({ join, heard, fit, goSit });
})();

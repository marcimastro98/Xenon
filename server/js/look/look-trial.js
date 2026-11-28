'use strict';
// "Try it on my screen", the new look's sheet of What's New: the person's own dashboard in
// Liquid Glass for as long as they like, and a card to keep it or go back. An update keeps the
// look it found, so this only ever runs on their tap, and the look they had is saved first as a
// card of the gallery, where it stays whatever they decide.
// The card itself is for any change a person may take back (`trial`): a starter page uses it too
// (js/starter-presets/starter-page.js).
(function () {
  const LOOK = 'liquid';
  const WALLPAPER = 'assets/wallpapers/dusk.webp';
  // What the server keeps of the gallery (sanitizeCustomThemes). One card past the count would be
  // gone after a restart, one past the size would cost every card its pictures.
  const MAX_CARDS = 24;
  const MAX_BYTES = 4000000;

  let running = false;

  const alreadySaved = () => getCustomThemes().some(themeMatchesLive);

  function galleryHasRoom() {
    const cards = getCustomThemes();
    return cards.length < MAX_CARDS
      && JSON.stringify([...cards, snapshotCurrentTheme()]).length <= MAX_BYTES;
  }

  function offered() {
    if (window.__xenonRemote || typeof applyThemeById !== 'function') return false;
    return hubSettings.styleMode !== LOOK && (alreadySaved() || galleryHasRoom());
  }

  // The id of a card that holds the look on screen now. addThemeCard answers null when one exists.
  function saveCurrentLook(name) {
    const card = addThemeCard(snapshotCurrentTheme(), name);
    return card ? card.id : getCustomThemes().find(themeMatchesLive).id;
  }

  // The melt photographs the new look as soon as it is applied: no half-painted wallpaper in it.
  function wallpaperReady() {
    const picture = new Image();
    picture.src = WALLPAPER;
    return picture.decode().catch(() => { /* the look still applies, on its base colour */ });
  }

  function key(className, text, onClick) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = className;
    node.textContent = text;
    node.addEventListener('click', onClick);
    return node;
  }

  // Not a dialog: the point is to use the dashboard while it stays on screen.
  function showCard({ words, mountBit, decide }) {
    const card = document.createElement('div');
    card.className = 'wn-look';
    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', words.line);
    const face = document.createElement('div');
    face.className = 'wn-look-bit';
    const line = document.createElement('p');
    line.className = 'wn-look-line';
    line.textContent = words.line;
    const keys = document.createElement('div');
    keys.className = 'wn-look-keys';
    const keep = key('wn-look-keep', words.keep, () => decide(true));
    keys.append(key('wn-look-back', words.back, () => decide(false)), keep);
    card.append(face, line, keys);
    document.body.append(card);
    const bit = mountBit?.(face);
    if (bit) bit.play('hello');
    keep.focus();
    return () => {
      card.remove();
      if (bit) bit.destroy();
    };
  }

  // apply() under the melt, then the card; "back" runs revert() under another melt, and
  // done(kept) closes either answer inside it.
  async function show({ words, mountBit, apply, revert, done }) {
    await window.XenonMelt(apply);
    let decided = false;
    const removeCard = showCard({
      words,
      mountBit,
      decide: async (kept) => {
        if (decided) return;
        decided = true;
        await window.XenonMelt(() => {
          removeCard();
          if (!kept) revert();
          done?.(kept);
        });
        running = false;
      },
    });
  }

  // Any change the person may take back, the same way: { words: { line, keep, back }, mountBit,
  // apply, revert, done }. False while another one waits for its answer.
  function trial(change) {
    if (running) return false;
    running = true;
    show(change);
    return true;
  }

  // stepOut() takes the sheets away; comeBack(kept) brings them back on the next one.
  async function run({ tr, mountBit, stepOut, comeBack }) {
    if (running) return;
    running = true;
    await wallpaperReady();
    const before = saveCurrentLook(tr('wn_look_saved'));
    await show({
      words: { line: tr('wn_look_line'), keep: tr('wn_look_keep'), back: tr('wn_look_back') },
      mountBit,
      apply: () => {
        applyThemeById(LOOK);
        stepOut();
      },
      revert: () => applyThemeById(before),
      done: comeBack,
    });
  }

  window.LookTrial = Object.freeze({ offered, run, trial });
})();

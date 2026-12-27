// The Soundboard tab of a Discord tile: one tile per sound, with the button that plays it in the
// call and the one that lets you hear it first.
'use strict';

window.DiscordWidgetSoundTiles = (wrapper) => {
  const { el, discordState, runAction, previewSound, paint } = wrapper;

  const { t } = window.DiscordWidgetTabs;
  const { ICONS } = window.DiscordWidgetIcons;

  // A soundboard tile: the name area plays the sound into the current voice channel
  // (the allowlisted discordSoundboard action), and the ▶ auditions it locally. Two
  // sibling buttons (never nested) so both stay valid, focusable controls.
  function soundTile(s) {
    const ref = (s.guildId || '') + '|' + s.id;
    const tile = el('div', 'dc-sound');
    const play = el('button', 'dc-sound-play'); play.type = 'button';
    play.title = s.name || '';   // full name on hover when the label is truncated
    play.appendChild(el('span', 'dc-sound-name', s.name || s.id));
    play.addEventListener('click', async () => {
      // Found before the action: it paints the grid again, and this tile is gone from the page by then.
      const note = play.closest('.dc-panel--soundboard')?.querySelector('.dc-sound-note');
      const r = await runAction(play, { type: 'discordSoundboard', sound: ref });
      if (note) note.hidden = r?.error !== 'sound_refused';
    });
    const prev = el('button', 'dc-sound-prev'); prev.type = 'button';
    // Headphones, not a play arrow: people took the arrow for the button that plays into the call.
    const listen = t('discord_w_sound_preview', 'Preview: only you hear it');
    prev.title = listen; prev.setAttribute('aria-label', listen);
    prev.innerHTML = ICONS.deafOn;   // static, trusted SVG
    prev.addEventListener('click', (e) => { e.stopPropagation(); previewSound(s.id); });
    tile.append(play, prev);
    return tile;
  }

  const MAX_FAVS = 200;            // as in normalize-settings.js

  // The favourites, in the order they were chosen. Kept by sound id: a sound can be renamed.
  const favSoundIds = () => (typeof hubSettings === 'object' && Array.isArray(hubSettings?.discordFavSounds) ? hubSettings.discordFavSounds : []);

  function toggleFavSound(id) {
    if (typeof saveTileSetting !== 'function') return;
    const cur = favSoundIds();
    // Also from a widget on the screen, where the settings are read-only (utils.js).
    let next = cur.includes(id) ? cur.filter((x) => x !== id) : cur.concat([id]);
    // Full: the ones no longer in Discord make room, since nobody can see or remove them here.
    if (next.length > MAX_FAVS) next = next.filter((x) => discordState.sounds.some((s) => s.id === x));
    saveTileSetting({ discordFavSounds: next }).then((ok) => { if (!ok) paint(); });
    paint();
  }

  // While choosing favourites the whole tile is the star: nothing is played to the call by mistake.
  function pickTile(s) {
    const on = favSoundIds().includes(s.id);
    const b = el('button', 'dc-sound dc-sound-pick' + (on ? ' is-on' : '')); b.type = 'button';
    b.dataset.sound = s.id; b.title = s.name || '';
    b.setAttribute('aria-pressed', String(on));
    const star = el('span', 'dc-sound-star'); star.innerHTML = ICONS.star;   // static, trusted SVG
    b.append(el('span', 'dc-sound-name', s.name || s.id), star);
    b.addEventListener('click', () => toggleFavSound(s.id));
    return b;
  }

  const favSounds = () => favSoundIds().map((id) => discordState.sounds?.find((s) => s.id === id)).filter(Boolean);

  // The favourites first (their heading is in the bar above the grid); in the order of Discord while they
  // are being chosen, so that no tile moves from under the finger.
  function gridRows(picking) {
    const all = discordState.sounds;
    if (picking) return all.map(pickTile);
    const favs = favSounds();
    const rest = all.filter((s) => !favs.includes(s));
    const head = favs.length && rest.length ? [el('div', 'dc-sec-label dc-sound-sec', t('discord_w_sounds_all', 'All sounds'))] : [];
    return [...favs.map(soundTile), ...head, ...rest.map(soundTile)];
  }

  // Above the grid: what the first tiles are, and the key that lets you choose the favourites.
  function paintBar(panel, mount, shown) {
    let bar = panel.querySelector('.dc-sound-bar');
    if (!bar) {
      bar = el('div', 'dc-sound-bar');
      const key = el('button', 'dc-sound-choose'); key.type = 'button';
      const star = el('span', 'dc-sound-choose-ico'); star.innerHTML = ICONS.star;   // static, trusted SVG
      key.append(star, el('span', 'dc-sound-choose-lbl'));
      key.addEventListener('click', () => { mount.dataset.dcSoundPick = mount.dataset.dcSoundPick === '1' ? '' : '1'; paint(); });
      bar.append(el('span', 'dc-sec-label dc-sound-bar-lbl'), key);
      panel.querySelector('.dc-sound-grid').before(bar);
    }
    const picking = mount.dataset.dcSoundPick === '1';
    const choose = t('discord_w_sounds_pick', 'Choose favourites');
    bar.hidden = !shown;
    bar.querySelector('.dc-sound-choose').classList.toggle('is-on', picking);
    bar.querySelector('.dc-sound-choose-lbl').textContent = picking ? t('discord_w_sounds_pick_done', 'Done') : choose;
    bar.querySelector('.dc-sound-bar-lbl').textContent = picking ? choose
      : favSounds().length ? t('discord_w_favourites', 'Favourites') : '';
  }

  // The Soundboard tab: a grid of the user's sounds. A hint shows (and broadcasting
  // no-ops) when not in a voice channel, but auditioning still works.
  function paintSoundboard(mount) {
    const panel = mount.querySelector('.dc-panel--soundboard');
    if (!panel) return;
    const linked = discordState.connected === true;
    const inChan = !!(discordState.voice && discordState.voice.ok && discordState.voice.channel);
    const picking = mount.dataset.dcSoundPick === '1';
    const hint = panel.querySelector('.dc-sound-hint');
    if (hint) hint.hidden = !linked || inChan || picking;
    const grid = panel.querySelector('.dc-sound-grid');
    if (!grid) return;
    paintBar(panel, mount, linked && !!discordState.sounds?.length);
    const say = (words) => { grid.drawnFor = null; grid.replaceChildren(el('div', 'dc-sound-empty', words)); };
    if (!linked) return say(t('twitch_notlinked', 'Not linked'));
    if (discordState.sounds === null) return say(t('discord_w_loading', 'Loading…'));
    if (!discordState.sounds.length) return say(t('discord_w_no_sounds', 'No soundboard sounds'));
    const sig = [picking, favSoundIds().join(), document.documentElement.lang].join('|');
    // Drawn again only when something changed: a tile being pressed is not taken from under the finger.
    if (grid.drawnFor?.sounds === discordState.sounds && grid.drawnFor.sig === sig) return;
    grid.drawnFor = { sounds: discordState.sounds, sig };
    const back = picking && grid.contains(document.activeElement) ? document.activeElement.dataset.sound : '';
    grid.replaceChildren(...gridRows(picking));
    if (back) [...grid.children].find((b) => b.dataset.sound === back)?.focus();
  }

  return { paintSoundboard };
};

// Runs inside the demo page (tools/widget-look/media-keys.mjs): where the music tile's play key
// sits in each state, driven through the tile's own code (applyMedia, refreshMediaEmpty,
// updateMediaSource). Nothing playing, a one-line title, a title that wraps, each with and
// without the app's volume row, plus a live stream with no length (GitHub #154). The demo's own
// feed is stopped first, so it cannot repaint in between. Returns { look, tile, <state>: 'x,y v' }
// where the last letter says the volume row is hidden (h), holding its room (i) or shown (v).
(async () => {
  const look = window.__probeLook || 'glass';
  setStyleMode(look);
  const frames = (n) => new Promise((r) => { const step = () => (n-- <= 0 ? r() : requestAnimationFrame(step)); step(); });
  const realApply = applyMedia, realEmpty = refreshMediaEmpty;
  window.applyMedia = () => {}; window.refreshMediaEmpty = () => {};
  await frames(4);
  const root = document.querySelector('[data-dashboard-widget="media"].dashboard-widget');
  const other = { id: 'o', proc: 'chat.exe', name: 'Chat', volume: 80, muted: false };
  const player = { id: 's', proc: 'Spotify.exe', name: 'Spotify', volume: 60, muted: false };
  const song = (title, duration = 215) => ({ active: true, app: 'Spotify', title, artist: 'Some Artist', playbackStatus: 'Playing', duration, position: 40, thumbnail: '' });
  const long = 'A much longer song title that keeps going and wraps onto a second line';
  const states = [
    ['empty', null, [other]],
    ['one', song('Short'), [other]],
    ['one+vol', song('Short'), [other, player]],
    ['two', song(long), [other]],
    ['two+vol', song(long), [other, player]],
    ['live+vol', song('Short', 0), [other, player]],
  ];
  const box = root.getBoundingClientRect();
  const out = { look: document.documentElement.dataset.style, tile: `${Math.round(box.width)}x${Math.round(box.height)}` };
  for (const [name, data, apps] of states) {
    audioData = Object.assign({}, audioData, { speakerApps: apps });
    if (data) realApply(data); else { mediaData = null; realEmpty(); }
    await frames(3);
    const key = root.querySelector('.media-actions .control-btn.primary').getBoundingClientRect();
    const vol = root.querySelector('.media-volume');
    const v = vol.hidden ? 'h' : vol.classList.contains('is-idle') ? 'i' : 'v';
    out[name] = `${Math.round(key.left)},${Math.round(key.top)} ${v}`;
  }
  return out;
})()

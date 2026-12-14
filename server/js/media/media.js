'use strict';

let preferredMediaSource = normalizeMediaSource(localStorage.getItem(MEDIA_SOURCE_STORAGE_KEY));

function renderMediaSourcePicker(data) {
  const picker = $('media-source-picker');
  const select = $('media-source-select');
  if (!picker || !select) return;

  const sessions = Array.isArray(data && data.sessions) ? data.sessions.filter(isActiveMediaSession) : [];
  const uniqueSessions = [];
  const seenSources = new Set();
  sessions.forEach(session => {
    const source = normalizeMediaSource(session && session.source);
    if (!source || seenSources.has(source)) return;
    seenSources.add(source);
    uniqueSessions.push({ ...session, source });
  });

  picker.hidden = uniqueSessions.length < 2;
  if (picker.hidden) {
    // A list left open would come back open by itself when a second source shows up.
    picker.querySelector?.('.cs-wrap.cs-open')?._csClose?.();
    if (preferredMediaSource && !seenSources.has(preferredMediaSource)) {
      preferredMediaSource = '';
      localStorage.removeItem(MEDIA_SOURCE_STORAGE_KEY);
      // The dashboard clears the server's choice; a layer window would only repeat it.
      if (!(typeof isLayerPage === 'function' && isLayerPage())) postPreferredMediaSource('');
    }
    return;
  }

  watchMediaSourceList(picker);
  const auto = document.createElement('option');
  auto.value = '';
  auto.textContent = t('media_source_auto');
  const options = [auto, ...uniqueSessions.map(session => {
    const option = document.createElement('option');
    option.value = session.source;
    option.textContent = mediaSessionLabel(session);
    return option;
  })];

  select.replaceChildren(...options);
  select.value = seenSources.has(preferredMediaSource) ? preferredMediaSource : '';
  syncMediaSourceSelectLabel(select);

  // The source list opens inside the tile, which cuts what passes its edges (a list fixed to the screen
  // does not escape either: Liquid's glass holds it). Where the picker sits changes with the tile's
  // shape, so the open list is moved sideways until it is inside the tile.
  function watchMediaSourceList(picker) {
    if (picker._fitsList || typeof MutationObserver !== 'function') return;
    picker._fitsList = true;
    new MutationObserver(() => {
      const panel = picker.querySelector('.cs-wrap.cs-open .cs-panel');
      const tile = picker.closest('.media-panel');
      if (!panel || !tile) return;
      panel.style.left = '';
      panel.style.right = '';
      const p = panel.getBoundingClientRect(), box = tile.getBoundingClientRect();
      const scale = panel.offsetWidth ? p.width / panel.offsetWidth || 1 : 1; // on-screen px per layout px
      const m = 8 * scale;
      const shift = p.left < box.left + m ? box.left + m - p.left : p.right > box.right - m ? box.right - m - p.right : 0;
      if (!shift) return;
      const left = panel.offsetLeft + shift / scale; // read while the list still hangs from its right side
      panel.style.right = 'auto';
      panel.style.left = `${left}px`;
    }).observe(picker, { subtree: true, attributes: true, attributeFilter: ['class'] });
  }
}

function setPreferredMediaSource(source) {
  const next = normalizeMediaSource(source);
  if (next === preferredMediaSource) return;
  preferredMediaSource = next;
  if (preferredMediaSource) localStorage.setItem(MEDIA_SOURCE_STORAGE_KEY, preferredMediaSource);
  else localStorage.removeItem(MEDIA_SOURCE_STORAGE_KEY);
  postPreferredMediaSource(preferredMediaSource);
  fetchMedia();
}

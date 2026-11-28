// The hero that leads the Store: one featured entry on its own paper, its picture as large as the
// room allows, what it costs and the key that gets it.
'use strict';

window.CommunityGalleryHero = (wrapper) => {
  const { buildMedia, importButton, lockedKey, openDetail, wireCardOpen, heroOffer } = wrapper;

  const { t, el, descPlain } = window.CommunityGalleryWords;
  const { kindLabel, firstSentence, untilLabel } = window.CommunityGalleryLook;
  const { readablePair } = window.CommunityGalleryPaper;

  // ── The hero: one entry on its own paper ───────────────────────────────────

  // The picture box fills itself from the picture's own shape (CommunityStore.css), so
  // a wide shot is never cut at the sides and a tall one loses only part of its height.
  // It is the first thing on screen: it loads now, not when it is scrolled to.
  function followShape(media) {
    const pic = media.querySelector('img');
    if (!pic) return;
    pic.loading = 'eager';
    pic.fetchPriority = 'high';
    pic.addEventListener('load', () => {
      if (pic.naturalWidth > 0 && pic.naturalHeight > 0) media.style.setProperty('--cst-ar', (pic.naturalWidth / pic.naturalHeight).toFixed(3));
    });
  }

  function pageKey(entry, cls) {
    const b = el('button', cls, t('gallery_open_item', 'See it'));
    b.type = 'button';
    b.addEventListener('click', () => openDetail(entry));
    return b;
  }

  // The green key gets the entry from here: it installs a free one, and a locked one
  // leads with the same key as its page. A quiet second key opens the page. A
  // numbered drop is claimed on its page, so the page is its one key.
  function heroKeys(entry) {
    const keys = el('div', 'cst-hero-keys');
    if (entry.limited) {
      keys.appendChild(pageKey(entry, 'cst-key'));
      return keys;
    }
    const free = !entry.locked && !entry.supportersOnly;
    keys.appendChild(free ? importButton(entry, 'cst-key', t('gallery_import', 'Install')) : lockedKey(entry, 'cst-key'));
    keys.appendChild(pageKey(entry, 'cst-plain'));
    return keys;
  }

  function heroBanner(entry) {
    const hero = el('div', 'cst-hero');
    if (readablePair(entry.preview)) {
      hero.classList.add('is-paper');
      hero.style.setProperty('--cst-paper', entry.preview.bg);
      hero.style.setProperty('--cst-ink', entry.preview.text);
    }
    const words = el('div', 'cst-hero-words');
    words.appendChild(el('div', 'cst-hero-kind', kindLabel(entry.kind)));
    words.appendChild(el('h1', 'cst-name', entry.name));
    if (entry.description) words.appendChild(el('p', 'cst-hero-line', firstSentence(descPlain(entry.description))));
    const until = untilLabel(entry); if (until) words.appendChild(until);
    const offer = heroOffer(entry); if (offer) words.appendChild(offer);
    words.appendChild(heroKeys(entry));
    const media = buildMedia(entry);
    followShape(media);
    hero.appendChild(words);
    hero.appendChild(media);
    wireCardOpen(hero, entry);
    return hero;
  }

  return { heroBanner };
};

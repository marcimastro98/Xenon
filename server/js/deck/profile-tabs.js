// The Deck's profiles in its header: one tap changes profile, the one being shown opens the list of
// profiles. Names that do not fit scroll, and fade on the side where there are more.
'use strict';

window.DeckProfileTabs = ({ el, tr }) => {
  const CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function markMore(row) {
    const left = row.scrollLeft > 1;
    const right = row.scrollLeft + row.clientWidth < row.scrollWidth - 1;
    row.dataset.more = left && right ? 'both' : left ? 'start' : right ? 'end' : '';
  }

  // The one being shown: its name, and the arrow of the list it opens.
  function shownTab(name, open, onMenu) {
    const button = el('button', 'deck-crumb deck-crumb-btn' + (open ? ' is-open' : ''));
    button.type = 'button';
    button.title = tr('deck_profiles', 'Profili');
    button.setAttribute('aria-haspopup', 'true');
    button.setAttribute('aria-expanded', String(open));
    button.append(el('span', 'deck-crumb-text', name));
    button.insertAdjacentHTML('beforeend', CHEVRON);
    button.addEventListener('click', (e) => { e.stopPropagation(); onMenu(); });
    return button;
  }

  /** profiles: [{ id, name }]; shown: the id on screen; open: whether its list is. */
  function build(profiles, shown, open, { onMenu, onPick }) {
    const row = el('div', 'deck-tabs');
    for (const { id, name } of profiles) {
      if (id === shown) { row.append(shownTab(name, open, onMenu)); continue; }
      const tab = el('button', 'deck-tab', name);
      tab.type = 'button';
      tab.addEventListener('click', () => onPick(id));
      row.append(tab);
    }
    row.addEventListener('scroll', () => markMore(row), { passive: true });
    // Once it has a size: the one being shown in sight.
    requestAnimationFrame(() => {
      const current = row.querySelector('.deck-crumb-btn');
      if (current) row.scrollLeft = current.offsetLeft - (row.clientWidth - current.offsetWidth) / 2;
      markMore(row);
    });
    return row;
  }

  return { build };
};

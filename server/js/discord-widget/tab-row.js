// The row of tabs of a Discord tile too narrow for all of them: it scrolls, the open tab is always in
// view, and the side with more to see fades (DiscordWidgetChat.css).
'use strict';

window.DiscordWidgetTabRow = (wrapper) => {
  const { tabOf } = wrapper;
  const shown = new WeakMap();    // row -> the tab, language and width it was last placed for

  function fade(row) {
    row.classList.toggle('more-before', row.scrollLeft > 2);
    row.classList.toggle('more-after', row.scrollWidth - row.clientWidth - row.scrollLeft > 2);
  }

  // By the row's own scroll, never scrollIntoView: that one may move the page too.
  function place(row, mount) {
    const tab = [...row.children].find((b) => b.dataset.dtab === tabOf(mount));
    const now = [tab?.dataset.dtab, document.documentElement.lang, row.clientWidth].join();
    if (tab && shown.get(row) !== now) {
      shown.set(row, now);
      row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
    }
    fade(row);
  }

  function paintTabRow(mount) {
    const row = mount.querySelector('.dc-tabs');
    if (!shown.has(row)) {
      shown.set(row, '');
      row.addEventListener('scroll', () => fade(row), { passive: true });
      new ResizeObserver(() => place(row, mount)).observe(row);     // goes with the row
    }
    place(row, mount);
  }

  return { paintTabRow };
};

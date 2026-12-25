'use strict';
// Xenon's 2026, from outside: when it is told, the message that opens it, its row in Settings → About and
// the files it needs, fetched only when somebody opens it (year-story.js). From 20 December to the end of
// January, to everyone: with a Bit, with none yet, and with Bit switched off. With a Bit it takes the place
// of the message about the person's own year (bit-companion/companion.js).
(() => {
  const FROM = new Date(2026, 11, 20);
  const UNTIL = new Date(2027, 1, 1);
  const FOLDER = 'js/year-story/';
  const FILES = Object.freeze(['year-data', 'year-mic', 'year-heart', 'year-crowd', 'year-scenes', 'year-end', 'year-story']);
  const ID = 'year:2026';
  let loading = null;

  const due = (now = new Date()) => now >= FROM && now < UNTIL;

  function message(say, firstLine) {
    const body = say('year_msg');
    return {
      id: ID, kind: 'year', surface: 'dashboard', title: say('year_msg_title'), line: firstLine(body), body,
      expires: UNTIL.getTime(), action: { type: 'year', label: say('year_msg_open') },
    };
  }

  // The inbox keeps one of each id, read or not, so filing it at every page load tells it once.
  function tell() {
    const M = window.BitMessages;
    if (M && due()) M.file([message(t, M.firstLine)]);
  }

  function init() {
    const again = document.getElementById('settings-year');
    if (again) {
      again.hidden = !due();
      again.addEventListener('click', open);
    }
    window.XenonStartupCards?.whenReady?.(tell); // the settings are read: the words are in the person's language
  }

  function load() {
    loading ||= Promise.all(FILES.map((name) => new Promise((done, fail) => {
      const tag = Object.assign(document.createElement('script'), { src: `${FOLDER}${name}.js`, async: false });
      tag.onload = done;
      tag.onerror = () => fail(new Error(`${name} did not load`));
      document.head.append(tag);
    })));
    return loading;
  }

  async function open() {
    try {
      await load();
      await window.YearStory.open();
    } catch (err) {
      loading = null;
      console.warn('[year] the story did not open:', err.message);
      window.XenonToast?.show({ type: 'error', title: t('year_failed') });
    }
  }

  window.XenonYear = Object.freeze({ due, message, open });
  if (typeof isLayerPage === 'function' && isLayerPage()) return;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();

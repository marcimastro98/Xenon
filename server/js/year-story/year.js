'use strict';
// Xenon's 2026, from outside: when it is told, the message of Bit that opens it and the files it needs,
// fetched only when somebody opens it (year-story.js). From 20 December to the end of January, like the
// recap of the person's own year, whose message it takes the place of: the story ends with it.
(() => {
  const FROM = new Date(2026, 11, 20);
  const UNTIL = new Date(2027, 1, 1);
  const FOLDER = 'js/year-story/';
  const FILES = Object.freeze(['year-data', 'year-mic', 'year-crowd', 'year-scenes', 'year-end', 'year-story']);
  const ID = 'bit:year:2026';
  let loading = null;

  const due = (now = new Date()) => now >= FROM && now < UNTIL;

  /** The message, for the list bit-companion/companion.js files. */
  function message(say, firstLine) {
    const body = say('year_msg');
    return {
      id: ID, kind: 'bit', surface: 'dashboard', title: say('year_msg_title'), line: firstLine(body), body,
      expires: UNTIL.getTime(), action: { type: 'year', label: say('year_msg_open') },
    };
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

  window.XenonYear = Object.freeze({ ID, due, message, open });
})();

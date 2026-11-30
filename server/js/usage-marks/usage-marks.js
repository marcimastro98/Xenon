// A new install's first steps and Bit's day-3 question, from the page (server/usage-marks/).
//
//   XenonUsageMarks.mark('start.store')  one first step or support-sheet count. The server
//                                        decides whether it counts (first 7 days, once each,
//                                        only with the anonymous counts on), so a caller just
//                                        says what happened and never waits.
//
// The question: once the server says it is due (installs 2 to 6 days old that have not been
// asked), it goes into Bit's inbox as a 'checkin' message with five answers, shown on any
// screen, the alerts window of a widgets-only install included. Pressing one sends that
// answer, with the OS, to the hub; closing the card sends nothing.
(() => {
  const REASONS = {
    useful: ['checkin_useful', 'Yes, I use it'],
    purpose: ['checkin_purpose', 'Not sure what to do with it'],
    setup: ['checkin_setup', 'Hard to set up'],
    heavy: ['checkin_heavy', 'Too heavy on my PC'],
    broken: ['checkin_broken', 'Something does not work'],
  };
  const ID = 'checkin:day3';

  const base = () => (typeof SERVER === 'string' ? SERVER : '');
  const t = (key, fb) => {
    const v = typeof window.t === 'function' ? window.t(key) : '';
    return v && v !== key ? v : fb;
  };

  async function post(path, body) {
    try {
      const res = await fetch(base() + path, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
      });
      return res.ok ? await res.json() : null;
    } catch { return null; }
  }

  function mark(id) { post('/api/usage/mark', { id }); }

  async function due() {
    try {
      const res = await fetch(base() + '/api/checkin', { cache: 'no-store' });
      const d = res.ok ? await res.json() : null;
      return d && d.due === true && Array.isArray(d.reasons) ? d.reasons.filter((r) => REASONS[r]) : [];
    } catch { return []; }
  }

  // Filed once, and remembered the moment it is filed: the inbox shows it when it may.
  async function fileIfDue() {
    const M = window.BitMessages;
    if (!M) return;
    const reasons = await due();
    if (reasons.length < 2) return;
    const body = t('checkin_body', 'You installed Xenon a couple of days ago. One tap tells us what to fix first. Only the answer and your system are sent, nothing else.');
    const filed = await M.file([{
      id: ID,
      kind: 'checkin',
      surface: 'any',
      title: t('checkin_title', 'Is Xenon working for you?'),
      line: M.firstLine(body),
      body,
      poll: { options: reasons.map((r) => ({ id: r, label: t(REASONS[r][0], REASONS[r][1]) })) },
    }]);
    if (filed) post('/api/checkin/filed');
  }

  if (window.BitMessages) {
    window.BitMessages.kind('checkin', { answer: (_msg, option) => post('/api/checkin/answer', { reason: option.id }) });
  }

  window.XenonUsageMarks = Object.freeze({ mark });

  // `start.open`: the base the hub reads every first step against. Said at every load, the
  // server counts it once, in the first week of an install born on a build that counts it.
  function onLoad() {
    mark('start.open');
    fileIfDue();
  }

  if (document.readyState === 'complete') onLoad();
  else window.addEventListener('load', onLoad, { once: true });
})();

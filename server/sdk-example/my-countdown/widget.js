'use strict';
// A countdown to a day of yours. It asks Xenon for nothing: the words, the date and the color are its
// options (manifest.json). The names of the units and of the day come from the browser, in the language
// Xenon says in `init.lang`, so there is not one word to translate here.
// Protocol: docs/WIDGET_SDK.md in the Xenon repository.
(() => {
  const SECOND = 1000;
  const UNITS = [['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]];
  const SATURDAY = 6;
  const NARROW = 320;       // px: under it the units are said short, or they would be cut
  const ROLL_MS = 1100;     // how long the numbers run up the first time
  const box = document.getElementById('count');
  const words = document.getElementById('words');
  const when = document.getElementById('when');
  const cards = document.getElementById('cards');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let options = {};
  let lang = 'en';
  let seen = true;
  let shown = [];
  let started = 0;

  const flaps = UNITS.map(() => {
    const unit = document.createElement('div');
    unit.className = 'unit';
    const flap = document.createElement('div');
    flap.className = 'flap';
    const label = document.createElement('div');
    label.className = 'label';
    unit.append(flap, label);
    cards.append(unit);
    return { flap, label };
  });

  // Midnight of the day chosen, here. A date that is not one, or none: the next Saturday.
  function target(now = new Date()) {
    const [, y, m, d] = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(options.day || '').trim()) || [];
    const day = y ? new Date(Number(y), Number(m) - 1, Number(d)) : null;
    if (day && day.getMonth() === Number(m) - 1) return day;
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((SATURDAY - now.getDay() + 7) % 7 || 7));
  }

  function split(seconds) {
    let left = Math.max(0, seconds);
    return UNITS.map(([, size]) => { const n = Math.floor(left / size); left -= n * size; return n; });
  }

  const named = (n, unit) => {
    const parts = new Intl.NumberFormat(lang, { style: 'unit', unit, unitDisplay: innerWidth < NARROW ? 'short' : 'long' }).formatToParts(n);
    return parts.filter((p) => p.type === 'unit').map((p) => p.value).join(' ').trim();
  };

  function put(i, n) {
    if (shown[i] === n) return;
    shown[i] = n;
    const number = document.createElement('span');
    number.textContent = i === 0 ? String(n) : String(n).padStart(2, '0');
    if (seen) number.className = 'is-new';
    flaps[i].flap.replaceChildren(number);
    flaps[i].label.textContent = named(n, UNITS[i][0]);
  }

  function tick() {
    const now = new Date();
    const day = target(now);
    const left = Math.ceil((day - now) / SECOND);
    const today = left <= 0 && now - day < UNITS[0][1] * SECOND;
    box.classList.toggle('is-day', today);
    words.textContent = String(options.words || '');
    when.textContent = day.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    if (today && !words.textContent) words.textContent = when.textContent;
    const rolled = still ? 1 : Math.min(1, (performance.now() - started) / ROLL_MS);
    const parts = split(left);
    box.classList.toggle('is-long', parts[0] > 99);
    box.classList.toggle('is-longer', parts[0] > 999);
    parts.forEach((n, i) => put(i, Math.round(n * rolled)));
    return rolled < 1;
  }

  // Fast while the numbers run up, then once a second, right as the second turns; still while nobody sees it.
  let timer = 0;
  function run() {
    clearTimeout(timer);
    if (!seen) return;
    const rolling = tick();
    timer = setTimeout(run, rolling ? 90 : SECOND - (Date.now() % SECOND) + 5);
  }

  function set(values) {
    options = values || {};
    if (/^#[0-9a-f]{6}$/i.test(String(options.color))) document.documentElement.style.setProperty('--digit', options.color);
    run();
  }

  function theme(t) {
    if (!t) return;
    if (t.text) document.documentElement.style.setProperty('--text', t.text);
    document.documentElement.dataset.appearance = t.appearance === 'light' ? 'light' : 'dark';
  }

  addEventListener('resize', () => { shown = []; run(); });
  addEventListener('message', (e) => {
    const m = e.data;
    if (!m || m.xenonSdk !== 1) return;
    if (m.type === 'init') { lang = m.lang || lang; theme(m.theme); started = performance.now(); set(m.options); }
    else if (m.type === 'options') set(m.values);
    else if (m.type === 'lang') { lang = m.lang || lang; shown = []; run(); }
    else if (m.type === 'theme') theme(m.theme);
    else if (m.type === 'visibility') { seen = m.visible !== false; run(); }
  });
  parent.postMessage({ xenonSdk: 1, type: 'hello' }, '*');
})();

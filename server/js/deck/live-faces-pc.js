// The live cards that tell the PC and the day: its readings with their graphs, the clock, the weather,
// the agenda and the timer. Each is { make(card, key), paint(card, key, data) }, drawn with textContent
// only.
'use strict';

window.DeckLiveFacesPc = ({ el, tr, stateSnapshot }) => {
  const SVG = 'http://www.w3.org/2000/svg';
  const HOT = 85;                          // degrees C that turn a temperature red
  const NOW_MS = 15 * 60 * 1000;           // an event counts as now this long when it has no end

  const locale = () => tr('locale', 'en');
  const say = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };
  const part = (card, name) => card.querySelector('.deck-card-' + name);

  // ── The PC ──
  const METRICS = {
    cpu: { name: 'CPU', load: 'cpu', temp: 'cpuTemp' },
    gpu: { name: 'GPU', load: 'gpu', temp: 'gpuTemp' },
    ram: { name: 'RAM', load: 'ram' },
  };
  const chosenMetric = (key) => (key.live?.source === 'sensor' && /^[a-zA-Z]+$/.test(key.live.name || '') ? key.live.name : '');
  const degrees = (c) => (typeof toDisplayHwTemp === 'function' ? Math.round(toDisplayHwTemp(c)) : Math.round(c)) + '°';

  function graph() {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'deck-card-graph');
    svg.setAttribute('viewBox', '0 0 100 40');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    for (const cls of ['area', 'line']) {
      const path = document.createElementNS(SVG, 'path');
      path.setAttribute('class', cls);
      svg.appendChild(path);
    }
    return svg;
  }
  function drawGraph(svg, list, percent) {
    if (!list || list.length < 2) return;
    const top = percent ? 100 : Math.max(...list) * 1.15 || 1;
    const points = list.map((v, i) => [(i / (list.length - 1)) * 100, 38 - (Math.min(v, top) / top) * 34]);
    const line = window.SparkPath.smoothLineD(points, 1);
    svg.querySelector('.line').setAttribute('d', line);
    svg.querySelector('.area').setAttribute('d', line + 'L100,40L0,40Z');
  }
  function meter(name) {
    const box = el('div', 'deck-card-meter');
    box.dataset.metric = name;
    const head = el('div', 'deck-card-meterhead');
    head.append(el('span', 'deck-card-name', METRICS[name]?.name || ''), el('span', 'deck-card-sub'));
    box.append(graph(), head, el('div', 'deck-card-big'));
    return box;
  }

  // One reading picked by hand: its value alone.
  function paintChosen(box, key, field, { last, history }) {
    say(part(box, 'big'), window.DeckModel.formatLiveValue(key.live, { sensors: last.sensors }).text || '--');
    say(part(box, 'name'), key.title || tr('deck_live_sensor_' + field, field));
    box.classList.toggle('is-hot', /Temp$/.test(field) && last.sensors[field] >= HOT);
    drawGraph(box.querySelector('svg'), history[field], false);
  }

  // A part of the PC: its load large and its degrees small, or the other way round (Settings, hwTempFirst).
  function paintPart(box, { load, temp }, { last, history }) {
    const used = last.sensors[load] == null ? '' : Math.round(last.sensors[load]) + '%';
    const heat = temp ? last.sensors[temp] : null;
    const warm = heat == null ? '' : degrees(heat);
    const tempFirst = !!warm && typeof hubSettings === 'object' && hubSettings?.hwTempFirst === true;
    say(part(box, 'big'), (tempFirst ? warm : used) || '--');
    say(part(box, 'sub'), tempFirst ? used : warm);
    box.classList.toggle('is-temp-first', tempFirst);
    box.classList.toggle('is-hot', heat >= HOT);
    drawGraph(box.querySelector('svg'), history[tempFirst ? temp : load], true);
  }

  const pc = {
    make(card, key) {
      const one = chosenMetric(key);
      card.classList.toggle('is-one', !!one);
      for (const name of one ? [one] : Object.keys(METRICS)) card.appendChild(meter(name));
    },
    paint(card, key, { last, history }) {
      const chosen = chosenMetric(key);
      for (const box of card.children) {
        if (chosen) paintChosen(box, key, chosen, { last, history });
        else paintPart(box, METRICS[box.dataset.metric], { last, history });
      }
    },
  };

  // ── The clock ──
  const clock = {
    tick: true,
    make(card) {
      const time = el('div', 'deck-card-big');
      const digits = el('span', 'deck-card-time');
      digits.append(el('span', 'deck-card-hour-of'), el('span', 'deck-card-between'), el('span', 'deck-card-minute-of'));   // apart: a tall key stacks them
      time.append(digits, el('span', 'deck-card-half'));
      card.append(time, el('div', 'deck-card-sub'));
    },
    paint(card) {
      const now = new Date();
      const parts = new Intl.DateTimeFormat(locale(), timeParts()).formatToParts(now);
      const partOf = (type) => parts.find((p) => p.type === type)?.value || '';
      say(part(card, 'half'), partOf('dayPeriod'));
      say(part(card, 'hour-of'), partOf('hour'));
      say(part(card, 'between'), parts[parts.findIndex((p) => p.type === 'hour') + 1]?.value || ':');
      say(part(card, 'minute-of'), partOf('minute'));
      say(part(card, 'sub'), new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(now));
    },
  };

  // ── The weather ──
  const warmth = (c) => (typeof toDisplayTemp === 'function' ? Math.round(toDisplayTemp(c)) : Math.round(c)) + '°';
  function glyph(box, source, atMin) {
    const state = typeof classifyWeatherState === 'function' ? classifyWeatherState(source, atMin) : 'state-cloud';
    if (box.dataset.sky === state) return state;
    box.dataset.sky = state;
    box.innerHTML = window.WeatherGlyphs?.[weatherStateIcon(state)] || '';   // a fixed drawing, never data
    return state;
  }
  const weather = {
    make(card) {
      const now = el('div', 'deck-card-now');
      const words = el('div', 'deck-card-words');
      words.append(el('div', 'deck-card-big'), el('div', 'deck-card-sub'));
      now.append(el('div', 'deck-card-sky'), words);
      card.append(now, el('div', 'deck-card-hours'));
    },
    paint(card, _key, { last }) {
      const d = last.weather;
      const ok = !!d?.ok;
      card.classList.toggle('is-quiet', !ok);
      say(part(card, 'big'), ok ? warmth(d.tempC) : '--');
      say(part(card, 'sub'), ok ? [d.condition, d.location].filter(Boolean).join(', ') : tr('weather_unavailable', ''));
      if (!ok) {
        part(card, 'hours').replaceChildren();
        const sky = part(card, 'sky');
        sky.dataset.sky = '';
        sky.innerHTML = window.WeatherGlyphs?.cloud || '';   // a fixed drawing, never data
        return;
      }
      card.dataset.sky = glyph(part(card, 'sky'), d);
      const hours = part(card, 'hours');
      const next = (d.hourly || []).slice(1, 6);
      while (hours.children.length > next.length) hours.lastChild.remove();
      next.forEach((h, i) => {
        let cell = hours.children[i];
        if (!cell) { cell = el('div', 'deck-card-hour'); cell.append(el('span'), el('i'), el('b')); hours.appendChild(cell); }
        const at = /^(\d{1,2}):(\d{2})/.exec(h.time || '');
        say(cell.children[0], at ? at[1] : '');
        glyph(cell.children[1], { ...h, sunrise: d.sunrise, sunset: d.sunset }, at ? at[1] * 60 + Number(at[2]) : undefined);
        say(cell.children[2], warmth(h.tempC));
      });
    },
  };

  // ── The agenda ──
  function nextEvents(events, now) {
    return (events || [])
      .map((e) => ({ title: e.title, at: Date.parse(e.startsAt), end: Date.parse(e.endsAt), allDay: !!e.allDay }))
      .filter((e) => e.title && Number.isFinite(e.at) && (Number.isFinite(e.end) ? e.end : e.at + NOW_MS) > now)
      .sort((a, b) => a.at - b.at)
      .slice(0, 4);
  }
  function whenOf(e, now) {
    const mins = Math.round((e.at - now) / 60000);
    if (mins <= 0) return tr('deck_card_now', 'Adesso');
    if (mins < 60) return new Intl.RelativeTimeFormat(locale(), { numeric: 'always', style: 'short' }).format(mins, 'minute');
    const today = new Date(e.at).toDateString() === new Date(now).toDateString();
    const day = { weekday: 'short' };
    if (e.allDay) return new Intl.DateTimeFormat(locale(), day).format(e.at);
    return new Intl.DateTimeFormat(locale(), timeParts(today ? {} : day)).format(e.at);
  }
  const agenda = {
    tick: true,
    make(card) { card.appendChild(el('div', 'deck-card-list')); },
    paint(card, _key, { last }) {
      const now = Date.now();
      const list = nextEvents(last.agenda, now);
      const box = part(card, 'list');
      card.classList.toggle('is-quiet', !list.length);
      const rows = list.length ? list.map((e) => [whenOf(e, now), e.title]) : [['', tr('lock_no_events', '')]];
      while (box.children.length > rows.length) box.lastChild.remove();
      rows.forEach(([when, title], i) => {
        let row = box.children[i];
        if (!row) { row = el('div', 'deck-card-event'); row.append(el('span', 'deck-card-sub'), el('b')); box.appendChild(row); }
        say(row.children[0], when);
        say(row.children[1], title);
      });
    },
  };

  // ── The timer ──
  const timer = {
    tick: true,
    make(card) {
      const track = el('div', 'deck-card-track');
      track.appendChild(el('i'));
      card.append(el('div', 'deck-card-sub'), el('div', 'deck-card-big'), track);
    },
    paint(card, key) {
      const { timers } = stateSnapshot;
      const asked = key.live?.source === 'timer' ? key.live.name : key.triggers?.tap?.label;
      const name = asked || Object.keys(timers).find((n) => timers[n].status === 'running') || '';
      const entry = timers[String(name).toLowerCase()];
      const text = window.DeckModel.formatLiveValue({ source: 'timer', name }, { timers }).text;
      card.classList.toggle('is-quiet', !entry);
      card.classList.toggle('is-running', entry?.status === 'running');
      say(part(card, 'sub'), key.title || name);
      say(part(card, 'big'), text || '--:--');
      card.style.setProperty('--chars', String((text || '--:--').length));   // as large as its own digits allow
      const left = entry?.status === 'running' ? (entry.endsAt - Date.now()) / 1000 : entry?.remainingSecs;
      const done = entry?.total ? 1 - Math.max(0, Math.min(1, left / entry.total)) : 0;
      card.style.setProperty('--done', done.toFixed(4));
    },
  };

  return { faces: { pc, clock, weather, agenda, timer }, nextEvents, say, part, locale };
};

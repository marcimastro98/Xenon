// What a widget sees of a pulled stream's answer: the server's reply rebuilt field by field, so
// whatever else the server may add later never reaches a sandboxed frame. Pure functions of the
// reply (custom-widget.js fetches it); a reply that is not a success becomes `{ ok: false, error }`.
'use strict';

(() => {
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const one = (v, list) => (list.includes(v) ? v : null);

  // How the way to the internet is doing, stretch by stretch (server/net-path/, GET /api/net-path):
  // the link, the router, the provider's first hop, the internet.
  function netPath(d) {
    if (!d || typeof d !== 'object' || d.ok !== true) {
      return { ok: false, error: d && (d.error === 'not_granted' || d.error === 'unavailable') ? d.error : 'failed' };
    }
    const stretch = (s) => (s && typeof s === 'object' ? {
      now: num(s.now), ms: num(s.ms), min: num(s.min), jitter: num(s.jitter),
      loss: num(s.loss), lossNow: num(s.lossNow), n: num(s.n) || 0,
    } : null);
    const t = d.traffic && typeof d.traffic === 'object' ? d.traffic : null;
    return {
      ok: true,
      link: one(d.link, ['wifi', 'wired', 'mobile', 'vpn']),
      linkMbps: num(d.linkMbps), signal: num(d.signal), dbm: num(d.dbm),
      router: stretch(d.router), provider: stretch(d.provider), internet: stretch(d.internet),
      traffic: t ? { downBps: num(t.downBps), upBps: num(t.upBps) } : null,
    };
  }

  // How the fans are (server/airflow/, GET /airflow): the state, the mode, the reason and every
  // fan with its speed and who drives it. Nothing in it sets a speed: the `fans` actions change
  // the mode only.
  const AIRFLOW_STATES = ['checking', 'unavailable', 'off', 'watching', 'pc', 'driving'];
  const AIRFLOW_MODES = ['auto', 'quiet', 'balanced', 'cool', 'pc'];
  const MAX_FANS = 32;

  function airflow(d) {
    if (!d || typeof d !== 'object' || d.ok !== true) {
      return { ok: false, error: d && d.error === 'unavailable' ? 'unavailable' : 'failed' };
    }
    const whole = (v) => (num(v) != null && v >= 0 ? Math.round(v) : null);
    const code = (v) => (typeof v === 'string' && /^[a-z][a-z-]{0,23}$/.test(v) ? v : null);
    const fans = (Array.isArray(d.fans) ? d.fans : []).slice(0, MAX_FANS).filter((f) => f && typeof f === 'object').map((f) => ({
      id: typeof f.id === 'string' ? f.id.slice(0, 96) : '',
      name: typeof f.name === 'string' ? f.name.slice(0, 48) : '',
      kind: one(f.kind, ['fan', 'pump']) || 'fan',
      place: code(f.place), rpm: whole(f.rpm), duty: whole(f.duty),
      xenon: f.xenon === true, leave: f.leave === true, why: code(f.why),
    }));
    const check = d.check && typeof d.check === 'object' ? d.check : null;
    const db = d.shadow && typeof d.shadow === 'object' ? num(d.shadow.quieterDb) : null;
    // The AIO's liquid in °C as Airflow reads it now, null without one (or with Airflow off).
    const liquid = num(d.liquid) != null && d.liquid > -20 && d.liquid < 130 ? Math.round(d.liquid * 10) / 10 : null;
    return {
      ok: true,
      state: one(d.state, AIRFLOW_STATES),
      drive: one(d.drive, ['off', 'shadow', 'on']),
      mode: one(d.mode, AIRFLOW_MODES),
      why: code(d.why),
      fans,
      check: check ? { progress: Math.min(1, Math.max(0, Number(check.progress) || 0)) } : null,
      quieterDb: db == null ? null : Math.round(db * 10) / 10,
      liquid,
    };
  }

  // The person's own Bit (server/bit/, GET /api/bit): what a widget draws it from with the Bit
  // kit (docs/create/bit-kit.js), its genes without the seed, the last move it played on the
  // dashboard, the sign on its antenna and screen (bit-companion/signals.js): only its kind, from the
  // shared table (shared/src/bit-signs.js), never what it is about; and what it does at rest (moments.js
  // rest(), or elsewhere.js on the pump's screen): idle, coding beside Claude Code or Codex, gaming beside
  // the person, waiting at its computer while it has something to tell, listening, thinking and talking
  // while the person talks with Bit in the chat or by voice. Never what it learned about the person (traits, days), or what it owns.
  const BIT_STAGES = ['egg', 'baby', 'young', 'adult', 'veteran', 'legend'];
  const GENES = ['palette', 'pattern', 'patternColor', 'tip', 'eyes', 'cheeks', 'temperament', 'quirk', 'voice'];
  const ID = /^[a-z][a-zA-Z0-9-]{0,31}$/;
  const BIT_DOING = ['idle', 'code', 'gamer', 'tell', 'listen', 'think', 'talk'];

  // A hub item it wears (server/bit/items.js, already checked there), as the kit draws it: no names, no price.
  const drawn = (it) => ({ id: it.id, slot: it.slot, source: it.source, month: it.month, price: it.price, layers: it.layers, ...(it.fine && { fine: it.fine }) });

  function bit(answer, played, signal, doing) {
    const d = answer?.bit; // the route answers { ok, bit }
    if (!d || typeof d !== 'object' || d.ok !== true) return { ok: false, error: 'failed' };
    const g = d.genes && typeof d.genes === 'object' ? d.genes : null;
    if (d.hatched !== true || !g || GENES.some((k) => !ID.test(g[k]))) return { ok: true, hatched: false, stage: 'egg' };
    const move = played && typeof played === 'object' && ID.test(played.clip) && num(played.at) != null ? played : null;
    const worn = (Array.isArray(d.worn) ? d.worn : []).filter((id) => ID.test(id)).slice(0, 8);
    return {
      ok: true,
      hatched: true,
      stage: one(d.stage, BIT_STAGES) || 'baby',
      name: typeof d.name === 'string' ? d.name.slice(0, 24) : '',
      number: Number.isSafeInteger(d.number) && d.number > 0 ? d.number : null,
      founder: d.founder === true,
      // False when the person chose the classic Bit for the rest of the app (the Bit sheet).
      everywhere: d.everywhere !== false,
      genes: { classic: g.classic === true, shiny: g.shiny === true, ...Object.fromEntries(GENES.map((k) => [k, g[k]])) },
      worn,
      items: (Array.isArray(d.items) ? d.items : []).filter((it) => it && worn.includes(it.id)).slice(0, 8).map(drawn),
      played: move ? { clip: move.clip, at: move.at } : null,
      signal: (window.Xenon?.bitSigns?.KINDS || []).includes(signal) ? signal : null,
      doing: one(doing, BIT_DOING),
    };
  }

  // The home log (server/smart-home/home-events.js, GET /api/home/events): what happened, where and
  // when (ms), newest first. Never a picture or who; log_off when the person switched it off.
  const HOME_KINDS = ['ring', 'person', 'vehicle', 'package', 'animal', 'opened'];

  function homeEvents(d) {
    if (!d || typeof d !== 'object' || d.ok !== true) return { ok: false, error: d && d.error === 'log_off' ? 'log_off' : 'failed' };
    const events = (Array.isArray(d.events) ? d.events : []).slice(0, 30)
      .filter((e) => e && one(e.kind, HOME_KINDS) && num(e.at) != null)
      .map((e) => ({ kind: e.kind, place: typeof e.place === 'string' ? e.place.slice(0, 80) : '', at: e.at }));
    return { ok: true, events };
  }

  // The calendar (the `agenda` event, server/time/agenda-payload.js): the events saved in Xenon as
  // they always came, then those of the calendars the user subscribed to, in the one list the guide
  // promises. A subscribed event is rebuilt field by field and says `readOnly: true`.
  const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

  function agenda(d) {
    if (!d || typeof d !== 'object') return { events: [] };
    const own = Array.isArray(d.events) ? d.events : [];
    const subscribed = (Array.isArray(d.external) ? d.external : []).filter((e) => e && typeof e === 'object').map((e) => ({
      id: str(e.id, 300), title: str(e.title, 300), notes: str(e.notes, 2000),
      startsAt: str(e.startsAt, 40), endsAt: str(e.endsAt, 40), allDay: e.allDay === true,
      source: str(e.source, 80), color: /^#[0-9a-f]{6}$/i.test(e.color) ? e.color : '', readOnly: true,
    }));
    const out = { events: own.concat(subscribed) };
    if (num(d.seq) != null) out.seq = d.seq;
    return out;
  }

  // Discord's voice channels (GET /stream/discord/channels) merged with who sits in each
  // (GET /stream/discord/roster), and the servers in Discord's order with their icon and text
  // channels. guildId rides along with the server's NAME so a widget can group and remember
  // servers the way the built-in Channels tab does: by something that survives a rename and
  // tells two servers with the same name apart.
  function discordChannels(catalog, roster) {
    const byId = new Map();
    for (const c of Array.isArray(catalog?.channels) ? catalog.channels : []) {
      if (c?.id == null) continue;
      byId.set(String(c.id), { id: String(c.id), name: c.name || '', guild: c.guild || '', guildId: String(c.guildId || ''), members: [] });
    }
    for (const c of Array.isArray(roster?.channels) ? roster.channels : []) {
      if (c?.id == null) continue;
      const id = String(c.id);
      const prev = byId.get(id) || { id, name: c.name || '', guild: c.guild || '', members: [] };
      prev.name = c.name || prev.name;
      prev.guild = c.guild || prev.guild;
      prev.members = Array.isArray(c.members) ? c.members : [];
      byId.set(id, prev);
    }
    const guilds = (Array.isArray(catalog?.guilds) ? catalog.guilds : []).filter((g) => g?.id != null).map((g) => ({
      id: String(g.id), name: g.name || '', icon: typeof g.icon === 'string' ? g.icon : '',
      text: (Array.isArray(g.text) ? g.text : []).filter((t) => t?.id != null).map((t) => ({
        id: String(t.id), name: t.name || '', type: String(t.type || 'text'),
      })),
    }));
    return { ok: !!(catalog?.ok || roster?.ok), channels: Array.from(byId.values()), guilds };
  }

  // Discord's soundboard catalog (GET /stream/discord/sounds).
  function discordSoundboard(d) {
    return { ok: !!d?.ok, sounds: Array.isArray(d?.sounds) ? d.sounds : [] };
  }

  // How many notifications wait in the PC's notification center (GET /notifications/windows/count):
  // the number only. state: allowed (count is known), off (reading them is off in Settings),
  // denied (Windows refused), starting, unavailable (no reader here, or it cannot count).
  const COUNT_STATES = ['allowed', 'off', 'denied', 'starting', 'unavailable'];

  function notificationCount(d) {
    if (!d || typeof d !== 'object' || d.ok !== true) return { ok: false, state: 'unavailable', count: null };
    const state = one(d.state, COUNT_STATES) ? d.state : 'unavailable';
    const count = state === 'allowed' && Number.isInteger(d.count) && d.count >= 0 ? d.count : null;
    return { ok: true, state, count };
  }

  window.CustomWidgetStreamReaders = { netPath, airflow, bit, homeEvents, agenda, discordChannels, discordSoundboard, notificationCount };
})();

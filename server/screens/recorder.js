'use strict';
// Screen and window recording: one at a time, an MP4 in
// <Videos>/Xenon/<game or Desktop>/, written by the capture engine
// (apps/capture, record_start / record_stop) and indexed in captures.js once it
// is complete. The path stays here; callers get the id and the file name.
//
// A recording ends on stop, on shutdown (flush), or by itself: the window
// closed, the disk filled, the engine died. The engine says so with a
// `record_ended` event line, or the host reports `engine_exited`; either way
// what is on disk is kept (the MP4 is fragmented, so a crash leaves a file
// that plays). An empty recording leaves no file and no entry.
//
// The options (frame rate, size, quality, the pill, the space limit, the
// folder) are read at every start from hubSettings.capture (capture-settings.js).
//
// A timelapse is the same recording with `every` (seconds between pictures):
// silent, played back at the engine's 30 fps, " Timelapse" in its name.
//
// The webcam, when asked for, is a round bubble the engine draws into the
// video in the chosen corner; never in a timelapse. No camera = the video goes
// on without it and the answer says `noCamera`.

const { pruneVideos } = require('./capture-prune');
const { LAPSE_EVERY } = require('./captures');

// The engine waits up to 10 s for the encoder to open, plus its own start. On
// GNOME and KDE (Wayland) the first recording waits for the desktop's "share
// your screen" dialog, which the engine gives 120 s.
const START_TIMEOUT_MS = 150000;
const MONITORS_TIMEOUT_MS = 5000;
// A screen's id as the engine writes it (a Windows device path is about 100).
const SCREEN_ID_MAX = 256;
const FPS = 60;
// Engine failures the caller can act on keep their code; the rest are "failed".
const PASS_THROUGH = new Set([
  'unavailable', 'unsupported', 'no_window', 'no_monitor', 'no_gpu', 'no_encoder',
  'engine_failing', 'disk_full',
]);
const TARGETS = Object.freeze(['screen', 'window']);
// "sound" is the app's sound for a window, the PC's for the screen; the
// microphone is an extra track, never on unless asked.
const AUDIO = Object.freeze(['sound', 'sound_mic', 'silent']);
// The corner of the webcam bubble; anything else = no webcam.
const WEBCAM = Object.freeze(['tl', 'tr', 'bl', 'br']);

/** @typedef {{ kind: 'recording', ok: boolean, id: string, name: string, game: string, seconds: number, reason: string, every?: number, span?: number, pruned?: number }} RecordingSaved */

/**
 * @param {{
 *   host: import('./capture-host.js').CaptureHost, store: import('./captures.js').CaptureStore,
 *   game?: () => string, mkdir: (dir: string) => Promise<unknown>, exists?: (file: string) => Promise<boolean>,
 *   options?: () => Partial<import('./capture-settings.js').CaptureOptions>,
 *   folder?: () => Promise<{ dir: string, missing?: boolean }>, now?: () => number,
 *   onChange?: (state: object) => void, onSaved?: (e: RecordingSaved) => void,
 *   markers?: Pick<import('./capture-markers.js').CaptureMarkers, 'between'>,
 * }} deps
 */
function createRecorder({
  host, store, game = () => '', mkdir, exists = async () => true,
  options = () => ({}), folder = async () => ({ dir: '' }),
  now = Date.now, onChange = () => {}, onSaved = () => {},
  markers = { between: () => [] },
}) {
  let rec = null;       // { id, file, game, target, since, info, ending }
  let starting = null;  // the start in progress
  let early = null;     // an end the engine reported before its start reply arrived

  const tell = (fn, value) => { try { fn(value); } catch { /* a listener never breaks a recording */ } };

  host.onEvent((ev) => {
    if (!ev || (ev.event !== 'record_ended' && ev.event !== 'engine_exited')) return;
    if (rec) finish(ev);
    else if (starting) early = ev;
  });

  const opts = () => {
    try { return options() || {}; } catch { return {}; }
  };

  // The engine's number for 'primary' or for a screen's id, asked at every start: the
  // numbers change when a screen is turned off or plugged in, the ids do not.
  // 'primary' that cannot be told records the screen in use. A screen's id fails rather
  // than record another screen: 'no_monitor' only when the engine's list lacks it, since
  // the key then tells the person to plug the screen in; an engine that could not list fails as itself.
  async function askMonitors() {
    const res = await host.request('monitors', {}, { timeoutMs: MONITORS_TIMEOUT_MS }).catch(() => null);
    const listed = !!res && res.ok !== false && Array.isArray(res.monitors);
    return { res, listed, list: listed ? res.monitors : [] };
  }
  // A screen as the dashboards are told it: its id, so a Deck lights only the Record key
  // of the screen that records, and whether it is the main one, for a key set to "main".
  const named = (m, asked) => ({
    screen: typeof m.id === 'string' && m.id ? m.id : asked,
    primary: m.primary === true || asked === 'primary',
  });
  async function pickMonitor(screen) {
    const { res, listed, list } = await askMonitors();
    const found = screen === 'primary' ? list.find((m) => m?.primary) : list.find((m) => m?.id === screen);
    if (Number.isInteger(found?.index)) return { monitor: found.index, ...named(found, screen) };
    if (screen === 'primary') return { screen: 'primary', primary: true };
    if (listed) return { error: 'no_monitor' };
    return { error: PASS_THROUGH.has(res?.error) ? res.error : 'failed' };
  }
  // The screen the engine chose itself (the screen in use, or a main screen it could not
  // name before), from the number its reply carries. Unknown leaves the asked one.
  async function chosenScreen(mon, index) {
    const found = (await askMonitors()).list.find((m) => m?.index === index);
    if (!found || typeof found.id !== 'string' || !found.id) return mon;
    const seen = named(found, '');
    return { ...mon, ...seen, primary: mon.primary === true || seen.primary };
  }

  async function open(target, audio, every, webcam, screen) {
    let mon = {};
    if (target === 'screen' && screen && screen !== 'active') {
      mon = await pickMonitor(screen);
      if (mon.error) return { ok: false, error: mon.error };
    }
    const g = String(game() || '');
    const o = opts();
    // The chosen folder, or Videos when it is gone (an unplugged drive): the
    // recording still happens and the user is told where it went.
    let where = { dir: '' };
    try { where = (await folder()) || where; } catch { /* the default folder */ }
    const plan = await store.plan({ kind: 'recording', game: g, root: where.dir || undefined, lapse: every });
    try { await mkdir(plan.dir); } catch { return { ok: false, error: 'write_failed' }; }
    const wanted = { sound: audio !== 'silent', mic: audio === 'sound_mic' };
    const look = { fps: o.fps || FPS, height: o.height || 0, quality: o.quality || 'normal', badge: o.badge !== false };
    const lapse = every ? { every } : {};
    const cam = webcam ? { webcam } : {};
    const monOpt = Number.isInteger(mon.monitor) ? { monitor: mon.monitor } : {};
    const reply = await host.request('record_start', { target, ...monOpt, path: plan.file, ...look, ...wanted, ...lapse, ...cam }, { timeoutMs: START_TIMEOUT_MS });
    // The user closed the desktop's dialog: nothing to report, like a screenshot.
    if (reply && reply.error === 'cancelled') return { ok: true, cancelled: true };
    if (!reply || reply.ok !== true) {
      const code = reply && reply.error;
      return { ok: false, error: PASS_THROUGH.has(code) ? code : 'failed' };
    }
    const info = {
      width: reply.width, height: reply.height, fps: reply.fps, hdr: reply.hdr === true,
      sound: reply.sound === 'app' || reply.sound === 'system' ? reply.sound : null, mic: reply.mic === true,
      ...(webcam ? { camera: reply.camera === true } : {}),
    };
    // The engine's pill is the indicator on this screen: the dashboards then show no card.
    const pill = look.badge && typeof host.has === 'function' && host.has('badge');
    if (target === 'screen' && !Number.isInteger(mon.monitor) && Number.isInteger(reply.monitor)) {
      mon = await chosenScreen(mon, reply.monitor);
    }
    const recScreen = target === 'screen' && mon.screen ? { screen: mon.screen } : {};
    const recPrimary = target === 'screen' && mon.primary ? { primary: true } : {};
    rec = { id: plan.id, file: plan.file, game: g, target, ...recScreen, ...recPrimary, since: now(), info, every, webcam, pill, ending: null };
    // Asked for but refused (privacy setting, no microphone): the video goes on without it.
    const notes = {};
    if (wanted.mic && !info.mic) notes.noMic = true;
    // The macOS engine records no computer sound at all; a Windows one can lack a device.
    if (wanted.sound && !info.sound) notes.noSound = true;
    if (webcam && !info.camera) notes.noCamera = true;
    if (where.missing === true) notes.folderMissing = true;
    tell(onChange, { on: true, since: rec.since, target, ...recScreen, ...recPrimary, ...(pill ? { pill } : {}), ...lapse, ...notes });
    return { ok: true, recording: true, target, ...info, ...lapse, ...notes };
  }

  /** @param {{ target?: string, screen?: string, audio?: string, every?: number, webcam?: string }} [opts] */
  function start({ target, screen, audio, every, webcam } = {}) {
    if (rec) return Promise.resolve({ ok: false, error: 'running' });
    if (starting) return Promise.resolve({ ok: false, error: 'starting' });
    if (!host.available()) return Promise.resolve({ ok: false, error: 'unavailable' });
    const t = TARGETS.includes(target) ? target : 'screen';
    // "active" is the screen in use; "primary" the main one, for a key pressed on a dashboard
    // that has a screen of its own, which would otherwise be the screen in use; else a screen's id.
    const s = typeof screen === 'string' && screen.trim() ? screen.trim().slice(0, SCREEN_ID_MAX) : 'active';
    const e = LAPSE_EVERY.includes(every) ? every : 0;
    // A timelapse has no sound: minutes squeezed into seconds would be noise.
    const a = e ? 'silent' : AUDIO.includes(audio) ? audio : 'sound';
    const w = !e && WEBCAM.includes(webcam) ? webcam : '';
    early = null;
    starting = open(t, a, e, w, s).catch(() => ({ ok: false, error: 'failed' })).then((result) => {
      starting = null;
      // The window closed in the first instant: the end came before the start reply.
      if (rec && early) finish(early);
      early = null;
      return result;
    });
    return starting;
  }

  // What the engine reported at the end: its summary, or the reason it is gone.
  async function index(r, summary) {
    const frames = Number(summary.frames);
    // The engine died: what it wrote so far is on disk, but nobody counted it.
    const unknown = !Number.isFinite(frames);
    if (unknown ? !(await exists(r.file)) : frames <= 0) return { ok: false, error: 'too_short' };
    const seconds = Number.isFinite(summary.seconds) ? summary.seconds : (now() - r.since) / 1000;
    const entry = store.add({
      id: r.id, kind: 'recording', file: r.file, game: r.game,
      width: r.info.width, height: r.info.height, hdr: r.info.hdr, seconds, lapse: r.every || undefined,
      // Where the bubble sits, so the gallery can offer a vertical copy with the face on top.
      webcam: r.info.camera ? r.webcam : undefined,
      // A timelapse squeezes time: a marker would land on the wrong picture.
      markers: r.every ? undefined : markers.between(r.since, r.since + seconds * 1000),
    });
    if (!entry) return { ok: false, error: 'failed' };
    const saved = { ok: true, saved: true, id: entry.id, name: entry.name, game: entry.game, seconds: entry.seconds };
    // A timelapse also says how long it watched (the engine's `span`, else the clock).
    if (r.every) {
      const span = Number.isFinite(summary.span) ? summary.span : (now() - r.since) / 1000;
      Object.assign(saved, { every: r.every, span: Math.max(0, Math.round(span)) });
    }
    return saved;
  }

  // Ends the recording once, whoever asks first (stop, an event, shutdown).
  function finish(summary) {
    if (!rec) return Promise.resolve({ ok: false, error: 'not_recording' });
    if (rec.ending) return rec.ending;
    const r = rec;
    r.ending = (async () => {
      const reason = summary.event === 'engine_exited' ? 'engine_exited' : String(summary.reason || 'stopped');
      let result;
      try { result = await index(r, summary); } catch { result = { ok: false, error: 'failed' }; }
      result.reason = reason;
      rec = null;
      tell(onChange, result.ok ? { on: false, reason } : { on: false, reason, error: result.error });
      if (result.saved) {
        const pruned = await pruneVideos(store, opts().maxGB, r.id);
        if (pruned) result.pruned = pruned;
        tell(onSaved, { ...result, kind: 'recording' });
      }
      return result;
    })();
    return r.ending;
  }


  async function stop() {
    if (starting) await starting;
    if (!rec) return { ok: false, error: 'not_recording' };
    if (rec.ending) return rec.ending;
    const r = rec;
    const reply = await host.request('record_stop', {});
    // Ended by itself meanwhile: its event already started the finish.
    if (r.ending) return r.ending;
    return finish(reply && reply.ok === true ? reply : { event: 'engine_exited' });
  }

  return {
    start,
    stop,
    // A second press while the engine is still opening is not a stop.
    toggle: (opts) => (starting ? Promise.resolve({ ok: true, starting: true }) : rec ? stop() : start(opts)),
    status: () => (rec ? { on: true, since: rec.since, target: rec.target, ...(rec.screen ? { screen: rec.screen } : {}), ...(rec.primary ? { primary: true } : {}), ...(rec.pill ? { pill: true } : {}), ...(rec.every ? { every: rec.every } : {}) } : { on: false }),
    // Shutdown: a recording in progress is finished and indexed, not lost.
    flush: () => (rec || starting ? stop() : Promise.resolve(null)),
  };
}

module.exports = { createRecorder, TARGETS, AUDIO, WEBCAM, LAPSE_EVERY, FPS, START_TIMEOUT_MS };

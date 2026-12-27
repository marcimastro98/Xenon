// The camera and screen share keys of the Controls tab, there while you are in a call. The first press
// asks Discord for the permission; what to share is always chosen in Discord's own window.
'use strict';

window.DiscordWidgetCallKeys = (wrapper) => {
  const { el, t, ICONS, discordState, paint, runAction, permission } = wrapper;
  const NOTE_MS = 7000;
  const LONG_NOTE_MS = 20000;   // the one that says what to do in Discord's settings
  const KEYS = [
    { cls: 'dc-cam', type: 'discordCamera', state: 'camera', icon: 'camera', key: 'discord_w_camera', fb: 'Camera' },
    { cls: 'dc-screen', type: 'discordScreen', state: 'screen', icon: 'screen', key: 'discord_w_screen', fb: 'Screen' },
  ];
  const camera = window.DiscordWidgetCameraView({ el, t, discordState, paint });
  const asked = new Set();      // the switches Discord has not answered yet
  let note = '';
  let noteTimer = null;

  function say(words, lasting = NOTE_MS) {
    note = words;
    clearTimeout(noteTimer);
    noteTimer = words ? setTimeout(() => { note = ''; paint(); }, lasting) : null;
    paint();
  }

  /** True with Discord's permission, asked for now if it is missing. */
  async function permitted() {
    if (permission.allowed('call') || await permission.request('call')) return true;
    say(permission.askWords('call'), permission.askOf('call')?.error === 'old_grant' ? LONG_NOTE_MS : NOTE_MS);
    return false;
  }

  async function press(btn, spec) {
    if (asked.has(spec.type) || !await permitted()) return;
    if (!discordState.voice?.channel) return;                         // left the call while Discord was asking
    const starting = discordState.voice[spec.state] !== true;
    if (spec.state === 'camera' && starting) { camera.open(btn.closest('.discord-widget-mount'), (key) => run(key, spec)); return; }
    await run(btn, spec);
  }

  // Discord only knows how to switch: asked twice before it answers, it would end up where it was.
  async function run(btn, spec) {
    if (asked.has(spec.type)) return false;
    asked.add(spec.type);
    try {
      let r = await runAction(btn, { type: spec.type });
      if (r?.error === 'scope_missing') {
        discordState.scopes.call = 'missing';
        if (!await permitted() || !discordState.voice?.channel) return false;
        r = await runAction(btn, { type: spec.type });
      }
      if (!r?.ok) say(t('discord_w_call_refused', 'Discord did not do it. Is the camera connected and free?'));
      else if (r.screen === 'choose') say(t('discord_w_screen_pick', 'Choose what to share in the Discord window'));
      else if (r.screen === 'game') say(t('discord_w_screen_game', 'Discord is sharing the open game. For anything else, start from Discord.'));
      return r?.ok === true;
    } finally { asked.delete(spec.type); }
  }

  // The keys stand before Leave, and the line that explains them under the row.
  function addKeys(row) {
    for (const spec of KEYS) {
      const btn = el('button', 'dc-btn ' + spec.cls);
      const icon = el('span', 'dc-btn-ico'); icon.innerHTML = ICONS[spec.icon];   // static, trusted SVG
      btn.append(icon, el('span', 'dc-btn-lbl'));
      btn.addEventListener('click', () => press(btn, spec));
      row.insertBefore(btn, row.querySelector('.dc-leave'));
    }
    const line = el('div', 'dc-call-note'); line.hidden = true; line.setAttribute('role', 'status');
    row.after(line);
  }

  // Never from a paired phone: whoever holds it could film the room.
  function paintCallKeys(mount) {
    const row = mount.querySelector('.dc-btn-row');
    const shown = !!(discordState.voice?.ok && discordState.voice.channel) && !permission.isRemote();
    if (!row.querySelector('.' + KEYS[0].cls)) addKeys(row);
    row.classList.toggle('has-call', shown);
    for (const spec of KEYS) {
      const btn = row.querySelector('.' + spec.cls);
      const on = discordState.voice?.[spec.state] === true;
      btn.hidden = !shown;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.querySelector('.dc-btn-lbl').textContent = t(spec.key, spec.fb);
    }
    const line = mount.querySelector('.dc-call-note');
    const waiting = permission.askOf('call')?.state === 'waiting';
    const words = shown && waiting ? permission.askWords('call') : (discordState.voice?.channel ? note : '');
    if (line.textContent !== words) line.textContent = words;
    line.hidden = !words;
    camera.paintCamera(mount, line);
  }

  return { paintCallKeys, say };
};

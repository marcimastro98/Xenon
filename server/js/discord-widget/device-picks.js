// The names under the two volumes of the Controls tab: which microphone and which headphones Discord
// uses. A tap opens the list of the others right below, in the tile.
'use strict';

window.DiscordWidgetDevicePicks = (wrapper) => {
  const { el, t, ICONS, api, discordState, tabOf, paint, runAction } = wrapper;
  const RETRY_MS = 60000;
  const NOTE_MS = 7000;
  const SIDES = [
    { side: 'input', row: '.dc-vol-in', key: 'discord_w_mic_pick', fb: 'Choose the microphone' },
    { side: 'output', row: '.dc-vol-out', key: 'discord_w_out_pick', fb: 'Choose where you listen' },
  ];
  let known = null;               // what Discord offered at the last read
  let readAt = 0;
  let readFor = null;             // the deviceRev of the voice state at that read
  let reading = null;
  let refused = null;             // the tile whose last choice Discord did not take

  function read() {
    if (reading) return reading;
    readAt = Date.now();
    readFor = discordState.voice?.deviceRev;
    reading = api('/stream/discord/devices').then((d) => { known = d?.ok ? d : null; }, () => { known = null; })
      .then(() => { reading = null; paint(); });
    return reading;
  }

  // Discord calls its own first entry "Default", with the device behind it in brackets.
  const nameOf = (d) => (d.id === 'default' ? d.name.replace(/^Default/, t('discord_w_device_default', 'Default')) : d.name);
  const chosenName = (s) => { const d = s.list.find((x) => x.id === s.chosen); return d ? nameOf(d) : t('discord_w_device_gone', 'Not connected'); };

  async function pick(mount, btn, spec, id, byKeyboard) {
    const r = await runAction(btn, { type: 'discordDevice', side: spec.side, device: id });
    const mine = r?.ok ? null : { mount };
    refused = mine;
    if (mine) setTimeout(() => { if (refused === mine) { refused = null; paint(); } }, NOTE_MS);
    await reading;                // one already on its way may have left before the change
    await read();
    if (byKeyboard) mount.querySelector('.dc-dev-opt.is-on')?.focus();
  }

  function toggle(mount, spec) {
    const open = mount.dataset.dcDevices === spec.side;
    mount.dataset.dcDevices = open ? '' : spec.side;
    refused = null;
    paint();
    if (open) return;
    mount.querySelector('.dc-dev-list')?.scrollIntoView({ block: 'nearest' });
    read();                       // one plugged in a moment ago is in the list
  }

  function addNames(mount) {
    for (const spec of SIDES) {
      const row = mount.querySelector(spec.row);
      const side = el('div', 'dc-vol-side');
      const btn = el('button', 'dc-dev'); btn.type = 'button';
      const chev = el('span', 'dc-dev-chev'); chev.innerHTML = ICONS.caret;   // static, trusted SVG
      btn.append(el('span', 'dc-dev-name'), chev);
      btn.addEventListener('click', () => toggle(mount, spec));
      side.append(row.querySelector('.dc-vol-lbl'), btn);
      row.prepend(side);
    }
    const list = el('div', 'dc-dev-list'); list.hidden = true; list.setAttribute('role', 'group');
    mount.querySelector('.dc-ctl-vols').append(list);
  }

  // Rebuilt only when it changes: a key being pressed stays the same element.
  function paintList(mount, spec) {
    const list = mount.querySelector('.dc-dev-list');
    list.hidden = !spec;
    if (!spec) return;
    const row = mount.querySelector(spec.row);
    if (row.nextElementSibling !== list) row.after(list);      // right below the volume it belongs to
    const now = known[spec.side];
    const failed = refused?.mount === mount;
    const sig = JSON.stringify([spec.side, now, failed, document.documentElement.lang]);
    if (list.dataset.sig === sig) return;
    const back = list.contains(document.activeElement) ? document.activeElement.dataset.device : null;
    list.dataset.sig = sig;
    list.setAttribute('aria-label', t(spec.key, spec.fb));
    const rows = now.list.map((d) => {
      const b = el('button', 'dc-dev-opt'); b.type = 'button'; b.dataset.device = d.id;
      b.append(el('span', null, nameOf(d)));
      if (d.id === now.chosen) { const tick = el('span', 'dc-dev-tick'); tick.innerHTML = ICONS.check; b.append(tick); }   // static, trusted SVG
      b.setAttribute('aria-pressed', String(d.id === now.chosen));
      b.classList.toggle('is-on', d.id === now.chosen);
      b.addEventListener('click', (e) => pick(mount, b, spec, d.id, e.detail === 0));
      return b;
    });
    const note = el('div', 'dc-dev-note', failed ? t('discord_w_device_failed', 'Discord did not change it. Is the device still connected?') : '');
    note.setAttribute('role', 'status'); note.hidden = !failed;
    list.replaceChildren(el('div', 'dc-dev-title', t(spec.key, spec.fb)), ...rows, note);
    if (back != null) rows.find((b) => b.dataset.device === back)?.focus();
  }

  function paintDevices(mount) {
    if (!mount.querySelector('.dc-dev')) addNames(mount);
    const live = !!discordState.voice?.ok;
    // Once, then each time Discord says that something changed; after a failure, once a minute.
    const due = known ? readFor !== discordState.voice?.deviceRev : Date.now() - readAt > RETRY_MS;
    if (live && due && tabOf(mount) === 'controls') read();
    const open = live && known ? SIDES.find((s) => s.side === mount.dataset.dcDevices) : null;
    for (const spec of SIDES) {
      const btn = mount.querySelector(spec.row + ' .dc-dev');
      btn.hidden = !(live && known);
      if (btn.hidden) continue;
      const name = chosenName(known[spec.side]);
      btn.querySelector('.dc-dev-name').textContent = name;
      btn.title = t(spec.key, spec.fb);
      btn.setAttribute('aria-label', t(spec.key, spec.fb) + ': ' + name);
      btn.setAttribute('aria-expanded', String(open === spec));
    }
    paintList(mount, open);
  }

  return { paintDevices };
};

// A small picture of the person's own camera in the Controls tab: first to look before turning it on in
// the call, then, on a Mac, while it is on: elsewhere a camera belongs to one app at a time, and it has
// to be Discord. The picture never leaves this page.
'use strict';

window.DiscordWidgetCameraView = (wrapper) => {
  const { el, t, discordState, paint } = wrapper;
  const ANSWER_MS = 20000;      // some screens never answer about the camera (Xeneon Edge in iCUE)
  const FREE_MS = 400;          // a camera let go is free for the next app after about a quarter of a second (Windows)
  const TAKING_MS = 3000;       // one still starting is waited for this long before Discord is asked
  const SHARE_WAIT_MS = 1500;   // Discord takes the camera first
  const LOOK_MS = 1000;         // how soon a camera nobody sees any more is let go
  const EDGE = 28;              // the end of the panel fades over this much (DiscordWidgetControls.css)
  const WANTED = { audio: false, video: { width: { ideal: 640 }, height: { ideal: 360 } } };

  // One at a time: { mount, state: 'starting' | 'ready' | 'error' | 'turning' | 'live', error, stream, confirm, taking }.
  let view = null;
  let sharing = null;           // waiting to show the camera again once Discord has it
  let watch = null;

  const video = document.createElement('video');
  video.className = 'dc-view-video';
  Object.assign(video, { muted: true, playsInline: true, autoplay: true });

  const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
  const letGo = (stream) => stream?.getTracks().forEach((track) => { track.stop(); });

  function close() {
    clearTimeout(sharing);
    clearInterval(watch);
    sharing = null;
    if (!view) return;
    letGo(view.stream);
    view = null;
    video.srcObject = null;
  }

  /** The camera, or the name of what went wrong. One that arrives too late is let go at once. */
  async function take() {
    if (!navigator.mediaDevices?.getUserMedia) return { error: 'NotSupportedError' };
    let late = false;
    let timer = null;
    const asked = navigator.mediaDevices.getUserMedia(WANTED).then((stream) => { if (late) letGo(stream); return { stream }; }, (e) => ({ error: e?.name || 'Error' }));
    const slow = new Promise((resolve) => { timer = setTimeout(() => { late = true; resolve({ error: 'TimeoutError' }); }, ANSWER_MS); });
    const r = await Promise.race([asked, slow]);
    clearTimeout(timer);
    return r;
  }

  async function show(mine, state) {
    const { stream, error } = await take();
    if (view !== mine) { letGo(stream); return; }                    // closed while the camera was starting
    if (!stream) {
      if (state === 'live') close(); else Object.assign(mine, { state: 'error', error });
      paint();
      return;
    }
    Object.assign(mine, { state, stream });
    video.srcObject = stream;
    stream.getVideoTracks()[0]?.addEventListener('ended', () => { if (view === mine) { close(); paint(); } });
    paint();
  }

  function begin(next) {
    close();
    view = next;
    watch = setInterval(away, LOOK_MS);
  }

  /** Shows the camera in this tile, and runs `confirm` when the person turns it on. */
  function open(mount, confirm) {
    begin({ mount, state: 'starting', confirm });
    view.taking = show(view, 'ready');
    paint();
  }

  async function turnOn(btn) {
    const { mount, confirm, stream, state, taking } = view;
    const mine = { mount, state: 'turning' };
    begin(mine);
    paint();
    if (state === 'starting') await Promise.race([taking, pause(TAKING_MS)]);
    if (state !== 'error') await pause(FREE_MS);
    if (view !== mine) return;                                       // the call ended, or nobody is looking any more
    const on = await confirm(btn);
    if (view !== mine) return;
    if (!on || !stream || window.XenonPlatform !== 'darwin') { close(); paint(); return; }
    sharing = setTimeout(() => {
      sharing = null;
      if (discordState.voice?.camera === true) show(mine, 'live');
      else { close(); paint(); }
    }, SHARE_WAIT_MS);
  }

  const WORDS = {
    NotFoundError: ['discord_w_cam_none', 'No camera found on this computer'],
    NotReadableError: ['discord_w_cam_busy', 'Another app is using the camera, so there is no preview'],
    NotAllowedError: ['discord_w_cam_denied', 'Xenon may not use the camera here, so there is no preview'],
  };

  function wordsOf() {
    if (view.state === 'starting') return t('discord_w_cam_starting', 'Starting the camera…');
    if (view.state === 'error') return t(...(WORDS[view.error] || ['discord_w_cam_no_view', 'The preview does not work on this screen']));
    return view.stream.getVideoTracks()[0]?.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '') || t('discord_w_camera', 'Camera');
  }

  function build(box) {
    const key = (cls, words, onClick) => {
      const b = el('button', 'dc-view-key ' + cls, words);
      b.type = 'button';
      b.addEventListener('click', () => onClick(b));
      return b;
    };
    const asking = view.state !== 'live' && view.state !== 'turning';
    const side = el('div', 'dc-view-side');
    const titles = { turning: ['discord_w_cam_starting', 'Starting the camera…'], live: ['discord_w_cam_live', 'Your camera is on'], error: ['discord_w_cam_ask', 'Turn on the camera?'] };
    side.append(el('strong', 'dc-view-title', t(...(titles[view.state] || ['discord_w_cam_look', 'Look before you turn it on']))));
    side.setAttribute('role', 'status');
    if (view.state !== 'turning') side.append(el('span', 'dc-view-words', wordsOf()));
    if (asking) {
      const keys = el('div', 'dc-view-keys');
      keys.append(key('is-go', t('discord_w_cam_on', 'Turn on'), turnOn), key('', t('dlg_cancel', 'Cancel'), () => { close(); paint(); }));
      side.append(keys);
    }
    const seen = view.state === 'error' ? [] : [el('div', 'dc-view-frame')];
    seen[0]?.append(video);
    box.replaceChildren(...seen, side);
  }

  function paintCamera(mount, after) {
    const on = discordState.voice?.camera === true;
    if (view && (!discordState.voice?.channel || (view.state === 'live' ? !on : on && view.state !== 'turning'))) close();
    let box = mount.querySelector('.dc-view');
    if (!box) { box = el('div', 'dc-view'); box.hidden = true; after.after(box); }
    const shown = view?.mount === mount;
    box.hidden = !shown;
    const sig = shown ? [view.state, view.error, view.stream?.id, document.documentElement.lang].join() : '';
    if (box.dataset.dcSig === sig) return;
    box.dataset.dcSig = sig;
    const at = [...box.querySelectorAll('button')].indexOf(document.activeElement);
    if (shown) { build(box); if (view.stream) video.play().catch(() => { /* paused by the browser: the picture stays still */ }); } else box.replaceChildren();
    if (at >= 0) (box.querySelectorAll('button')[at] || mount.querySelector('.dc-cam')).focus({ preventScroll: true });
    if (shown) reveal(box);
  }

  // In a low tile the card opens below what is in sight: its keys come into view.
  function reveal(box) {
    const panel = box.closest('.dc-panel');
    const hidden = box.getBoundingClientRect().bottom + EDGE - panel.getBoundingClientRect().bottom;
    if (hidden > 0) panel.scrollTop += hidden;
  }

  // Nobody is looking (another page, another tab of the tile, the tile gone): the camera is let go. While
  // it is being turned on this page does not hold it.
  function away() {
    if (!view || view.state === 'turning') return;
    const { mount } = view;
    if (!document.hidden && mount.isConnected && mount.querySelector('.dc-view')?.checkVisibility?.() !== false) return;
    close();
    paint();
  }
  document.addEventListener('visibilitychange', away);
  window.addEventListener('xenon:page-change', () => setTimeout(away, 600));      // once the page has slid away

  return { open, close, paintCamera };
};

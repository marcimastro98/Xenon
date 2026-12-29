// The handle at the bottom of the app's screen: tap it or swipe it up and the desktop is there.
// The swipe itself works with the handle hidden too. It also hears the swipes made inside a widget's
// frame, which the page's own listeners never see (server/widget-sdk/frame-swipe.js).
'use strict';

// The widget's frame a message came from, when it is on screen: only that one can have been touched.
window.NativeBridgeWidgetFrame = (source) => {
  for (const frame of document.querySelectorAll('iframe[sandbox]')) {
    if (frame.contentWindow !== source) continue;
    const isWidget = new URL(frame.src, window.location.href).pathname.startsWith('/sdk/');
    return isWidget && frame.getClientRects().length > 0 ? frame : null;
  }
  return null;
};

window.NativeBridgeHomeHandle = ({ EDGE_ZONE, goHome, canSwipe, tr }) => {
  // A widget can send the message without a finger, so one that keeps asking must not make
  // the dashboard impossible to stay on.
  const FRAME_REST_MS = 3000;

  const handle = document.createElement('button');
  handle.type = 'button';
  handle.id = 'xenon-home-handle';
  handle.className = 'home-handle';
  handle.dataset.i18nTitle = 'native_home_handle';
  handle.dataset.i18nAriaLabel = 'native_home_handle';
  handle.title = tr('native_home_handle', 'Show the desktop');
  handle.setAttribute('aria-label', handle.title);
  handle.addEventListener('click', goHome);
  document.body.appendChild(handle);

  let lastFrameSwipe = -Infinity;
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (d?.xenonSdk !== 1 || d.type !== 'swipe_up' || !Number.isFinite(d.from) || !e.source || !canSwipe()) return;
    const frame = window.NativeBridgeWidgetFrame(e.source);
    if (!frame || e.timeStamp - lastFrameSwipe < FRAME_REST_MS) return;
    // The frame counts in its own pixels: a scaled tile draws them larger or smaller.
    const box = frame.getBoundingClientRect();
    const began = box.bottom - d.from * (box.height / (frame.clientHeight || box.height));
    if (began < window.innerHeight - EDGE_ZONE || began > window.innerHeight || box.right <= 0 || box.left >= window.innerWidth) return;
    lastFrameSwipe = e.timeStamp;
    goHome();
  });

  return {
    owns: (target) => handle.contains(target),
    // In "widgets only" the dashboard is a window with its own title bar, opened for a moment.
    show: (on) => {
      handle.hidden = !on || !!window.UsageMode?.widgetsOnly(typeof hubSettings === 'object' && hubSettings ? hubSettings.usageMode : '');
      document.body.classList.toggle('has-home-handle', !handle.hidden);
    },
  };
};

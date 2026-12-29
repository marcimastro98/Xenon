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

// Swipes are heard only on the port each widget page hands over before the widget's own code runs. Any
// later port is the widget's own, until that page says goodbye with the key it came with: then the
// first port is again the next page's. A widget never sees the key, and what a page sends while it goes
// arrives with no source, so it cannot slip a port of its own in between.
window.NativeBridgeFrameSwipes = () => {
  const heardFrames = new WeakSet();
  const pages = new Map();   // key -> what to do when that page goes: its goodbye no longer names its frame
  let heard = null;
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (d?.xenonSdk !== 1 || typeof d.key !== 'string') return;
    if (d.type === 'swipe_bye') {
      pages.get(d.key)?.();
      pages.delete(d.key);
    } else if (d.type === 'swipe_port' && e.source && e.ports[0] && !heardFrames.has(e.source)) {
      const { source, ports: [port] } = e;
      heardFrames.add(source);
      port.onmessage = (m) => heard?.(source, m.data);
      pages.set(d.key, () => { port.close(); heardFrames.delete(source); });
    }
  });
  return { listen: (fn) => { heard = fn; } };
};

window.NativeBridgeHomeHandle = ({ EDGE_ZONE, goHome, canSwipe, frameSwipes, tr }) => {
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

  frameSwipes.listen((source, from) => {
    if (!Number.isFinite(from) || !canSwipe()) return;
    const frame = window.NativeBridgeWidgetFrame(source);
    if (!frame) return;
    // The frame counts in its own pixels: a scaled tile draws them larger or smaller.
    const box = frame.getBoundingClientRect();
    const began = box.bottom - from * (box.height / (frame.clientHeight || box.height));
    if (began < window.innerHeight - EDGE_ZONE || began > window.innerHeight || box.right <= 0 || box.left >= window.innerWidth) return;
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

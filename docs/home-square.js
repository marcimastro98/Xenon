// The home's window on the Bit square (docs/bit-square/, the page is bit.html): the same landscape and the same
// Bits, living in a strip. Its files are asked for only when the strip is near the screen, in the order bit.html
// loads them. A tap on a Bit opens the square with that Bit's card. Without it the strip is a title and a link.
(() => {
  'use strict';
  const NEAR = '400px';
  const FILES = [
    'item-names', 'act-words', 'words', 'hub', 'sprites', 'pixels', 'places', 'ground', 'buildings', 'props', 'life', 'crowd', 'house',
    'train', 'solo', 'together', 'director', 'sky-things', 'heavens', 'camera', 'lively', 'painter', 'tags', 'view',
  ]; // prettier-ignore
  const strip = document.getElementById('square');
  const pause = document.getElementById('square-pause');
  const door = strip?.querySelector('a[href*="bit.html"]');
  if (!strip || !door || typeof IntersectionObserver !== 'function') return;

  const add = (tag, props) =>
    new Promise((done, failed) => {
      const node = Object.assign(document.createElement(tag), props, { onload: done, onerror: failed });
      document.head.append(node);
    });
  const script = (src) => add('script', { src, async: false });

  function enter(who) {
    window.xusage?.('square.click');
    const number = who?.bit && !who.bit.house ? who.bit.number : 0;
    location.href = number ? `${door.pathname}#${number}` : door.pathname;
  }

  async function open() {
    await Promise.all([
      add('link', { rel: 'stylesheet', href: '/bit-square/square.css' }),
      ...['/create/bit-kit.js', '/bit-profile-words.js', ...FILES.map((name) => `/bit-square/${name}.js`)].map(script),
    ]);
    const { hub, crowd, house, view, director, painter } = window.BitSquare;
    crowd.open(painter.doors);
    view.on.touch = enter;
    view.start();
    strip.classList.add('is-open');
    pause.hidden = matchMedia('(prefers-reduced-motion: reduce)').matches; // nothing moves by itself then
    const [stats] = await Promise.all([hub.stats(), hub.items()]);
    if (stats) {
      hub.from(Math.floor(Math.random() * stats.born));
      crowd.join(stats.recent, { fresh: true });
      crowd.join((await hub.more()) || []);
    }
    crowd.join(house.bits());
    crowd.fill();
    director.start();
    view.still();
  }

  pause.addEventListener('click', () => {
    const stop = pause.getAttribute('aria-pressed') !== 'true';
    pause.setAttribute('aria-pressed', String(stop));
    window.BitSquare.view.pause(stop);
  });

  const near = new IntersectionObserver(
    ([e]) => {
      if (!e.isIntersecting) return;
      near.disconnect();
      open().catch((err) => console.warn('The Bit square did not open:', err?.message || err));
    },
    { rootMargin: NEAR },
  );
  // Never while the page itself is still loading: the first screen and the download come first.
  if (document.readyState === 'complete') near.observe(strip);
  else window.addEventListener('load', () => near.observe(strip), { once: true });
})();

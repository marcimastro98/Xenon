// docs/bit-square/tally.js: how far people go on this page, as anonymous counts: each step once a visit, sent
// with the site's other counts (analytics.js: an id and a number, nothing else). Against `open` they say how
// many of a hundred who come in walk around, meet a Bit, dress one, and how long they stay. `down` is a visit
// that found no Bits because the hub did not answer.
(() => {
  'use strict';
  const S = window.BitSquare;
  const STAYED = [10, 30, 60, 180]; // seconds with the page on screen
  const DRAGGED = 5; // pixels, as view.js
  // What is pressed, and the step it is.
  const PRESSED = [
    ['.sq-arrow', 'walk'],
    ['#wardrobe [data-item]', 'dress'],
    ['#sq-computer, #sq-hatch', 'lab'],
    ['a[href$="#support"]', 'support'],
    ['[data-track="download_click"]', 'get'],
  ];
  const ROOMS = ['shop', 'share']; // seen, by going down to them
  const done = new Set();

  /** That step was taken: counted the first time only. */
  function did(step) {
    if (done.has(step)) return;
    done.add(step);
    window.xusage?.(`square.${step}`);
    window.xtrack?.('bit_square', { step });
  }

  document.addEventListener('click', (e) => {
    for (const [what, step] of PRESSED) if (e.target.closest?.(what)) did(step);
  });
  const scene = document.getElementById('sq-scene');
  let from = null;
  scene.addEventListener('pointerdown', (e) => {
    from = e.clientX;
  });
  scene.addEventListener('pointermove', (e) => {
    if (from !== null && Math.abs(e.clientX - from) > DRAGGED) did('walk');
  });
  for (const end of ['pointerup', 'pointercancel']) scene.addEventListener(end, () => (from = null));
  scene.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') did('walk');
  });

  const rooms = new IntersectionObserver(
    (seen) => {
      for (const e of seen) if (e.isIntersecting) did(e.target.id);
    },
    { rootMargin: '-40% 0px' },
  );
  for (const id of ROOMS) rooms.observe(document.getElementById(id));

  let seconds = 0;
  const clock = setInterval(() => {
    if (document.hidden) return;
    seconds++;
    if (STAYED.includes(seconds)) did(`t${seconds}`);
    if (seconds >= STAYED.at(-1)) clearInterval(clock);
  }, 1000);

  did('open');
  S.tally = Object.freeze({ did });
})();

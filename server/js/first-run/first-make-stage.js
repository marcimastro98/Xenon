'use strict';

// The stage of "make your own widget" (js/first-run/first-make.js): the real widget, from the page that
// ships with Xenon, in the same sealed frame every widget has. It waits, empty, for the way beside it to
// build it (`build`). It is given its options
// and nothing else: a widget that reads the PC gets a made-up reading that goes up and down here, and asks
// for the real one when it is kept.
(() => {
  const BLOCKS = 40;
  const BUILD_MS = 950;
  const WAVE_MS = 1100;
  const WAVE = Object.freeze([14, 32, 58, 88, 96, 70, 36, 18]);   // how hard an invented PC works
  const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

  // What covers the widget until it is built: Bit's pixels.
  function cover() {
    const box = makeEl('div', 'fm-blocks');
    box.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < BLOCKS; i++) {
      const one = makeEl('i');
      one.style.setProperty('--n', String((i * 17) % BLOCKS));   // not in a row: they land here and there
      box.append(one);
    }
    return box;
  }

  function create() {
    const node = makeEl('div', 'fm-stage');
    const frame = makeEl('iframe', 'fm-frame');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.title = '';
    const over = cover();
    node.append(frame, over);
    const say = (msg) => frame.contentWindow?.postMessage({ xenonSdk: 1, ...msg }, '*');
    let options = {};
    let reads = false;
    let up = false;      // its page is there and asked for what it needs
    let built = false;
    let on = false;
    let timer = 0;
    let building = 0;
    let beat = 0;

    function begin() {
      if (on || !up || !built) return;
      on = true;
      node.classList.add('is-up');
      say({ type: 'init', api: 1, options, lang: document.documentElement.lang || 'en', streams: reads ? ['system'] : [], actions: [], theme: { text: '#f3f1f6', appearance: 'dark', accent: '#6be675', background: '#14121a' } });
      say({ type: 'visibility', visible: true });
      if (!reads) return;
      const work = () => say({ type: 'data', stream: 'system', data: { cpu: WAVE[beat % WAVE.length], gpu: WAVE[(beat++ + 1) % WAVE.length] } });
      work();
      timer = setInterval(work, WAVE_MS);
    }
    function onMessage(e) {
      if (e.source !== frame.contentWindow || e.data?.xenonSdk !== 1 || e.data.type !== 'hello') return;
      up = true;
      begin();
    }
    addEventListener('message', onMessage);

    return {
      node,
      /** The widget's page, and whether it reads the PC. */
      load(got) { reads = got.reads; frame.src = got.src; },
      build() {
        if (built || building) return;
        node.classList.add('is-building');
        building = setTimeout(() => { built = true; begin(); }, still() ? 0 : BUILD_MS);
      },
      /** There at once: they have seen enough of it being built. */
      now() { clearTimeout(building); built = true; begin(); },
      set(next) { options = next; if (on) say({ type: 'options', values: next }); },
      stop() { clearInterval(timer); clearTimeout(building); removeEventListener('message', onMessage); node.remove(); },
    };
  }

  window.FirstMakeStage = Object.freeze({ create });
})();

'use strict';

// The stage of "make your own widget" (js/first-run/first-make.js): the real widget, from the page that
// ships with Xenon, in the same sealed frame every widget has. Bit's pixels put it together, then it
// starts. It is given its options and nothing else: a widget that reads the PC gets a made-up reading that
// goes up and down here, and asks for the real one when it is kept.
(() => {
  const BLOCKS = 40;
  const BUILD_MS = 950;
  const WAVE_MS = 1100;
  const WAVE = Object.freeze([14, 32, 58, 88, 96, 70, 36, 18]);   // how hard an invented PC works
  const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

  /**
   * @param {string} src the widget's page
   * @param {{ reads?: boolean }} [about] whether it reads the PC
   */
  function create(src, { reads = false } = {}) {
    const node = makeEl('div', 'fm-stage');
    const frame = makeEl('iframe', 'fm-frame');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.title = '';
    const blocks = makeEl('div', 'fm-blocks');
    blocks.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < BLOCKS; i++) {
      const block = makeEl('i');
      block.style.setProperty('--n', String((i * 17) % BLOCKS));   // not in a row: they land here and there
      blocks.append(block);
    }
    node.append(frame, blocks);
    const say = (msg) => frame.contentWindow?.postMessage({ xenonSdk: 1, ...msg }, '*');
    let options = {};
    let up = false;      // its page is there and asked for what it needs
    let built = still();
    let on = false;
    let timer = 0;
    let beat = 0;

    function begin() {
      if (on || !up || !built) return;
      on = true;
      node.classList.add('is-up');
      say({ type: 'init', api: 1, options, lang: document.documentElement.lang || 'en', streams: reads ? ['system'] : [], actions: [], theme: { text: '#f3f1f6', appearance: 'dark', accent: '#6be675', background: '#14121a' } });
      say({ type: 'visibility', visible: true });
      if (reads) timer = setInterval(() => say({ type: 'data', stream: 'system', data: { cpu: WAVE[beat % WAVE.length], gpu: WAVE[(beat++ + 1) % WAVE.length] } }), WAVE_MS);
    }
    function onMessage(e) {
      if (e.source !== frame.contentWindow || e.data?.xenonSdk !== 1 || e.data.type !== 'hello') return;
      up = true;
      begin();
    }
    addEventListener('message', onMessage);
    const building = built ? 0 : setTimeout(() => { built = true; begin(); }, BUILD_MS);
    frame.src = src;

    return {
      node,
      set(next) { options = next; if (on) say({ type: 'options', values: next }); },
      stop() { clearInterval(timer); clearTimeout(building); removeEventListener('message', onMessage); node.remove(); },
    };
  }

  window.FirstMakeStage = Object.freeze({ create });
})();

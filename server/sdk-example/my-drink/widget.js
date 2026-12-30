'use strict';
// A glass your PC drinks from. It reads one stream, `system` (manifest.json), the PC's state every couple
// of seconds, and shows the busier of the processor and the graphics card.
// Protocol: docs/WIDGET_SDK.md in the Xenon repository.
(() => {
  const FULL = 26;          // where the drink's surface stands in a full glass, in the drawing's units
  const EMPTY = 128;
  const BUBBLES = 7;
  const EASE = 0.35;        // how much of the way to a new reading it goes at once: a spike is a sip, not a gulp
  const REFILL_MS = 2600;
  const root = document.documentElement;
  const glass = document.getElementById('glass');
  const number = document.getElementById('number');
  const parts = [document.getElementById('drink'), document.getElementById('ice')];
  let load = null;
  let named = '';
  let withNumber = true;
  let refilled = 0;

  const bubbles = document.getElementById('bubbles');
  for (let i = 0; i < BUBBLES; i++) {
    const b = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    b.setAttribute('cx', String(38 + ((i * 37) % 46)));
    b.setAttribute('cy', String(104 + (i % 3) * 4));
    b.setAttribute('r', String(1.4 + (i % 3) * 0.7));
    b.style.setProperty('--t', `${3 + (i % 4)}s`);
    b.style.setProperty('--at', `${-i * 0.9}s`);
    bubbles.append(b);
  }

  function draw() {
    const drunk = Date.now() - refilled < REFILL_MS ? 0 : (load ?? 0) / 100;
    for (const part of parts) part.style.setProperty('--down', `${FULL + (EMPTY - FULL) * drunk}px`);
    number.replaceChildren();
    if (!withNumber || load === null) return;
    const small = document.createElement('small');
    small.textContent = named;
    number.append(`${Math.round(load)}%`, small);
  }

  const reading = (v) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Math.min(100, Math.max(0, Number(v))) : null);

  function onSystem(d) {
    const cpu = reading(d?.cpu);
    const gpu = reading(d?.gpu);
    if (cpu === null && gpu === null) return;
    named = (gpu ?? -1) > (cpu ?? -1) ? 'GPU' : 'CPU';
    const now = Math.max(cpu ?? 0, gpu ?? 0);
    load = load === null ? now : load + (now - load) * EASE;
    draw();
  }

  function set(options) {
    if (/^#[0-9a-f]{6}$/i.test(String(options?.color))) root.style.setProperty('--drink', options.color);
    withNumber = options?.number !== false;
    draw();
  }

  function theme(t) {
    if (!t) return;
    if (t.text) root.style.setProperty('--text', t.text);
    root.dataset.appearance = t.appearance === 'light' ? 'light' : 'dark';
  }

  glass.addEventListener('click', () => { refilled = Date.now(); draw(); setTimeout(draw, REFILL_MS + 20); });

  addEventListener('message', (e) => {
    const m = e.data;
    if (!m || m.xenonSdk !== 1) return;
    if (m.type === 'init') { theme(m.theme); document.body.classList.add('is-seen'); set(m.options); }
    else if (m.type === 'options') set(m.values);
    else if (m.type === 'theme') theme(m.theme);
    else if (m.type === 'data' && m.stream === 'system') onSystem(m.data);
    else if (m.type === 'visibility') document.body.classList.toggle('is-seen', m.visible !== false);
  });
  parent.postMessage({ xenonSdk: 1, type: 'hello' }, '*');
})();

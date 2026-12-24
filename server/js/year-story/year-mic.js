'use strict';
// The microphone button of the first version (30 April 2026), as the story of the year shows it: one
// element that travels between the screens. A screen with a place for it holds a .ys-seat, and the
// button goes there; its look and its click are the ones its own page had.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const SIZE = 200; // the button's own size (--size); a seat only scales it
  const ON = 'M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm-1-9a1 1 0 0 1 2 0v6a1 1 0 0 1-2 0V5zm6 6c0 2.76-2.24 5-5 5s-5-2.24-5-5H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z';
  const SLASH = 'M4.3 3 21 19.7 19.7 21 3 4.3z';
  // [first pitch, last pitch] of the click, in Hz.
  const CLICK = Object.freeze({ on: [620, 380], off: [480, 220] });
  let audio = null;

  function icon(name, ...paths) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', name);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of paths) {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
    return svg;
  }

  function click(muted) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    audio = audio || new Audio();
    if (audio.state === 'suspended') audio.resume();
    const [from, to] = muted ? CLICK.off : CLICK.on;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const now = audio.currentTime;
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(to, now + 0.08);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  // Where a seat stands on the stage before any transform: what is around it may still be moving.
  function seatBox(seat, stage) {
    let [x, y] = [0, 0];
    for (let node = seat; node && node !== stage; node = node.offsetParent) { x += node.offsetLeft; y += node.offsetTop; }
    return { x, y, w: seat.offsetWidth };
  }

  /**
   * @param {HTMLElement} stage
   * @param {{ label: string, signal: AbortSignal, onPress: (muted: boolean) => void }} opts
   */
  function make(stage, { label, signal, onPress }) {
    const node = Object.assign(document.createElement('button'), { type: 'button', className: 'ys-mic' });
    node.setAttribute('aria-label', label);
    node.setAttribute('aria-pressed', 'false');
    node.append(icon('on', ON), icon('off', ON, SLASH));
    let box = { x: 0, y: 0, w: 0 };
    node.addEventListener('click', () => {
      const muted = node.getAttribute('aria-pressed') !== 'true';
      node.setAttribute('aria-pressed', String(muted));
      click(muted);
      onPress(muted);
    }, { signal });

    const put = (x, y, k) => {
      node.style.setProperty('--x', `${x}px`);
      node.style.setProperty('--y', `${y}px`);
      node.style.setProperty('--k', String(k));
    };

    /** To its place on `scene`, or gone where there is none; `now` without the journey. */
    function place(scene, now = false) {
      const seat = scene.querySelector('.ys-seat');
      node.classList.toggle('is-placing', now);
      node.disabled = !('press' in scene.dataset);
      node.classList.toggle('is-away', !seat);
      if (seat) {
        box = seatBox(seat, stage);
        put(box.x, box.y, box.w / SIZE);
      } else put(box.x + box.w / 2, box.y + box.w / 2, 0);
      if (now) { node.getBoundingClientRect(); node.classList.remove('is-placing'); }
    }
    return { node, place };
  }

  window.YearMic = Object.freeze({ make });
})();

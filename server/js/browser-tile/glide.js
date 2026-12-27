// Wheel turns sent to a page the server draws. Its browser jumps the whole turn in one picture, where a
// browser on a screen slides: here one turn becomes a short slide, a step for each frame.
'use strict';

window.BrowserTileGlide = () => {
  const NOTCH = 40;               // from here on it is a wheel's click; a trackpad sends less, already smooth
  const LINE = 40;                // points in a line, for the browsers that count in lines
  const SETTLE_MS = 55;           // how fast the slide dies down
  const FRAME_MS = 1000 / 60;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let rest = { x: 0, y: 0 };
  let send = null;
  let last = 0;

  function step(now) {
    const share = 1 - Math.exp(-Math.min(50, Math.max(FRAME_MS / 2, now - last)) / SETTLE_MS);
    last = now;
    const part = (left) => (Math.abs(left) <= 1 ? left : left * share);
    const move = { x: part(rest.x), y: part(rest.y) };
    rest = { x: rest.x - move.x, y: rest.y - move.y };
    send(move.x, move.y);
    if (rest.x || rest.y) requestAnimationFrame(step); else send = null;
  }

  /** @param {WheelEvent} e @param {(x: number, y: number) => void} sendTurn how a turn reaches the page */
  return (e, sendTurn) => {
    const unit = e.deltaMode === 1 ? LINE : 1;
    const turn = { x: e.deltaX * unit, y: e.deltaY * unit };
    if (still.matches || (!send && Math.max(Math.abs(turn.x), Math.abs(turn.y)) < NOTCH)) { sendTurn(turn.x, turn.y); return; }
    // The other way: what was left of the slide is dropped.
    rest = { x: rest.x * turn.x < 0 ? turn.x : rest.x + turn.x, y: rest.y * turn.y < 0 ? turn.y : rest.y + turn.y };
    const sliding = !!send;
    send = sendTurn;
    if (!sliding) { last = performance.now(); requestAnimationFrame(step); }
  };
};

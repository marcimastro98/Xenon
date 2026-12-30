'use strict';
// What Xenon can drive on this PC, found by itself for the first run and for Bit's one card: the pump's
// screen, the LED lights and the fans. Each is null where there is none, so a laptop or a Mac hears of
// nothing it cannot do. It only looks: nothing is lit, drawn on or driven here. The three are read side
// by side, and one that is late or fails is "not found", never a wait for the person.

const DEADLINE_MS = 3500;

/**
 * The fans worth showing: what turns air. `on`: Airflow drives them already.
 * @param {{ drive?: string, fans?: Array<{ kind?: string }> } | null} view airflow/actions.js view()
 */
function fansOf(view) {
  const fans = (Array.isArray(view?.fans) ? view.fans : []).filter((f) => f?.kind !== 'pump');
  return fans.length ? { count: fans.length, on: view?.drive === 'on' } : null;
}

/** @param {{ pump: () => any, lights: () => any, fans: () => any, deadlineMs?: number, warn?: (msg: string) => void }} deps */
function createHardware({ pump, lights, fans, deadlineMs = DEADLINE_MS, warn = (msg) => console.warn(msg) }) {
  async function inTime(name, read) {
    let timer = null;
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), deadlineMs); });
    const asked = Promise.resolve().then(read).catch((e) => { warn(`hardware: the ${name} could not be read (${e.message})`); return null; });
    try { return (await Promise.race([asked, late])) || null; } finally { clearTimeout(timer); }
  }
  return {
    async found() {
      const [p, l, f] = await Promise.all([inTime('pump screen', pump), inTime('lights', lights), inTime('fans', fans)]);
      return { pump: p, lights: l, fans: fansOf(f) };
    },
  };
}

module.exports = { createHardware, fansOf, DEADLINE_MS };

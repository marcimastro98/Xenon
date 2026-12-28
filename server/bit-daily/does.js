'use strict';
// What the button under the day's fact does on this PC (daily.js): a page opens the disk screen; a game starts; the
// pictures of this day come as ids a page can show; the oldest file is shown in its folder; the fans go one mode
// quieter, which can be taken back.

const PICTURES = 3;

// The first, the last and the ones between, evenly: a few that tell the whole day.
const spread = (list, n) => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))]));

const gone = Object.freeze({ ok: false, error: 'not_found' });

/**
 * @param {{
 *   airflow: { store: any, actions: any }, start: (id: string) => Promise<any>, reveal: (path: string) => void,
 *   hand: (paths: string[]) => string[], pictures: () => Promise<string[]>, oldest: () => Promise<string>,
 * }} deps
 *   start: a Steam game by its id; hand: files as ids a page can ask for; pictures, oldest: where those of today are
 */
function createDoes({ airflow, start, reveal, hand, pictures, oldest }) {
  const mode = (to) => airflow.actions.run({ type: 'airflowMode', mode: to });

  return {
    disk: { run: async () => ({ ok: true, open: 'disk' }) },
    play: { run: async (told) => { await start(told.ref); return { ok: true }; } },
    look: {
      async run() {
        const paths = await pictures();
        return paths.length ? { ok: true, pics: hand(spread(paths, PICTURES)) } : gone;
      },
    },
    reveal: {
      async run() {
        const file = await oldest();
        if (!file) return gone;
        reveal(file);
        return { ok: true };
      },
    },
    quiet: {
      async run() {
        const was = (await airflow.store.ready()).mode;
        const out = await mode('quiet');
        return out.ok ? { ok: true, undo: was } : out;
      },
      undo: (told) => mode(told.undo),
    },
  };
}

module.exports = { createDoes };

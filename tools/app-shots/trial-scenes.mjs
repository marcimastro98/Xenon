// The pass trial's scenes: the reminder two days before the end, and the end card.

// A pass trial that ended yesterday, with three real Store entries used, so the
// end card loads their real pictures, plus Lyrics, which takes the website's.
// endsAt is read when the scene runs: a day from now, inside the reminder's two days.
const TRIAL_REMIND = { ok: true, state: 'active', endsAt: Date.now() + 86400000, tried: [{ entryId: 'feature-lyrics', name: 'Lyrics', kind: 'feature', widgetIds: [], tiles: [] }, { entryId: 'lakeside', name: 'Lakeside', kind: 'theme', widgetIds: [], tiles: [] }] };
const TRIAL_ENDED = {
  ok: true, state: 'ended', endsAt: Date.parse('2026-10-26T12:00:00Z'), endDone: true,
  tried: [
    { entryId: 'pit-wall', name: 'Pit Wall', kind: 'bundle', widgetIds: [], tiles: [] },
    { entryId: 'lakeside', name: 'Lakeside', kind: 'theme', widgetIds: [], tiles: [] },
    { entryId: 'atelier-78', name: 'Atelier 78', kind: 'bundle', widgetIds: [], tiles: [] },
    { entryId: 'feature-lyrics', name: 'Lyrics', kind: 'feature', widgetIds: [], tiles: [] },
  ],
};
const TRIAL_CATALOG = {
  entries: [
    { id: 'pit-wall', kind: 'bundle', shots: 4 }, { id: 'lakeside', kind: 'theme', shots: 4 },
    { id: 'atelier-78', kind: 'bundle', shots: 4 }, { id: 'feature-lyrics', kind: 'feature', shots: 0 },
  ],
};

export const trialScenes = {
  // The pass trial's end card: what was used in pictures, one way to keep it.
  // trial-pass-ui.js boots 8 s after load and opens the card by itself.
  // Two days before the end: the reminder names what comes off and has the key that keeps it.
  'trial-remind': {
    sizes: ['desk', 'phone'],
    routes: {
      '/api/community/trial': TRIAL_REMIND, '/api/community/trial/check': TRIAL_REMIND,
      '/api/community/supporter': { saved: false },
    },
    open: async () => {
      for (let i = 0; i < 40 && !document.querySelector('.xtoast'); i++) await new Promise((r) => setTimeout(r, 250));
      await new Promise((r) => setTimeout(r, 900));
      return null;
    },
  },
  'trial-end': {
    routes: {
      '/api/community/trial': TRIAL_ENDED, '/api/community/trial/check': TRIAL_ENDED,
      '/api/community/supporter': { saved: false }, '/api/community/catalog': TRIAL_CATALOG,
    },
    open: async () => {
      for (let i = 0; i < 60 && !document.querySelector('.trial-end-gets img'); i++) await new Promise((r) => setTimeout(r, 250));
      await new Promise((r) => setTimeout(r, 1500));
      return '.preset-modal';
    },
  },
  // The third open of the free lyrics, on a PC that never had the free week: the Lyrics widget offered once.
  'lyrics-offer': {
    sizes: ['desk', 'phone'],
    routes: { '/api/features/lyrics': { ok: true, unlocked: false, passTrialAvailable: true }, '/api/community/supporter': { saved: false } },
    open: async () => {
      for (let i = 0; i < 40 && !window.MediaLyrics; i++) await new Promise((r) => setTimeout(r, 250));
      for (let i = 0; i < 3; i++) await window.MediaLyrics.maybeOffer();
      await new Promise((r) => setTimeout(r, 900));
      return null;
    },
  },
};

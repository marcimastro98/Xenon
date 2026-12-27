// What a key's trigger runs: one action, or a list of steps with their pauses, each of them always or
// only while something is on or off ("mute me, but only if the stream is live"). For the page
// (window.DeckTriggerSteps), the server and the tests. No DOM.
'use strict';

(() => {
  const DELAY_MAX_MS = 10000;

  // What a step can wait on: live states with no name to choose (js/deck/deck-model.js evaluateKeyState).
  const WHEN_SOURCES = Object.freeze(['gameRunning', 'micMuted', 'speakerMuted', 'mediaPlaying', 'obsStreaming', 'obsRecording', 'recordingOn', 'replayOn', 'discordMuted', 'timerRunning']);

  function clampDelay(value) {
    const n = Math.round(Number(value));
    return Number.isFinite(n) ? Math.max(0, Math.min(DELAY_MAX_MS, n)) : 0;
  }

  /** { source, not? } as stored on a step, or null when it is none of the above. */
  function cleanWhen(raw) {
    if (!raw || typeof raw !== 'object' || !WHEN_SOURCES.includes(raw.source)) return null;
    return raw.not === true ? { source: raw.source, not: true } : { source: raw.source };
  }

  /**
   * The steps to run at this press. Every condition is answered here, before the first step runs: "go
   * live if off air, stop if live" would otherwise do both, the second step seeing what the first did.
   * null when one of them cannot be told: half of the key could be the wrong half, so none of it runs.
   * @template {{ when?: { source: string, not?: boolean } }} Step
   * @param {Step[]} steps
   * @param {Record<string, boolean | null>} states what whenSources() asked for, as it is now
   * @returns {Step[] | null}
   */
  function stepsNow(steps, states) {
    if (whenSources(steps).some((source) => typeof states[source] !== 'boolean')) return null;
    return steps.filter(({ when }) => !when || states[when.source] !== !!when.not);
  }
  const whenSources = (steps) => [...new Set(steps.flatMap(({ when }) => (when ? [when.source] : [])))];

  const make = ({ validateAction }) => {
    // Invalid steps are dropped, so what comes out can be run or stored as it is.
    function cleanSteps(list) {
      const out = [];
      for (const s of Array.isArray(list) ? list : []) {
        const action = validateAction(s?.action);
        if (!action) continue;
        const when = cleanWhen(s.when);
        // A condition this version does not know: running the step anyway could end a stream.
        if (s.when && !when) continue;
        out.push({ action, delayMs: clampDelay(s.delayMs), ...(when && { when }) });
      }
      return out;
    }

    // A trigger (a single action, or { steps: [...] }) as a list of [{ action, delayMs, when? }].
    function triggerSteps(trigger) {
      if (!trigger || typeof trigger !== 'object') return [];
      return cleanSteps(Array.isArray(trigger.steps) ? trigger.steps : [{ action: trigger }]);
    }

    // The smallest trigger for a list of steps: null when empty, the bare action for one plain step.
    function compactTrigger(steps) {
      const out = cleanSteps(steps);
      if (!out.length) return null;
      return out.length === 1 && !out[0].delayMs && !out[0].when ? out[0].action : { steps: out };
    }

    return { clampDelay, triggerSteps, compactTrigger };
  };

  const api = { WHEN_SOURCES, cleanWhen, whenSources, stepsNow, make };
  if (typeof window !== 'undefined') window.DeckTriggerSteps = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

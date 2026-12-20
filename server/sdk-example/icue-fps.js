// iCUE's FPS plugin (Fpsdataprovider) for a converted widget, fed by Xenon's `perf` stream (Widget SDK
// §3c-ter): the frame rate reaching the screen, whether one is readable, and the game's process.
// Registered in the kit (icue-kit.js) for the bridge.
(function () {
  'use strict';

  const kit = window.__xenonIcueKit;
  if (!kit) return;
  const [asyncResponse, respond] = kit.signal();
  const [fpsUpdated, fpsEmit] = kit.signal();
  const [fpsAvailabilityChanged, availableEmit] = kit.signal();
  const [processChanged, processEmit] = kit.signal();
  const now = { fps: 0, available: false, process: '' };
  const answer = (f) => (rid) => setTimeout(() => respond(rid, now[f]), 0);
  const plugin = {
    asyncResponse, fpsUpdated, fpsAvailabilityChanged, processChanged,
    getCurrentFps: answer('fps'), getFpsAvailable: answer('available'), getCurrentProcess: answer('process'),
  };

  function data(_stream, d, started) {
    const available = !!(d && d.active && Number.isFinite(d.fps));
    const fps = available ? d.fps : 0;
    const process = String((d && (d.process || d.game)) || '');
    const was = { ...now };
    Object.assign(now, { fps, available, process });
    if (!started) return;
    if (was.available !== available) availableEmit(available);
    if (was.process !== process) processEmit(process);
    if (available) fpsEmit(fps);
  }

  kit.plugins.Fpsdataprovider = { plugin, streams: ['perf'], data };
})();

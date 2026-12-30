'use strict';
// What the first run and Bit's card can offer for the pump plugged in (starter-presets/hardware.js),
// or null: `way` is how Xenon gets onto it ('direct' at once, 'icue' and 'cam' through that program),
// `on` whether it is there already. A CORSAIR pump that needs iCUE is offered only where iCUE is
// installed: without it there is no next step to give.

/**
 * @param {{ detect: () => Promise<any[]>, direct: { free: (pump: any) => Promise<boolean> } | null,
 *   isOn: () => Promise<boolean>, hasIcue: () => Promise<boolean> }} deps
 */
function createOffer({ detect, direct, isOn, hasIcue }) {
  return async function offer() {
    const pump = (await detect())[0];
    if (!pump) return null;
    const { brand, model, shape, route } = pump;
    const way = direct && pump.direct && await direct.free(pump).catch(() => false) ? 'direct' : route;
    if (way === 'icue' && !(await hasIcue())) return null;
    return { brand, model, shape, way, on: await isOn() };
  };
}

module.exports = { createOffer };

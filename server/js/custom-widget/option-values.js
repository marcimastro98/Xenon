// A Store widget's option values as the widget gets them (init.options, the options message):
// - a picked picture or video (`media` option, server/widget-media/) becomes its address under the
//   widget's own files, so a paired phone loads it too, with its kind and size; null when none;
// - a place (`place` option, server/widget-options/places.js) becomes { id, name, lat, lon }, the
//   PC's own place when the person left it empty (`optionAuto`), only for a widget allowed the
//   weather (it says where the PC is); null when not allowed or not known yet;
// - a sensor list (`sensors` option) becomes [{ sensor, color }], null for the widget's own pick.
(() => {
  'use strict';

  const MEDIA_RE = /^[a-z][a-zA-Z0-9_-]{0,31}\.[a-f0-9]{8}\.(\d{1,5})x(\d{1,5})\.(jpe?g|png|webp|gif|webm|mp4)$/;
  const PLACE_RE = /^([1-9]\d{0,11});(-?\d{1,2}(?:\.\d{1,6})?);(-?\d{1,3}(?:\.\d{1,6})?);([^;]{1,80})$/;

  function mediaValue(assetBase, name) {
    const m = typeof name === 'string' ? MEDIA_RE.exec(name) : null;
    if (!m) return null;
    const url = new URL(assetBase + '__xenon-media/' + name, window.location.href).href;
    return { url, type: /^(webm|mp4)$/.test(m[3]) ? 'video' : 'image', width: Number(m[1]), height: Number(m[2]) };
  }

  function placeValue(stored) {
    const m = typeof stored === 'string' ? PLACE_RE.exec(stored) : null;
    return m ? { id: Number(m[1]), name: m[4], lat: Number(m[2]), lon: Number(m[3]) } : null;
  }

  // `id=#rrggbb,…` (server/widget-options/options.js) as [{ sensor, color }]; '' (the widget's pick) is null.
  function sensorsValue(stored) {
    if (typeof stored !== 'string' || !stored) return null;
    return stored.split(',').map((p) => {
      const eq = p.lastIndexOf('=');
      return { sensor: p.slice(0, eq), color: p.slice(eq + 1) };
    });
  }

  /**
   * @param {{ options?: unknown, optionValues?: unknown, optionAuto?: unknown } | null} pkg
   * @param {string} assetBase @param {boolean} mayLocate the widget was allowed the weather
   */
  function valuesOf(pkg, assetBase, mayLocate) {
    const v = pkg?.optionValues;
    const auto = mayLocate && pkg?.optionAuto && typeof pkg.optionAuto === 'object' ? pkg.optionAuto : {};
    const out = v && typeof v === 'object' && !Array.isArray(v) ? { ...v } : {};
    for (const o of (pkg && Array.isArray(pkg.options) ? pkg.options : [])) {
      if (o?.kind === 'media') out[o.id] = mediaValue(assetBase, out[o.id]);
      if (o?.kind === 'place') out[o.id] = placeValue(out[o.id] || auto[o.id]);
      if (o?.kind === 'sensors') out[o.id] = sensorsValue(out[o.id]);
    }
    return out;
  }

  window.CustomWidgetOptionValues = { valuesOf };
})();

// A Store widget's option values as the widget gets them (init.options, the options message): a
// picked picture or video (`media` option, server/widget-media/) becomes its address under the
// widget's own files, so a paired phone loads it too, with its kind and size; null when none.
(() => {
  'use strict';

  const NAME_RE = /^[a-z][a-zA-Z0-9_-]{0,31}\.[a-f0-9]{8}\.(\d{1,5})x(\d{1,5})\.(jpe?g|png|webp|gif|webm|mp4)$/;

  function mediaValue(assetBase, name) {
    const m = typeof name === 'string' ? NAME_RE.exec(name) : null;
    if (!m) return null;
    const url = new URL(assetBase + '__xenon-media/' + name, window.location.href).href;
    return { url, type: /^(webm|mp4)$/.test(m[3]) ? 'video' : 'image', width: Number(m[1]), height: Number(m[2]) };
  }

  /** @param {{ options?: unknown, optionValues?: unknown } | null} pkg @param {string} assetBase */
  function valuesOf(pkg, assetBase) {
    const v = pkg?.optionValues;
    const out = v && typeof v === 'object' && !Array.isArray(v) ? { ...v } : {};
    for (const o of (pkg && Array.isArray(pkg.options) ? pkg.options : [])) {
      if (o && o.kind === 'media') out[o.id] = mediaValue(assetBase, out[o.id]);
    }
    return out;
  }

  window.CustomWidgetOptionMedia = { valuesOf };
})();

// iCUE's Link plugin (Linkprovider, "Url") for a converted widget: `open(link)` opens an address in the
// person's own browser, through Xenon's `openUrl` action (http and https only; Xenon asks the person
// the first time a widget opens a domain). Registered in the kit (icue-kit.js).
(function () {
  'use strict';

  const kit = window.__xenonIcueKit;
  if (!kit) return;
  const plugin = {
    open(link) {
      if (typeof link !== 'string' || !/^https?:\/\//i.test(link)) return;
      kit.action({ type: 'openUrl', url: link });
    },
  };

  kit.plugins.Linkprovider = { plugin, streams: [], data() {} };
})();

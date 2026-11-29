'use strict';
// Bit's add_starter_page (ai/core-tools-dashboard.js), checked here before the dashboard runs it
// (js/starter-presets/starter-page.js): a layout the table does not have is answered with the
// ones it has, instead of "done" for a page that never came.

const presets = require('../shared/src/starter-presets.js');

/** @param {{ layout?: string }} [args] what the model sent */
function requestMiss(args) {
  return presets.IDS.includes(args?.layout) ? null : { ok: false, error: 'unknown_layout', layouts: [...presets.IDS] };
}

module.exports = { requestMiss };

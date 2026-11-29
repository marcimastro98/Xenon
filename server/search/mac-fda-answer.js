'use strict';
// Whether macOS has answered the Full Disk Access question since the engine started.
// macDiskAccess.granted starts true so nothing is withheld before the first probe,
// which makes it no proof of a grant: the dashboard remembers "this Mac gave the
// permission" only once macOS said so (living-index-roots.js sets it, routes-files.js reads it).

const macFdaAnswer = { answered: false };

module.exports = { macFdaAnswer };

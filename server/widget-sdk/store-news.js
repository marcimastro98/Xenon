// Which saves of a widget's store the other screens hear about.
'use strict';

// A widget's own changes in the moments after a restart are stored in silence (`quiet`), or two screens
// would restart each other without end. The other screens are still owed those changes: the next save of
// the key tells them, also when the value is the one already held.
const MAX_OWED = 256;   // hard bound against a widget that makes up keys
const owed = new Map();   // namespace → Set of keys changed in silence

// `key` is '' for the whole store.
function storeSaveIsNews({ ns, key, changed, quiet }) {
  const keys = owed.get(ns) || new Set();
  if (quiet) {
    if (changed && keys.size < MAX_OWED) owed.set(ns, keys.add(key));
    return false;
  }
  const wasOwed = keys.delete(key);
  if (!key) keys.clear();
  if (!keys.size) owed.delete(ns);
  return changed || wasOwed;
}

module.exports = { storeSaveIsNews };

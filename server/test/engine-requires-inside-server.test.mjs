// The engine reaches @xenon/core through server/shared (the junction to packages/core),
// never by a path that climbs out of server/: CI's throwaway engines copy server/ alone,
// and a require of ../../packages/... stopped them all before they answered (Dec 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['node_modules', 'test', 'data', 'shared']);
// Read inside a try with a fallback: the version of the build, from the root package.json.
const ALLOWED = new Set(['updates/app-version.js -> ../../package.json']);

function engineFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) engineFiles(full, out);
    else if (/\.(c?js)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test('no engine file requires a module outside server/', () => {
  const outside = [];
  for (const file of engineFiles(SERVER)) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/require\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
      const target = path.resolve(path.dirname(file), m[1]);
      const line = `${path.relative(SERVER, file).replaceAll('\\', '/')} -> ${m[1]}`;
      if (path.relative(SERVER, target).startsWith('..') && !ALLOWED.has(line)) outside.push(line);
    }
  }
  assert.deepEqual(outside, [], 'use ../shared/src/... (server/shared is packages/core)');
});

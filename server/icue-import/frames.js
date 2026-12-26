'use strict';
// The page an iCUE widget shows inside itself (an `<iframe>`, in its markup or made by its code). A
// widget in Xenon can show none: its frame has `frame-src 'none'` (widget-sdk/frame-csp.js), so the
// widget would install and stay a blank tile. Many of these are only the frame of a program on this PC
// that serves its own page (VoiceDeck Touch, Discord 26 Dec 2026): a Browser tile shows that page, so
// its address is worked out here for the import to offer it. Pure.

const THIS_PC = new Set(['localhost', '127.0.0.1', '[::1]']);
const HTML_RE = /\.html?$/i;
const CODE_RE = /\.(m?js|html?)$/i;
const COMMENT_RE = /<!--[\s\S]*?-->/g;
const TAG_RE = /<(?:iframe|embed|object)\b([^>]*)>/gi;
const MADE_RE = /createElement\(\s*['"`](?:iframe|embed|object)['"`]/i;
const SRC_RE = /(?:^|\s)(?:src|data)\s*=\s*["']([^"']+)["']/i;

/** The address when it is a page of a program the widget may reach on this PC, or ''. */
function localPage(src, ports) {
  let url;
  try { url = new URL(src); } catch { return ''; }
  return url.protocol === 'http:' && THIS_PC.has(url.hostname) && ports.includes(Number(url.port)) ? url.href : '';
}

/**
 * @param {Array<{ path: string, bytes: Buffer }>} files the widget's own files
 * @param {number[]} ports the ports on this PC it was granted (hosts.js localPortsOf)
 * @returns {{ url: string } | null} null when it shows no page; `url` is the page a Browser tile can
 *   show in its place, '' when it is not a program's on this PC or cannot be told
 */
function frameOf(files, ports) {
  const written = [];   // the addresses in the markup
  let found = false;
  for (const f of files) {
    if (!CODE_RE.test(f.path)) continue;
    const text = f.bytes.toString('utf8');
    const code = HTML_RE.test(f.path) ? text.replace(COMMENT_RE, '') : text;
    if (MADE_RE.test(code)) found = true;
    for (const m of code.matchAll(TAG_RE)) {
      found = true;
      const src = SRC_RE.exec(m[1])?.[1].trim();
      if (src && src !== 'about:blank') written.push(src);
    }
  }
  if (!found) return null;
  if (written.length) return { url: written.length === 1 ? localPage(written[0], ports) : '' };
  // Its code sets the address: with one program to reach, it is that program's page.
  return { url: ports.length === 1 ? `http://localhost:${ports[0]}/` : '' };
}

module.exports = { frameOf };

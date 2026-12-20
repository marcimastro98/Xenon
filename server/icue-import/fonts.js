'use strict';
// iCUE widgets load fonts built into iCUE (`url("qrc:/fonts/OpenSans-Regular.ttf")` in an
// @font-face), which no browser can reach. Each such @font-face is rewritten to fonts shipped in
// the package: the same family under its open licence (Open Sans, Saira), or the closest open
// one for a commercial face (Bebas Neue for Bebas Neue Pro, Barlow Condensed for DIN
// Condensed). One rule per subset, with its unicode-range, so a page loads only what it shows.
// The files live in server/assets/fonts/icue/ (LICENSE.txt there). Pure.

const path = require('node:path');

const FONT_DIR = 'xenon-icue/fonts';
const QRC_FONT_RE = /qrc:\/fonts\/([A-Za-z0-9._-]+)/;
const FONT_FACE_RE = /@font-face\s*\{[^}]*\}/g;

// iCUE's font file → the shipped family and weight.
const FACES = Object.freeze({
  'OpenSans-Regular.ttf': ['open-sans', 400],
  'OpenSans-SemiBold.ttf': ['open-sans', 600],
  'OpenSans-Bold.ttf': ['open-sans', 700],
  'Saira-Light.ttf': ['saira', 300],
  'Saira-Regular.ttf': ['saira', 400],
  'Saira-Medium.ttf': ['saira', 500],
  'Saira-SemiBold.ttf': ['saira', 600],
  'Bebas-Neue-Pro-Regular.otf': ['bebas-neue', 400],
  'BebasNeuePro-SemiExpBold.ttf': ['bebas-neue', 400],
  'DIN-Condensed-Regular.otf': ['barlow-condensed', 500],
});

const SUBSETS = Object.freeze({
  latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  'latin-ext': 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
  cyrillic: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116',
});

function declaration(block, prop) {
  const m = new RegExp(`(?:^|[;{\\s])${prop}\\s*:\\s*([^;}]+)`, 'i').exec(block);
  return m ? m[1].trim() : '';
}

/**
 * @param {string} text a stylesheet, or an HTML page with <style>
 * @param {string} fromFile the file's path in the package, for relative URLs
 * @param {Set<string>} available font files shipped by the app (e.g. 'open-sans-400-latin.woff2')
 * @returns {{ text: string, used: string[], unknown: string[] }}
 */
function rewriteFonts(text, fromFile, available) {
  const used = new Set();
  const unknown = new Set();
  const out = String(text).replace(FONT_FACE_RE, (block) => {
    const ref = QRC_FONT_RE.exec(block);
    if (!ref) return block;
    const face = FACES[ref[1]];
    if (!face) { unknown.add(ref[1]); return block; }
    const [family, weight] = face;
    const name = declaration(block, 'font-family');
    const style = declaration(block, 'font-style') || 'normal';
    const declaredWeight = declaration(block, 'font-weight') || String(weight);
    const rules = [];
    for (const [subset, range] of Object.entries(SUBSETS)) {
      const file = `${family}-${weight}-${subset}.woff2`;
      if (!available.has(file)) continue;
      used.add(file);
      const url = path.posix.relative(path.posix.dirname(fromFile), `${FONT_DIR}/${file}`);
      rules.push(`@font-face { font-family: ${name}; font-style: ${style}; font-weight: ${declaredWeight}; `
        + `font-display: swap; src: url("${url}") format("woff2"); unicode-range: ${range}; }`);
    }
    return rules.length ? rules.join('\n') : block;
  });
  return { text: out, used: [...used], unknown: [...unknown] };
}

module.exports = { FONT_DIR, rewriteFonts };

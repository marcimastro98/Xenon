'use strict';
// What the window shows when a page of the dashboard is gone from the install folder. A power cut
// while Windows wrote it, or a cleaner, left a tester with `{"error":"internal_error"}` on every
// start and nothing that said what to do (7 Dec 2026). Reinstalling over the copy puts the files
// back and keeps the settings, so the page says that, in the saved language when the words can
// still be read and in English when they cannot. It needs nothing else from the folder.

const LayerI18n = require('../layers/layer-strings.js');

const RELEASES = 'https://github.com/marcimastro98/Xenon/releases/latest';
const ENGLISH = Object.freeze({
  lang: 'en',
  title: 'Xenon is missing some of its files',
  body: 'Some files Xenon needs to show its pages are no longer in its folder, which can happen after a power cut or a disk cleanup. Install Xenon again over this copy: your settings stay as they are.',
  link: 'Download Xenon',
});
const KEYS = Object.freeze({ title: 'engine_files_missing_title', body: 'engine_files_missing_body', link: 'engine_files_missing_link' });

/** True for the error a read of a file that is not there gives. */
const isMissing = (err) => Boolean(err) && err.code === 'ENOENT';

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// The words and the language they are in: all of the saved language, or all English (lang says which, for
// <html lang>, which screen readers and Japanese line breaking go by).
async function words(language) {
  try {
    const code = await LayerI18n.text('locale', language);
    const own = {
      title: await LayerI18n.text(KEYS.title, language),
      body: await LayerI18n.text(KEYS.body, language),
      link: await LayerI18n.text(KEYS.link, language),
    };
    if (own.title && own.body && own.link) return Object.freeze({ lang: String(code || '').split('-')[0] || 'en', ...own });
  } catch { /* the language files can be gone too: English stands in */ }
  return ENGLISH;
}

/** @param {{ lang: string, title: string, body: string, link: string }} w */
function render(w) {
  return `<!DOCTYPE html>\n<html lang="${escapeHtml(w.lang)}"><head><meta charset="UTF-8">`
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + `<title>${escapeHtml(w.title)}</title><style>`
    + 'body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0d1117;color:#e6edf3;'
    + 'font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}'
    + 'main{max-width:34rem;padding:24px}h1{font-size:1.25rem;margin:0 0 12px}p{margin:0 0 20px;color:#c9d1d9}'
    // Japanese and Chinese break between phrases where the engine can, never inside a word.
    + 'h1,p{word-break:auto-phrase;text-wrap:pretty}'
    + 'a{display:inline-block;padding:10px 16px;border-radius:8px;background:#6ee787;color:#0d1117;'
    + 'font-weight:600;text-decoration:none}a:focus-visible{outline:2px solid #e6edf3;outline-offset:3px}'
    + '</style></head><body><main>'
    + `<h1>${escapeHtml(w.title)}</h1><p>${escapeHtml(w.body)}</p>`
    + `<a href="${RELEASES}">${escapeHtml(w.link)}</a>`
    + '</main></body></html>';
}

/**
 * Answers a page request whose file is missing: a 500 that says how to repair it, and one log line
 * naming the file (a name from the install, never a path).
 * @param {any} res
 * @param {string} file
 * @param {string} [language]
 * @param {(line: string) => void} [log]
 */
async function sendMissing(res, file, language, log = (line) => console.error(line)) {
  log(`[engine] ${file} is missing from the install folder: reinstalling Xenon puts it back`);
  const html = render(await words(language));
  res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(html);
}

module.exports = { isMissing, sendMissing, render, words, ENGLISH, KEYS, RELEASES };

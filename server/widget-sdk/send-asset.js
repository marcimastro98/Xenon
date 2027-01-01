'use strict';
// One file of an installed widget package, sent to its sandboxed frame.

const fs = require('node:fs');
const { serveBytesRange, serveFileRange } = require('../http/http-range.js');
const { mimeFor } = require('./package-assets.js');
const { assetCsp } = require('./frame-csp.js');
const { prepareWidgetHtml } = require('./frame-scripts.js');

/**
 * Throws what the disk throws: the route answers 404 or 500.
 *
 * @param {import('http').IncomingMessage} req
 * @param {import('http').ServerResponse} res
 * @param {string} abs a path resolveAsset() returned
 * @param {{csp: string, assetRoot: string}} policy
 */
async function sendWidgetAsset(req, res, abs, { csp, assetRoot }) {
  const mime = mimeFor(abs);
  const headers = {
    'Content-Type': mime,
    'Cache-Control': 'no-cache',
    'Content-Security-Policy': assetCsp(csp, mime),
    'X-Content-Type-Options': 'nosniff',
  };
  // Safari asks for a byte range before it will play any sound.
  if (mime.startsWith('audio/')) {
    serveFileRange(req, res, abs, await fs.promises.stat(abs), { ...headers, 'Accept-Ranges': 'bytes' });
    return;
  }
  const data = await fs.promises.readFile(abs);
  // Widget HTML gets the host scripts injected at serve time; every other asset goes verbatim.
  const body = mime.startsWith('text/html') ? prepareWidgetHtml(data.toString('utf8'), assetRoot) : data;
  res.writeHead(200, headers);
  res.end(body);
}

/**
 * A file of a package being tried, which lives in memory only (trial vault): never kept by the browser.
 *
 * @param {import('http').IncomingMessage} req
 * @param {import('http').ServerResponse} res
 * @param {{mime: string, bytes: Buffer}} file
 * @param {{csp: string, assetRoot: string}} policy
 */
function sendTrialAsset(req, res, { mime, bytes }, { csp, assetRoot }) {
  const headers = {
    'Content-Type': mime,
    'Cache-Control': 'no-store',
    'Content-Security-Policy': assetCsp(csp, mime),
    'X-Content-Type-Options': 'nosniff',
  };
  if (mime.startsWith('audio/')) { serveBytesRange(req, res, bytes, { ...headers, 'Accept-Ranges': 'bytes' }); return; }
  res.writeHead(200, headers);
  res.end(mime.startsWith('text/html') ? prepareWidgetHtml(bytes.toString('utf8'), assetRoot) : bytes);
}

module.exports = { sendTrialAsset, sendWidgetAsset };

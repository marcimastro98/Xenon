// The network of an iCUE widget converted for Xenon (server/icue-import/). In iCUE a widget calls
// `fetch` and `XMLHttpRequest` on the domains its manifest names; in Xenon its frame has no network
// at all, and the host fetches for it (Widget SDK §6, `fetch` → `fetch_result`) on the hosts the
// person approved. This file gives the widget the two calls it knows, carried over that message,
// one at a time with the gap the host asks for, so its own code runs unchanged.
(() => {
  'use strict';

  const GAP_MS = 1050;        // the host takes one fetch a second per widget
  const RETRIES = 3;          // a call refused as too soon is sent again, not failed
  const HEADER_RE = /^(accept|accept-language|content-type|authorization|x-[a-z0-9-]+)$/i;
  const NULL_BODY = [101, 204, 205, 304];
  const post = (msg) => window.parent.postMessage(Object.assign({ xenonSdk: 1 }, msg), '*');

  const queue = [];
  const waiting = new Map();
  let nextId = 1;
  let lastAt = 0;
  let timer = 0;

  function pump() {
    if (timer || !queue.length) return;
    timer = setTimeout(() => {
      timer = 0;
      const job = queue.shift();
      if (!job) return;
      if (job.aborted) { pump(); return; }
      lastAt = Date.now();
      const id = nextId++;
      waiting.set(id, job);
      post({ type: 'fetch', id, url: job.url, method: job.method, headers: job.headers, body: job.body });
      pump();
    }, Math.max(0, lastAt + GAP_MS - Date.now()));
  }

  function headersOf(raw) {
    const out = {};
    const add = (k, v) => { if (HEADER_RE.test(k)) out[k.toLowerCase()] = String(v); };
    if (raw && typeof raw.forEach === 'function' && !Array.isArray(raw)) raw.forEach((v, k) => add(k, v));
    else if (Array.isArray(raw)) raw.forEach(([k, v]) => add(k, v));
    else if (raw && typeof raw === 'object') Object.keys(raw).forEach((k) => add(k, raw[k]));
    return out;
  }

  /** @returns {{ promise: Promise<any>, abort: () => void }} */
  function request(url, method, headers, body) {
    const job = { url, method: (method || 'GET').toUpperCase(), headers, body: typeof body === 'string' ? body : undefined, tries: 0, aborted: false };
    const promise = new Promise((resolve) => { job.done = resolve; });
    queue.push(job);
    pump();
    return { promise, abort: () => { job.aborted = true; job.done({ ok: false, error: 'aborted' }); } };
  }

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (e.source !== window.parent || !m || m.xenonSdk !== 1 || m.type !== 'fetch_result') return;
    const job = waiting.get(m.id);
    if (!job) return;
    waiting.delete(m.id);
    if (job.aborted) return;
    if (!m.ok && m.error === 'rate_limited' && job.tries < RETRIES) {
      job.tries += 1;
      queue.unshift(job);
      pump();
      return;
    }
    job.done(m);
  });

  function bytesOf(m) {
    if (m.encoding !== 'base64') return m.body || '';
    const bin = atob(m.body || '');
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  const absolute = (url) => new URL(String(url), window.location.href).href;

  window.fetch = function xenonFetch(input, init) {
    const opts = init || {};
    const url = absolute(typeof input === 'string' || input instanceof URL ? input : input.url);
    const call = request(url, opts.method || (input && input.method), headersOf(opts.headers), opts.body);
    const signal = opts.signal;
    if (signal) {
      if (signal.aborted) call.abort();
      else signal.addEventListener('abort', call.abort, { once: true });
    }
    return call.promise.then((m) => {
      if (m.error === 'aborted') throw new DOMException('The operation was aborted.', 'AbortError');
      // The browser's own words, which widgets test for; Xenon's reason rides along as the cause.
      if (!m.ok) throw new TypeError('Failed to fetch', { cause: m.error || 'refused' });
      const status = m.status >= 200 && m.status <= 599 ? m.status : 200;
      return new Response(NULL_BODY.includes(status) ? null : bytesOf(m), { status, headers: { 'content-type': m.contentType || '' } });
    });
  };

  // The XMLHttpRequest a widget writes (open, send, the ready-state and load events), over the same
  // calls. Synchronous requests are not offered: iCUE widgets use the asynchronous form.
  class XenonXhr extends EventTarget {
    constructor() {
      super();
      this.readyState = 0;
      this.status = 0;
      this.statusText = '';
      this.responseText = '';
      this.response = '';
      this.responseType = '';
      this.timeout = 0;
      this._headers = {};
      this._contentType = '';
    }

    open(method, url) { this._method = method; this._url = absolute(url); this._set(1); }

    setRequestHeader(k, v) { this._headers[k] = v; }

    getResponseHeader(k) { return String(k).toLowerCase() === 'content-type' ? this._contentType : null; }

    getAllResponseHeaders() { return this._contentType ? `content-type: ${this._contentType}\r\n` : ''; }

    send(body) {
      this._call = request(this._url, this._method, headersOf(this._headers), body);
      if (this.timeout > 0) this._timer = setTimeout(() => { this._call.abort(); this._finish('timeout'); }, this.timeout);
      this._call.promise.then((m) => {
        if (m.error === 'aborted') return;
        clearTimeout(this._timer);
        if (!m.ok) { this._finish('error'); return; }
        this.status = m.status;
        this._contentType = m.contentType || '';
        const text = m.encoding === 'base64' ? '' : (m.body || '');
        this.responseText = text;
        if (this.responseType === 'json') { try { this.response = JSON.parse(text); } catch { this.response = null; } } else this.response = text;
        this._finish('load');
      });
    }

    abort() { if (this._call) this._call.abort(); clearTimeout(this._timer); this._finish('abort'); }

    _set(state) {
      this.readyState = state;
      this._fire('readystatechange');
    }

    _finish(kind) {
      if (this.readyState === 4) return;
      this._set(4);
      this._fire(kind);
      this._fire('loadend');
    }

    _fire(type) {
      const handler = this[`on${type}`];
      const ev = new Event(type);
      if (typeof handler === 'function') handler.call(this, ev);
      this.dispatchEvent(ev);
    }
  }
  XenonXhr.UNSENT = 0;
  XenonXhr.OPENED = 1;
  XenonXhr.DONE = 4;
  window.XMLHttpRequest = XenonXhr;
})();

// The network of an iCUE widget converted for Xenon (server/icue-import/). In iCUE a widget calls
// `fetch` and `XMLHttpRequest` on the domains its manifest names; in Xenon its frame has no network
// at all, and the host fetches for it (Widget SDK §6, `fetch` → `fetch_result`) on the hosts the
// person approved. This file gives the widget the two calls it knows, carried over that message,
// one at a time with the gap the host asks for, so its own code runs unchanged. A program on this PC
// (manifest `localPorts`) is read the same way, and its WebSocket is held by the host (`socket`).
(() => {
  'use strict';

  const GAP_MS = 1050;        // the host takes one fetch a second per widget
  // A socket takes this many messages in this time (widget-sdk/socket-limits.js, and a little more
  // time, for the trip there).
  const SENDS_PER_WINDOW = 20;
  const SEND_WINDOW_MS = 5250;
  const RETRIES = 3;          // a call refused as too soon is sent again, not failed
  const HEADER_RE = /^(accept|accept-language|content-type|authorization|x-[a-z0-9-]+)$/i;
  const NULL_BODY = [101, 204, 205, 304];
  const THIS_PC = ['localhost', '127.0.0.1', '[::1]'];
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
    // A program on this PC is read only: Accept is the one header the host passes there.
    if (THIS_PC.includes(new URL(url).hostname)) headers = headers.accept ? { accept: headers.accept } : {};
    const job = { url, method: (method || 'GET').toUpperCase(), headers, body: typeof body === 'string' ? body : undefined, tries: 0, aborted: false };
    const promise = new Promise((resolve) => { job.done = resolve; });
    queue.push(job);
    pump();
    return { promise, abort: () => { job.aborted = true; job.done({ ok: false, error: 'aborted' }); } };
  }

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (e.source !== window.parent || !m || m.xenonSdk !== 1) return;
    if (m.type === 'socket_result' || m.type === 'socket_event') { onSocketMessage(m); return; }
    if (m.type !== 'fetch_result') return;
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

  // The WebSocket a widget opens to a program on this PC, held by the host: what the program sends
  // arrives as `message` events; the widget sends short text, at the pace the host takes.
  const sockets = new Map();     // open request id or socket id -> XenonSocket
  function onSocketMessage(m) {
    const s = sockets.get(m.type === 'socket_result' ? m.id : m.socket);
    if (s) s._host(m);
  }

  class XenonSocket extends EventTarget {
    constructor(url) {
      super();
      this.url = absolute(url);
      this.readyState = 0;
      this.binaryType = 'blob';
      this.protocol = '';
      this.extensions = '';
      this.bufferedAmount = 0;
      this._out = [];
      this._sends = [];
      const id = `ws${nextId++}`;
      const parsed = new URL(this.url);
      if (parsed.protocol !== 'ws:' || !THIS_PC.includes(parsed.hostname)) { setTimeout(() => this._closed('refused'), 0); return; }
      sockets.set(id, this);
      post({ type: 'socket', op: 'open', id, url: this.url });
    }

    send(data) {
      if (this.readyState !== 1) throw new DOMException('WebSocket is not open', 'InvalidStateError');
      if (typeof data !== 'string') return;   // the host passes text only
      this._out.push(data);
      this._flush();
    }

    close() {
      if (this.readyState >= 2) return;
      this.readyState = 2;
      if (this._id) post({ type: 'socket', op: 'close', id: `${this._id}-c`, socket: this._id });
      this._closed('closed');
    }

    _flush() {
      if (this._flushTimer || !this._out.length) return;
      this._flushTimer = setTimeout(() => {
        this._flushTimer = 0;
        if (this.readyState !== 1) return;
        this._sends.push(Date.now());
        if (this._sends.length > SENDS_PER_WINDOW) this._sends.shift();
        post({ type: 'socket', op: 'send', id: `${this._id}-s`, socket: this._id, data: this._out.shift() });
        this._flush();
      }, this._sends.length < SENDS_PER_WINDOW ? 0 : Math.max(0, this._sends[0] + SEND_WINDOW_MS - Date.now()));
    }

    _host(m) {
      if (m.type === 'socket_result') {
        sockets.delete(m.id);
        if (!m.ok || this.readyState !== 0) { this._closed(m.error || 'refused'); return; }
        this._id = m.socket;
        sockets.set(m.socket, this);
        this.readyState = 1;
        this._fire(new Event('open'));
      } else if (m.event === 'message') {
        this._fire(new MessageEvent('message', { data: m.binary ? this._bytes(m.data) : m.data }));
      } else if (m.event === 'close') this._closed(m.reason || 'closed');
    }

    _bytes(base64) {
      const bin = atob(base64 || '');
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return this.binaryType === 'arraybuffer' ? out.buffer : new Blob([out]);
    }

    _closed(reason) {
      if (this.readyState === 3) return;
      const failed = this.readyState === 0;
      this.readyState = 3;
      if (this._id) sockets.delete(this._id);
      if (failed) this._fire(new Event('error'));
      this._fire(new CloseEvent('close', { code: failed ? 1006 : 1000, reason, wasClean: !failed }));
    }

    _fire(ev) {
      const handler = this[`on${ev.type}`];
      if (typeof handler === 'function') handler.call(this, ev);
      this.dispatchEvent(ev);
    }
  }
  Object.assign(XenonSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  window.WebSocket = XenonSocket;
})();

// docs/bye.js: the goodbye page (bye.html) the Windows app opens after "Remove Xenon".
// One reason, an optional note, sent to the hub only when Send is pressed
// (POST /feedback/leave, ask 'uninstall'). No identifier: the reason, the system from
// ?os= when it is one the hub knows, what the app last said about the FPS in games from
// ?fps= (server/performance/fps-outcome.js), and the note if one was typed. The words the
// script shows sit in the page as hidden elements, so every language copy carries
// its own (tools/i18n/bye*.json).
(() => {
  'use strict';
  const HUB = 'https://xenon-supporter-hub.xenonedge.workers.dev';
  const OSES = ['win', 'mac', 'linux'];
  const FPS_STATES = ['service', 'own', 'nopm', 'signin', 'rights', 'stopping', 'behind', 'quiet'];
  const NOTE_MAX = 500;
  const TIMEOUT_MS = 10000;

  const $ = (id) => document.getElementById(id);
  const form = $('bye-form');
  const send = $('bye-send');
  const text = $('bye-text');
  const count = $('bye-count');
  const status = $('bye-status');
  const done = $('bye-done');
  if (!form || !send || !text || !count || !status || !done) return;

  const word = (key) => {
    const el = $('bye-w-' + key);
    return el ? el.textContent.trim() : '';
  };
  const query = new URLSearchParams(location.search);
  const known = (key, list) => (list.includes(query.get(key)) ? query.get(key) : '');
  const os = known('os', OSES);
  const fps = known('fps', FPS_STATES);
  const reason = () => {
    const picked = form.querySelector('input[name="reason"]:checked');
    return picked ? picked.value : '';
  };
  let busy = false;

  function say(key, isError) {
    status.textContent = key ? word(key) : '';
    status.classList.toggle('err', !!isError);
  }

  function refresh() {
    send.disabled = busy || !reason();
    count.textContent = text.value.length + '/' + NOTE_MAX;
  }

  // The hub's answer → the word to show, or '' when it took the answer.
  function outcome(res) {
    if (res.ok) return '';
    return res.status === 429 ? 'busy' : 'failed';
  }

  async function post(body) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      return await fetch(HUB + '/feedback/leave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ctl.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async function submit(e) {
    e.preventDefault();
    const picked = reason();
    if (!picked || busy) return;
    const body = { ask: 'uninstall', reason: picked };
    if (os) body.os = os;
    if (fps) body.fps = fps;
    const note = text.value.trim().slice(0, NOTE_MAX);
    if (note) body.text = note;

    busy = true;
    refresh();
    say('sending', false);
    let problem = 'offline';
    try {
      problem = outcome(await post(body));
    } catch {
      problem = 'offline';
    }
    busy = false;
    if (problem) {
      // The choice and the note stay, so pressing Send again is enough.
      say(problem, true);
      refresh();
      return;
    }
    form.hidden = true;
    done.hidden = false;
    done.focus();
  }

  form.addEventListener('change', refresh);
  text.addEventListener('input', refresh);
  form.addEventListener('submit', submit);
  refresh();
})();

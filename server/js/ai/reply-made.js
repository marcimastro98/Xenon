'use strict';
// A creation that did not land is said under the reply by Xenon itself. The server sends a
// `made` action when a making tool ends (server/ai/ai-made.js); the model's own words could
// miss a refusal, as on 30 Nov 2026, when a widget refused at install read as made. Only the
// last end of each tool in a turn counts, so a retry that worked says nothing.
(() => {
  const KIND = { create_widget: 'widget', create_preset: 'preset', create_animated_background: 'background', create_dashboard_style: 'style', configure_deck: 'deck' };
  // The codes a person can act on; any other one is "something in it was not right".
  const WHY = { too_large: 'big', file_too_large: 'big', sdk_disabled: 'off', not_yours: 'theirs', install_failed: 'disk' };

  const ends = new Map(); // tool -> '' when it worked, its code when it did not
  const say = (key) => (typeof t === 'function' ? t(key) : key);

  /** Pure: the lines to show for a turn's ends, as [kind, why] pairs. */
  function failures(list) {
    const out = [];
    for (const [tool, code] of list) if (KIND[tool] && code) out.push([KIND[tool], WHY[code] || 'other']);
    return out;
  }

  // The reply is drawn in the same tick as its actions (send-message.js), so ends no bubble
  // took (a voice turn, a stopped one) are dropped right after.
  function queue(args) {
    if (!args || !KIND[args.tool] || document.body.classList.contains('ai-voice-mode')) return;
    if (!ends.size) setTimeout(() => ends.clear(), 0);
    ends.set(args.tool, args.ok === true ? '' : String(args.code || 'failed'));
  }

  function take(bubble) {
    if (!ends.size || !bubble) return;
    for (const [kind, why] of failures(ends)) {
      const line = document.createElement('p');
      line.className = 'ai-made-failed';
      line.setAttribute('role', 'status');
      line.textContent = say('ai_made_failed_' + kind) + ' ' + say('ai_made_why_' + why);
      bubble.appendChild(line);
    }
    ends.clear();
  }

  window.BitMade = Object.freeze({ queue, take, failures });
})();

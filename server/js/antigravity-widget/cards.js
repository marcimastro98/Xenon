'use strict';
// The Antigravity tile's approval cards: a tool call an agy session waits on, what it would do,
// and the keys (js/deck/approval-keys.js, the same as the Codex tile). A card ignores taps for its
// first moments on screen (arming); one that cannot be undone is allowed by holding the key. When
// no Antigravity tile is in view, the oldest card opens over the whole screen, so a request is
// answerable from any page. "Answer in agy" hands the question back at once: nothing runs.
(() => {
  const { el, t, toolLabel, RISK_LABEL } = window.AntigravityWidgetParts;
  const AK = window.ApprovalKeys;
  const ARM_MS = 450;
  const HOLD_MS = 900;

  function createCards({ decide, deciding, repaint }) {
    const arming = AK.createArming(ARM_MS, repaint);
    const sheet = AK.createSheet({ className: 'agy-overlay', freeze: 'antigravity-approval', scrollers: ['.agy-dec-cmd'] });

    function key(cls, label, a, onPress) {
      const b = el('button', 'agy-key ' + cls, label);
      b.type = 'button';
      b.dataset.keep = 'k-' + a.id + '-' + cls;
      b.disabled = deciding.has(a.id);
      b.addEventListener('click', () => { if (arming.isArmed(a.id)) onPress(); });
      return b;
    }

    function keys(a, irreversible) {
      const acts = el('div', 'agy-dec-acts');
      acts.append(
        key('is-deny', t('claude_deny', 'Deny'), a, () => decide(a.id, 'deny')),
        key('is-quiet', t('agy_handback', 'Answer in agy'), a, () => decide(a.id, 'handback')),
      );
      acts.appendChild(irreversible
        ? AK.holdButton({
          className: 'agy-key is-allow is-hold', label: t('claude_hold_allow', 'Hold to allow'),
          pressAgain: t('claude_press_again', 'Press again to allow'), holdMs: HOLD_MS, keep: 'k-' + a.id + '-hold',
          disabled: deciding.has(a.id), isArmed: () => arming.isArmed(a.id), onConfirm: () => decide(a.id, 'allow'),
        })
        : key('is-allow', t('claude_allow', 'Allow'), a, () => decide(a.id, 'allow')));
      return acts;
    }

    function who(a) { return [a.project, a.model].filter(Boolean).join(' · '); }

    function body(a) {
      const b = el('div', 'agy-dec-body');
      if (a.detail) b.appendChild(el('pre', 'agy-dec-cmd', a.detail));
      const risks = (Array.isArray(a.risk) ? a.risk : []).filter((r) => RISK_LABEL[r]);
      if (risks.length) {
        const line = el('div', 'agy-dec-risks');
        for (const r of risks) line.appendChild(el('span', 'agy-risk is-' + r, RISK_LABEL[r]()));
        b.appendChild(line);
      }
      return b;
    }

    function card(a, big) {
      const irreversible = Array.isArray(a.risk) && a.risk.includes('irreversible');
      const c = el('section', 'agy-dec' + (big ? ' is-big ask-sheet' : '') + (irreversible ? ' is-risky' : '') + (arming.isArmed(a.id) ? '' : ' is-arming'));
      c.setAttribute('aria-live', 'polite');
      if (big) c.appendChild(AK.sheetHead({ title: toolLabel(a.tool), who: 'Antigravity', line: who(a) ? ' · ' + who(a) : '' }));
      else {
        const head = el('div', 'agy-dec-head');
        head.append(el('span', 'agy-dec-what', toolLabel(a.tool)), el('span', 'agy-dec-who', who(a)));
        c.appendChild(head);
      }
      c.appendChild(body(a));
      const k = keys(a, irreversible);
      if (!big) c.appendChild(k);
      else {
        const left = Math.max(0, Math.round(((a.expiresAt || 0) - Date.now()) / 1000));
        c.appendChild(AK.sheetFoot({ timer: el('span', 'agy-dec-timer', left + 's'), after: t('agy_dec_expires', 'After this agy asks you itself'), keys: k }));
      }
      return c;
    }

    /** Cards inside a tile, oldest first. */
    function inTile(box, approvals) {
      arming.forget(approvals.map((a) => a.id));
      if (!approvals.length) return;
      const list = el('div', 'agy-decs');
      for (const a of approvals) list.appendChild(card(a, false));
      box.appendChild(list);
    }

    /** The oldest card over the whole screen while no tile shows it; closed otherwise. */
    function syncSheet(approvals, tileInView) {
      const a = tileInView ? null : approvals[0];
      if (!a) { sheet.close(); return; }
      sheet.paint(card(a, true), { label: toolLabel(a.tool), esc: () => { if (arming.isArmed(a.id)) decide(a.id, 'handback'); } });
    }

    return { inTile, syncSheet, close: () => sheet.close() };
  }

  window.AntigravityCards = { createCards };
})();

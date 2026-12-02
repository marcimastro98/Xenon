'use strict';
/**
 * Pure DOM builders and Usage/Chats/Controls sub-views for AntigravityWidget.
 * Every string is rendered via `textContent` (never `innerHTML`).
 */

(function () {
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }

  function tr(key, fallback) {
    if (typeof window.t === 'function') {
      const v = window.t(key);
      if (v && v !== key) return v;
    }
    return fallback;
  }

  const TOOL_GROUPS = [
    [['run_command'], 'claude_intent_bash', 'Run a command'],
    [['write_file', 'write_to_file'], 'claude_intent_write', 'Create a file'],
    [['edit_file', 'replace_file_content', 'multi_replace_file_content'], 'claude_intent_edit', 'Change a file'],
    [['read_file', 'view_file', 'view_file_outline', 'view_code_item'], 'claude_intent_read', 'Read a file'],
    [['grep_search', 'find_by_name', 'list_dir'], 'claude_intent_search', 'Search the project'],
    [['read_url_content'], 'claude_intent_web', 'Open a web page'],
    [['search_web'], 'claude_intent_websearch', 'Search the web'],
    [['invoke_subagent'], 'claude_intent_agent', 'Start a sub-agent'],
    [['manage_task'], 'claude_intent_kill', 'Stop a running command'],
    [['ask_question'], 'claude_intent_ask', 'Ask you a question'],
  ];
  const TOOL_INTENT = Object.fromEntries(TOOL_GROUPS.flatMap(([names, k, fb]) => names.map((n) => [n, [k, fb]])));

  /** Maps raw Antigravity tool IDs (e.g. `run_command`) to localized action labels. */
  function toolLabel(name) {
    const hit = TOOL_INTENT[String(name || '')];
    return hit ? tr(hit[0], hit[1]) : String(name || '');
  }

  function formatReset(iso) {
    const ms = iso ? Date.parse(iso) - Date.now() : 0;
    if (!Number.isFinite(ms) || ms <= 0) return '';
    const m = Math.round(ms / 60000);
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    return h < 24 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
  }

  const barClass = (pct) => (pct <= 15 ? 'agy-bar-fill is-crit' : pct <= 35 ? 'agy-bar-fill is-warn' : 'agy-bar-fill');

  function quotaRow(label, win) {
    const row = el('div', 'agy-qrow');
    const reset = win && win.resetAt ? formatReset(win.resetAt) : '';
    const pct = win ? Math.round(win.remainingPct) : null;
    const meta = el('div', 'agy-qmeta');
    meta.append(el('span', 'agy-qlabel', reset ? `${label} · ${reset}` : label), el('span', 'agy-qpoc', pct != null ? `${pct}%` : '—'));
    const bar = el('div', 'agy-bar');
    const fill = el('div', barClass(pct != null ? pct : 100));
    fill.style.width = `${pct != null ? pct : 0}%`;
    bar.appendChild(fill);
    row.append(meta, bar);
    return row;
  }

  function quotaCard(title, group) {
    const card = el('div', 'agy-qcard');
    card.append(el('div', 'agy-qhead', title), quotaRow('5h', group && group.fiveHour), quotaRow('7d', group && group.weekly));
    return card;
  }

  function renderQuotaPill(state, onClick) {
    const g = state && state.usage && state.usage.gemini;
    if (!g || (!g.fiveHour && !g.weekly)) return null;
    const pill = el('button', 'agy-qpill');
    pill.type = 'button';
    pill.addEventListener('click', onClick);
    if (g.fiveHour) pill.append(el('span', '', '5h '), el('b', '', `${Math.round(g.fiveHour.remainingPct)}%`));
    if (g.weekly) pill.append(el('span', '', '7d '), el('b', '', `${Math.round(g.weekly.remainingPct)}%`));
    return pill;
  }

  function fmtTokens(n) {
    const v = Number(n) || 0;
    return v >= 1e9 ? (v / 1e9).toFixed(1) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? Math.round(v / 1e3) + 'K' : String(v);
  }

  function statCell(label, b) {
    const c = el('div', 'agy-stat');
    const rawIn = (b && (b.input + b.cacheRead)) || 0;
    const hit = rawIn > 0 ? Math.round((b.cacheRead / rawIn) * 100) : 0;
    c.append(el('div', 'agy-stat-l', label), el('div', 'agy-stat-v', fmtTokens(b && b.total)), el('div', 'agy-stat-s', `${hit}% cache`));
    return c;
  }

  function renderUsageFace(body, state) {
    const quotas = el('div', 'agy-quotas');
    quotas.appendChild(quotaCard('Gemini', state.usage && state.usage.gemini));
    quotas.appendChild(quotaCard('Claude / GPT', state.usage && state.usage.claudeGpt));
    body.appendChild(quotas);

    const loc = state.localUsage;
    if (loc && loc.thirtyDays && loc.thirtyDays.total > 0) {
      const stats = el('div', 'agy-stats');
      stats.append(
        statCell(tr('codex_today', 'Today'), loc.today),
        statCell(tr('codex_7d', '7 days'), loc.sevenDays),
        statCell(tr('codex_30d', '30 days'), loc.thirtyDays),
      );
      body.appendChild(stats);
      if (Array.isArray(loc.models) && loc.models.length) {
        const mh = el('div', 'agy-list-head');
        mh.append(el('span', '', tr('claude_models', 'Models')), el('span', '', tr('codex_30d', '30 days')));
        body.appendChild(mh);
        const list = el('div', 'agy-list');
        const maxTok = loc.models[0].total || 1;
        for (const m of loc.models) {
          const row = el('div', 'agy-mrow');
          row.append(el('span', 'agy-mrow-n', m.name), el('span', 'agy-mrow-v', fmtTokens(m.total)));
          const bar = el('div', 'agy-bar');
          const fill = el('div', 'agy-bar-fill');
          fill.style.width = `${Math.max(4, Math.round((m.total / maxTok) * 100))}%`;
          bar.appendChild(fill);
          const wrap = el('div', 'agy-mitem');
          wrap.append(row, bar);
          list.appendChild(wrap);
        }
        body.appendChild(list);
      }
    }

    const convs = state.conversations || {};
    if (convs.totalCount || convs.totalSize) {
      const head = el('div', 'agy-list-head');
      head.appendChild(el('span', '', tr('agy_conversations', 'Conversations')));
      head.appendChild(el('span', '', [convs.totalCount ? String(convs.totalCount) : '', convs.totalSize].filter(Boolean).join(' · ')));
      body.appendChild(head);
    }
  }

  function renderChatsFace(body, state, onSelect) {
    const convItems = (state.conversations && state.conversations.items) || [];
    const seen = new Set(convItems.map((c) => c.id));
    const runItems = (Array.isArray(state.runs) ? state.runs : [])
      .filter((r) => !seen.has(r.conversationId || r.id))
      .map((r) => ({
        id: r.conversationId || r.id,
        title: r.title,
        modified: new Date(r.updatedAt || Date.now()).toISOString().slice(0, 16).replace('T', ' '),
        size: `${Array.isArray(r.messages) ? r.messages.length : 0} msg`,
        status: r.status === 'running' ? 'active' : 'idle',
      }));
    const items = runItems.concat(convItems);
    const head = el('div', 'agy-list-head');
    head.append(el('span', '', tr('agy_conversations', 'Conversations')), el('span', '', (state.conversations && state.conversations.totalSize) || ''));
    body.appendChild(head);

    const list = el('div', 'agy-list');
    if (!items.length) list.appendChild(el('div', 'agy-state', tr('agy_no_convs', 'No saved conversations yet.')));
    for (const c of items) {
      const active = c.status === 'active';
      const row = el('div', 'agy-item is-clickable');
      const main = el('div', 'agy-item-main');
      main.append(el('div', 'agy-item-title', c.title || tr('agy_untitled', '(untitled)')), el('div', 'agy-item-sub', `${c.modified} · ${c.size}`));
      row.append(
        el('span', active ? 'agy-dot is-active' : 'agy-dot'),
        main,
        el('span', active ? 'agy-item-status is-active' : 'agy-item-status', active ? tr('agy_working', 'Working') : tr('agy_idle', 'Idle')),
      );
      row.addEventListener('click', () => onSelect({ id: c.id, title: c.title }));
      list.appendChild(row);
    }
    body.appendChild(list);
  }

  /** Builds a `<select>` upgraded with Xenon's custom dropdown (`data-cs-search` for long lists). */
  function renderSelect(options, value, onChange) {
    const sel = el('select', 'agy-sel');
    if (options.length > 6) sel.setAttribute('data-cs-search', '');
    for (const o of options) {
      const opt = el('option', '', o);
      opt.value = o;
      if (o === value) opt.selected = true;
      sel.appendChild(opt);
    }
    sel.value = value;
    sel.addEventListener('change', () => onChange(sel.value));
    if (typeof window.initCustomSelect === 'function') requestAnimationFrame(() => { try { window.initCustomSelect(sel); } catch { /* ignore */ } });
    return sel;
  }

  const INLINE_MD_RE = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*|__[^_]+__|_[^_\n]+_)/;

  /** Appends inline markdown (`code`, **bold**, *italic*) as safe DOM nodes via `textContent`. */
  function inlineMdInto(node, text) {
    for (const p of String(text).split(INLINE_MD_RE)) {
      if (!p) continue;
      if (p.length > 2 && p.startsWith('`') && p.endsWith('`')) node.appendChild(el('code', 'agy-md-code', p.slice(1, -1)));
      else if (p.length > 4 && (p.startsWith('**') || p.startsWith('__'))) node.appendChild(el('strong', '', p.slice(2, -2)));
      else if (p.length > 2 && (p.startsWith('*') || p.startsWith('_'))) node.appendChild(el('em', '', p.slice(1, -1)));
      else node.appendChild(document.createTextNode(p));
    }
    return node;
  }

  /** Renders markdown (fenced code, headings, lists, inline formatting) into `box` without `innerHTML`. */
  function markdownInto(box, raw) {
    let list = null;
    let fence = null;
    const endList = () => { list = null; };
    for (const line of String(raw || '').split('\n')) {
      if (/^\s*```(.*)$/.test(line)) {
        if (fence) { fence = null; }
        else { endList(); fence = el('pre', 'agy-md-pre'); box.appendChild(fence); }
        continue;
      }
      if (fence) {
        fence.appendChild(document.createTextNode((fence.childNodes.length ? '\n' : '') + line));
        continue;
      }
      const heading = /^\s*(#{1,6})\s+(.*)$/.exec(line);
      if (heading) { endList(); box.appendChild(inlineMdInto(el('div', 'agy-md-h'), heading[2])); continue; }
      const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
      const numbered = /^\s*(\d+)\.\s+(.*)$/.exec(line);
      if (bullet || numbered) {
        if (!list) { list = el('div', 'agy-md-list'); box.appendChild(list); }
        const item = el('div', 'agy-md-li');
        item.appendChild(el('span', 'agy-md-bullet', numbered ? `${numbered[1]}.` : '•'));
        item.appendChild(inlineMdInto(el('div', 'agy-md-litext'), bullet ? bullet[1] : numbered[2]));
        list.appendChild(item);
        continue;
      }
      endList();
      if (line.trim()) box.appendChild(inlineMdInto(el('div', 'agy-md-p'), line));
    }
    return box;
  }

  function renderMessages(msgs, list, running, errorText) {
    for (const m of list) {
      const isUser = m.role === 'user';
      const bubble = el('div', isUser ? 'agy-msg is-user' : 'agy-msg is-agent');
      if (!isUser && Array.isArray(m.tools) && m.tools.length) bubble.appendChild(el('div', 'agy-item-badge', m.tools.map(toolLabel).join(' · ')));
      const txt = m.text || (!isUser && running ? tr('agy_working', 'Working') + '…' : '');
      if (txt) { if (isUser) bubble.appendChild(el('div', '', txt)); else markdownInto(bubble, txt); }
      msgs.appendChild(bubble);
    }
    if (errorText) msgs.appendChild(el('div', 'agy-run-err', errorText));
  }

  function makeChip(on, working, label, onClick) {
    const chip = el('button', on ? 'agy-chip is-on' : 'agy-chip');
    chip.type = 'button';
    chip.append(el('span', working ? 'agy-dot is-active' : 'agy-dot'), el('span', 'agy-chip-t', label));
    chip.addEventListener('click', onClick);
    return chip;
  }

  /** Renders the horizontal chip strip for switching between active threads and external live hook sessions. */
  function renderStrip(body, runs, sessions, active, targetConv, onSelectThread, onSelectSession) {
    const runIds = new Set(runs.map((r) => r.conversationId || r.id).filter(Boolean));
    const extSessions = sessions.filter((s) => !runIds.has(s.id));
    if ((runs.length === 0 && !extSessions.length) || (runs.length === 1 && active && !extSessions.length)) return;
    const strip = el('div', 'agy-strip');
    for (const r of runs) strip.appendChild(makeChip(active && active.id === r.id, r.status === 'running', r.title, () => onSelectThread(r.id)));
    for (const s of extSessions) {
      const lbl = (s.tool ? toolLabel(s.tool) : '') || s.prompt || s.project;
      strip.appendChild(makeChip(!active && targetConv && targetConv.id === s.id, s.state === 'working', lbl, () => onSelectSession({ id: s.id, title: s.prompt || s.project || s.id.slice(0, 8) })));
    }
    body.appendChild(strip);
  }

  /** Renders pending `PreToolUse` permission approval cards (Allow / Deny) at the top of Live. */
  function renderApprovals(body, approvals, onDecide) {
    if (!Array.isArray(approvals) || !approvals.length) return;
    const mkBtn = (cls, text, onClick) => {
      const b = el('button', cls, text);
      b.type = 'button';
      b.addEventListener('click', onClick);
      return b;
    };
    for (const a of approvals) {
      const card = el('div', 'agy-perm');
      const head = el('div', 'agy-perm-head');
      head.append(el('span', 'agy-perm-tag', tr('claude_permission', 'Permission')), el('span', 'agy-perm-meta', [a.project, a.model].filter(Boolean).join(' · ')));
      card.append(head, el('div', 'agy-perm-tool', toolLabel(a.tool)));
      if (a.summary) card.appendChild(el('pre', 'agy-perm-cmd', a.summary));
      const btns = el('div', 'agy-perm-btns');
      btns.append(mkBtn('agy-perm-deny', tr('claude_deny', 'Deny'), () => onDecide(a.id, false)), mkBtn('agy-perm-allow', tr('claude_allow', 'Allow'), () => onDecide(a.id, true)));
      card.appendChild(btns);
      body.appendChild(card);
    }
  }

  window.AntigravityWidgetParts = { el, tr, renderQuotaPill, renderUsageFace, renderChatsFace, renderSelect, renderMessages, renderStrip, renderApprovals };
})();

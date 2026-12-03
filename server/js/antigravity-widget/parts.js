'use strict';
// The Antigravity tile's words and the faces that only show: what a tool call means in a
// person's words, the usage agy's transcripts record, the conversations agy lists, and a
// conversation's turns. agy's own text renders through textContent (makeEl); the model's replies
// through _aiRenderMarkdown (js/ai/markdown.js), which escapes first and only emits safe links.
(() => {
  const el = makeEl;
  const t = (k, fb) => (typeof window.t === 'function' ? window.t(k) : (fb != null ? fb : k));

  // agy's tool names (https://antigravity.google/docs/hooks/ lists them for PreToolUse matchers).
  const TOOL_GROUPS = [
    [['run_command'], 'claude_intent_bash', 'Run a command'],
    [['write_to_file', 'write_file'], 'claude_intent_write', 'Create a file'],
    [['replace_file_content', 'multi_replace_file_content', 'edit_file'], 'claude_intent_edit', 'Change a file'],
    [['read_file', 'view_file', 'view_file_outline', 'view_code_item'], 'claude_intent_read', 'Read a file'],
    [['grep_search', 'find_by_name', 'list_dir'], 'claude_intent_search', 'Search the project'],
    [['read_url_content'], 'claude_intent_web', 'Open a web page'],
    [['search_web'], 'claude_intent_websearch', 'Search the web'],
    [['invoke_subagent'], 'claude_intent_agent', 'Start a sub-agent'],
    [['manage_task'], 'claude_intent_kill', 'Stop a running command'],
    [['ask_question'], 'claude_intent_ask', 'Ask you a question'],
  ];
  const TOOL_INTENT = new Map(TOOL_GROUPS.flatMap(([names, k, fb]) => names.map((n) => [n, [k, fb]])));
  function toolLabel(name) {
    const hit = TOOL_INTENT.get(String(name || ''));
    return hit ? t(hit[0], hit[1]) : String(name || '');
  }
  const RISK_LABEL = {
    irreversible: () => t('claude_risk_irreversible', 'Cannot be undone'),
    publish: () => t('claude_risk_publish', 'Publishes your work'),
    network: () => t('claude_risk_network', 'Reaches the network'),
  };

  const ERR = {
    not_installed: () => t('agy_not_installed', 'Antigravity (agy) is not installed on this computer.'),
    busy: () => t('agy_err_busy', 'Antigravity is already answering. Wait for it, or stop it.'),
    timeout: () => t('agy_err_timeout', 'No answer in 15 minutes, so it was stopped.'),
    spawn_failed: () => t('agy_err_start', 'Antigravity could not start. Open it in a terminal to see why.'),
  };
  const errText = (code) => (ERR[code] ? ERR[code]() : t('agy_err_failed', 'Antigravity stopped with an error. Run agy in a terminal to see it.'));

  function hTok(n) {
    const v = Math.max(0, Math.round(Number(n) || 0));
    if (v >= 1e9) return (v / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';
    if (v >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (v >= 1e3) return (v / 1e3).toFixed(v >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'k';
    return String(v);
  }

  function stat(label, b) {
    const c = el('div', 'agy-stat');
    c.append(el('div', 'agy-stat-l', label), el('div', 'agy-stat-v', hTok(b?.total)));
    return c;
  }

  // One bar a day, today last and lit: the same chart as the Codex tile's.
  function daysChart(days) {
    const chart = el('div', 'agy-days');
    const max = Math.max(1, ...days.map((d) => Number(d.tokens) || 0));
    days.forEach((d, i) => {
      const n = Number(d.tokens) || 0;
      const col = el('span', 'agy-day' + (n ? '' : ' is-zero') + (i === days.length - 1 ? ' is-today' : ''));
      col.style.height = Math.max(2, Math.round((n / max) * 100)) + '%';
      col.title = d.date + ' · ' + hTok(n);
      chart.appendChild(col);
    });
    return chart;
  }

  // Tokens only: agy publishes no command for its plan's limits, so the tile shows none.
  function usageFace(body, usage) {
    if (!usage?.thirtyDays?.total) {
      body.appendChild(el('div', 'agy-state', t('agy_no_usage', 'No Antigravity use in the last 30 days.')));
      return;
    }
    const stats = el('div', 'agy-stats');
    stats.append(stat(t('codex_today', 'Today'), usage.today), stat(t('codex_7d', '7 days'), usage.sevenDays), stat(t('codex_30d', '30 days'), usage.thirtyDays));
    body.appendChild(stats);
    if (Array.isArray(usage.days) && usage.days.length) body.appendChild(daysChart(usage.days));
    const models = Array.isArray(usage.models) ? usage.models : [];
    if (!models.length) return;
    const head = el('div', 'agy-list-head');
    head.append(el('span', '', t('claude_models', 'Models')), el('span', '', t('codex_30d', '30 days')));
    const list = el('div', 'agy-list');
    const top = models[0].total || 1;
    for (const m of models) {
      const row = el('div', 'agy-mitem');
      const line = el('div', 'agy-mrow');
      line.append(el('span', 'agy-mrow-n', m.name), el('span', 'agy-mrow-v', hTok(m.total)));
      const bar = el('div', 'agy-bar');
      const fill = el('span', 'agy-bar-fill');
      fill.style.width = Math.max(4, Math.round((m.total / top) * 100)) + '%';
      bar.appendChild(fill);
      row.append(line, bar);
      list.appendChild(row);
    }
    body.append(head, list);
  }

  function chatsFace(body, conversations, onOpen) {
    const items = (conversations && Array.isArray(conversations.items)) ? conversations.items : [];
    const head = el('div', 'agy-list-head');
    head.append(el('span', '', t('agy_conversations', 'Conversations')), el('span', '', conversations?.total ? String(conversations.total) : ''));
    body.appendChild(head);
    const list = el('div', 'agy-list');
    if (!items.length) list.appendChild(el('div', 'agy-state', t('agy_no_convs', 'No saved conversations yet.')));
    for (const c of items) {
      const row = el('button', 'agy-item');
      row.type = 'button';
      const main = el('span', 'agy-item-main');
      main.append(el('span', 'agy-item-title', c.title || t('agy_untitled', 'Untitled')), el('span', 'agy-item-sub', c.modified));
      row.append(main, el('span', 'agy-item-status' + (c.active ? ' is-active' : ''), c.active ? t('agy_working', 'Working') : t('agy_idle', 'Idle')));
      row.addEventListener('click', () => onOpen({ id: c.id, title: c.title }));
      list.appendChild(row);
    }
    body.appendChild(list);
  }

  function messages(box, list, running) {
    for (const m of list) {
      const user = m.role === 'user';
      const b = el('div', 'agy-msg ' + (user ? 'is-user' : 'is-agent'));
      if (!user && Array.isArray(m.tools) && m.tools.length) b.appendChild(el('div', 'agy-msg-tools', m.tools.map(toolLabel).join(' · ')));
      const text = el('div', 'agy-msg-text');
      if (!user && m.text && typeof _aiRenderMarkdown === 'function') text.innerHTML = _aiRenderMarkdown(m.text);   // escapes, scheme-checked links
      else text.textContent = m.text || (!user && running ? t('agy_working', 'Working') + '…' : '');
      if (text.textContent) b.appendChild(text);
      box.appendChild(b);
    }
  }

  window.AntigravityWidgetParts = { el, t, toolLabel, RISK_LABEL, errText, usageFace, chatsFace, messages };
})();

'use strict';

// How each way of making a widget works, played beside the stage (js/first-run/first-make.js): a sentence
// said to Bit in its chat, the layers of Xenon Maker put in place one by one, Claude Code that builds one
// through Xenon's MCP. A few seconds, once; then the few things the person can change are theirs. It is a
// demonstration and says so: no AI is asked. A tap on it goes straight to the end.
(() => {
  const TYPING_STEPS = 14;
  const TYPING_MS = 45;
  // The tools of packages/mcp/src/tools.js, in the order an assistant calls them. On the third the widget is there.
  const CALLS = Object.freeze(['sdk_reference', 'new_widget', 'install_widget', 'widget_screenshot']);
  const INSTALLS = 2;
  const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

  // Steps one after the other, [wait, do]: played, or all done at once.
  function timeline(steps) {
    let next = 0;
    let timer = 0;
    const step = () => {
      if (next >= steps.length) return;
      timer = setTimeout(() => { steps[next++][1](); step(); }, steps[next][0]);
    };
    const finish = () => { clearTimeout(timer); while (next < steps.length) steps[next++][1](); };
    return { play: () => { if (still()) finish(); else step(); }, finish, stop: () => { clearTimeout(timer); next = steps.length; } };
  }

  const add = (box, ...kids) => { box.append(...kids); return box; };
  const typing = (node, words) => Array.from({ length: TYPING_STEPS }, (_, i) => [TYPING_MS, () => { node.textContent = words.slice(0, Math.ceil(words.length * (i + 1) / TYPING_STEPS)); }]);
  const appear = (node) => { node.hidden = false; };
  const hidden = (node) => { node.hidden = true; return node; };

  // Bit asks, the person writes, Bit builds it; then the line to write on is the sign's own words.
  function bit({ stage, form, values, face }) {
    const hello = makeEl('div', 'fm-answer');
    add(hello, ...(face ? [face] : []), makeEl('p', 'fm-say', t('fm_bit_hello')));
    const ask = t('fm_bit_ask').replace('{words}', values.words);
    const line = makeEl('p', 'fm-typed');
    const mine = hidden(makeEl('p', 'fm-say is-mine', ask));
    const answer = hidden(makeEl('p', 'fm-say', t('fm_bit_onit')));
    const node = add(makeEl('div', 'fm-tool'), add(makeEl('div', 'fm-chat'), hello, mine, answer), line, hidden(form));
    return { node, steps: [
      [300, () => {}], ...typing(line, ask),
      [250, () => { line.hidden = true; appear(mine); }],
      [350, () => { appear(answer); stage.build(); }],
      [1900, () => { answer.textContent = t('fm_bit_ready'); appear(form); }],
    ] };
  }

  // The parts of the countdown, named by the browser in the person's language.
  function layerNames() {
    const lang = document.documentElement.lang || 'en';
    const names = new Intl.DisplayNames([lang], { type: 'dateTimeField' });
    return [t('fm_title_layer'), ...['day', 'hour', 'minute', 'second'].map((field) => names.of(field))];
  }

  // The layers go in the list and on the canvas together; then the properties of what was made.
  function maker({ stage, form }) {
    const list = makeEl('ol', 'fm-layers');
    const rows = layerNames().map((name) => hidden(makeEl('li', '', name)));
    list.append(...rows);
    const node = add(makeEl('div', 'fm-tool'), add(makeEl('div', 'fm-side-list'), makeEl('b', '', t('fm_layers')), list), form);
    form.inert = true;
    const pick = (n) => { for (const [i, row] of rows.entries()) row.classList.toggle('is-on', i === n); };
    return { node, pieces: rows.length, steps: [
      ...rows.map((row, n) => [n ? 380 : 350, () => { appear(row); pick(n); stage.land(n); }]),
      [600, () => { pick(-1); form.inert = false; stage.build(); }],
    ] };
  }

  // What is asked, the tools it calls, and the piece of the file that holds the color.
  function code({ stage, form, values }) {
    const line = makeEl('p', 'fm-typed');
    const calls = CALLS.map((name) => hidden(makeEl('li', '', name)));
    const list = makeEl('ul', 'fm-calls');
    list.append(...calls);
    const hex = makeEl('mark');
    const color = (value) => { hex.textContent = value; hex.style.setProperty('--c', value); };
    color(values.color);
    const file = hidden(makeEl('pre', 'fm-file'));
    file.append('"streams": ["system"],\n"options": [{\n  "id": "color",\n  "default": "', hex, '"\n}]');
    const node = add(makeEl('div', 'fm-tool'), line, list, file, hidden(form));
    return {
      node,
      heard: (id, value) => { if (id === 'color') color(value); },
      steps: [
        [200, () => {}], ...typing(line, t('fm_code_ask')),
        [0, () => line.classList.add('is-sent')],
        ...calls.map((call, n) => [n ? 320 : 250, () => { appear(call); if (n === INSTALLS) stage.build(); }]),
        [1000, () => { appear(file); appear(form); }],
      ],
    };
  }

  const PLAYS = { bit, maker, code };

  /**
   * One way, ready to play.
   * @param {'bit' | 'maker' | 'code'} id
   * @param {{ stage: () => any, form: any, values: any, face?: any }} kit `stage` is asked for once it is known how many
   *   pieces it needs, `face` is Bit's place in its chat
   */
  function create(id, { stage, ...kit }) {
    const late = { build: () => made.stage.build(), land: (n) => made.stage.land(n) };
    const finish = () => { line.finish(); made.stage.now(); };
    const made = PLAYS[id]({ ...kit, stage: late });
    made.stage = stage({ pieces: made.pieces });
    made.node.dataset.way = id;
    const line = timeline(made.steps);
    // A tap where nothing is to be pressed: they have seen enough.
    made.node.addEventListener('click', (e) => { if (!e.target.closest('input, label, a, button')) finish(); });
    return { node: made.node, stage: made.stage, heard: made.heard || (() => {}), play: line.play, finish, stop: () => { line.stop(); made.stage.stop(); } };
  }

  window.FirstMakeWays = Object.freeze({ create });
})();

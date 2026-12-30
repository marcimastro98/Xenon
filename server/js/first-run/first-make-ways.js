'use strict';

// How each way of making a widget works (js/first-run/first-make.js): a sentence said to Bit in its chat, the
// real Xenon Maker recorded at work, Claude Code that builds one through Xenon's MCP. A few seconds; with Bit
// and with code the few things the person can change are then theirs, and a tap goes straight to the end. Those
// two are demonstrations and say so: no AI is asked.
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

  // Xenon Maker: no stand-in, the real one at work, over and over. With reduced motion it waits to be played.
  function film({ src, poster }) {
    const video = makeEl('video', 'fm-film');
    Object.assign(video, { src, poster, muted: true, loop: true, playsInline: true, controls: true, controlsList: 'nodownload nofullscreen noremoteplayback', disablePictureInPicture: true});
    video.setAttribute('aria-label', t('fm_maker_film'));
    return { node: video, stage: null, heard: () => {}, finish: () => {}, play: () => { if (!still()) video.play()?.catch(() => {}); }, stop: () => video.pause() };
  }

  const PLAYS = { bit, code };

  /**
   * One way, ready to play.
   * @param {'bit' | 'code'} id
   * @param {{ stage: () => any, form: any, values: any, face?: any }} kit `stage` is asked for once it is known how many
   *   pieces it needs, `face` is Bit's place in its chat
   */
  function create(id, { stage, ...kit }) {
    const late = { build: () => made.stage.build() };
    const finish = () => { line.finish(); made.stage.now(); };
    const made = PLAYS[id]({ ...kit, stage: late });
    made.stage = stage();
    made.node.dataset.way = id;
    const line = timeline(made.steps);
    // A tap where nothing is to be pressed: they have seen enough.
    made.node.addEventListener('click', (e) => { if (!e.target.closest('input, label, a, button')) finish(); });
    return { node: made.node, stage: made.stage, heard: made.heard || (() => {}), play: line.play, finish, stop: () => { line.stop(); made.stage.stop(); } };
  }

  window.FirstMakeWays = Object.freeze({ create, film });
})();

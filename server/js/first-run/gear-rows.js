'use strict';

// The rows beside the picture (js/first-run/gear-picture.js): one for each thing this PC can do, off
// until it is tapped. A part Xenon can reach now does it for real at the tap (js/first-run/gear.js
// flip) and the row says so; the others say what comes next. A second tap undoes the first. Used by
// the first run's step and by Bit's card, with the words and elements of each (`tr`, `el`).
(() => {
  const fill = (text, vars) => Object.entries(vars).reduce((out, [k, v]) => out.replace(`{${k}}`, () => String(v)), text);

  // The page's own name, as the menu says it.
  const PAGES = Object.freeze({ pump: ['xmenu_sec_screens', 'Screens'], lights: ['settings_cat_lighting', 'Lighting'], fans: ['xmenu_sec_airflow', 'Fans'] });
  const pageName = (id, tr) => tr(...PAGES[id]);

  // [title, what it says while off, while on]. Each names the hardware found, so it is about this PC.
  function wordsOf(gear, id, tr) {
    if (id === 'pump') {
      const model = gear.pump.model;
      const next = gear.pump.way === 'cam'
        ? tr('gear_pump_cam_on', 'Next: you paste one address into NZXT CAM. The page with it opens when you finish here.')
        : tr('gear_pump_icue_on', 'Next: iCUE asks to add Xenon, you say yes. It opens when you finish here.');
      return [tr('gear_pump_title', 'The screen on your pump'),
        fill(tr('gear_pump_text', '{model}: temperatures while you play, the song you are listening to, a GIF of yours. It changes by itself.'), { model }),
        window.XenonGear.isLive(gear, 'pump') ? tr('gear_pump_on', 'Look at your pump: that is Xenon.') : next];
    }
    if (id === 'lights') {
      const names = gear.lights.names.join(', ');
      if (!gear.lights.ready) {
        const what = tr('gear_lights_board', 'Motherboard, RAM, LED strips, fans, keyboard, mouse: colours in time with music, games and temperatures.');
        return [tr('gear_lights_title', 'Your lights'), gear.lights.icue === 'closed' ? `${what} ${tr('gear_lights_icue', 'Open iCUE and I see your CORSAIR lights too.')}` : what,
          tr('gear_lights_board_on', 'Next: you tell Xenon what is plugged in. The page opens when you finish here.')];
      }
      return [tr('gear_lights_title', 'Your lights'),
        names ? fill(tr('gear_lights_text', '{names}. Tap and they light up now.'), { names }) : tr('gear_lights_text_plain', 'Tap and they light up now.'),
        tr('gear_lights_on', 'Look at your PC.')];
    }
    return [tr('gear_fans_title', 'Your fans'),
      tr('gear_fans_text', 'Quiet when you work, ready when you play: Xenon can run them by itself.'),
      tr('gear_fans_on', 'Nothing changes yet: the page opens when you finish here, and you start it when you like.')];
  }

  /**
   * Under a live part's switch: what it shows, to be picked right there, and that there is much more
   * later. A pump's screen is drawn large beside it, the one in the case being small.
   */
  function choosing(gear, id, { tr, el }) {
    const Gear = window.XenonGear;
    const box = el('div', 'fg-choose');
    box.dataset.for = id;
    const screen = id === 'pump' ? window.XenonGearPicture.glassOf(gear.pump, window.XenonGearCase.pixelsOf(gear.pump)) : null;
    const words = el('div', 'fg-picks');
    const label = el('span', 'fg-label', id === 'pump' ? tr('gear_face_label', 'What the pump shows') : tr('gear_look_label', 'How they light up'));
    label.id = `fg-label-${id}`;
    const chips = el('div', 'fg-chips');
    chips.setAttribute('role', 'radiogroup');
    chips.setAttribute('aria-labelledby', label.id);
    const inputs = Gear.CHOICES[id].map((choice, n) => {
      const chip = el('label', 'fg-chip');
      const input = el('input', '');
      input.type = 'radio';
      input.name = `fg-${id}`;
      input.addEventListener('change', () => Gear.choose(id, n, id === 'lights' && !Gear.isLive(gear, id)));
      chip.append(input, el('span', '', tr(choice.key, choice.words)));
      chips.append(chip);
      return input;
    });
    const more = el('p', 'fg-more', id === 'pump'
      ? tr('gear_pump_more', 'This is only the start: later you add your own photos and GIFs, change the style or make a face of your own.')
      : fill(tr('gear_lights_more', 'Many more effects, and your own colours, are in Settings, {page}.'), { page: pageName('lights', tr) }));
    words.append(label, chips, more);
    box.append(...(screen ? [screen.glass] : []), words);
    const paint = () => {
      inputs.forEach((input, n) => { input.checked = Gear.chosen(id) === n; });
      screen?.dress();
    };
    paint();
    return { box, paint };
  }

  /**
   * @param {{ pump: any, lights: any, fans: any }} gear only what is to be shown
   * @param {{ tr: (key: string, words: string) => string, el: Function, picks?: string[], onPick?: (ids: string[]) => void }} ctx
   *   picks: parts picked before (back through Back); those tried for real are as gear.js left them
   */
  function create(gear, { tr, el, picks = [], onPick = () => {} }) {
    const Gear = window.XenonGear;
    const live = (id) => Gear.isLive(gear, id);
    const on = new Set(picks.filter((id) => !live(id)));   // the parts that need their page
    const isOn = (id) => (live(id) ? Gear.tryOf(id).wanted : on.has(id));
    const shown = Gear.toShow(gear);
    const picked = () => shown.filter(isOn);
    const node = el('div', 'fg-rows');
    const paints = new Map();

    // One page opens at the end, the first picked that needs one: the others say where theirs is.
    const waits = (id) => {
      const pages = Gear.pagesOf(gear, [...on]);
      return pages.includes(id) && pages[0] !== id;
    };

    function row(id) {
      const [title, off, done] = wordsOf(gear, id, tr);
      const b = el('button', 'fg-row');
      b.type = 'button';
      b.dataset.gear = id;
      b.setAttribute('role', 'switch');
      const name = el('span', 'fg-name');
      name.append(el('b', '', title));
      if (id === 'fans') name.append(el('span', 'fg-beta', 'Beta'));
      const line = el('span', 'fg-line');
      line.setAttribute('aria-live', 'polite');
      const page = { page: pageName(id, tr) };
      const failed = fill(id === 'pump' ? tr('gear_pump_failed', 'The pump did not answer. You can try again in Xenon, {page}.')
        : tr('gear_lights_failed', 'The lights did not answer. You can try again in Settings, {page}.'), page);
      const later = fill(tr('gear_page_later', 'Nothing changes yet. You find it in Xenon, {page}, when you like.'), page);
      // Room for the longest of what it can say.
      const lines = el('span', 'fg-lines');
      lines.append(line, ...[off, done, live(id) ? failed : later].map((text) => {
        const room = el('span', 'fg-line fg-room', text);
        room.setAttribute('aria-hidden', 'true');
        return room;
      }));
      const words = el('span', 'fg-words');
      words.append(name, lines);
      b.append(words, el('span', 'fg-knob'));
      const says = (is) => {
        const now = live(id) ? Gear.tryOf(id) : {};
        if (now.failed) return failed;
        if (!is) return off;
        if (now.running) return tr('gear_wait', 'One moment...');
        return waits(id) ? later : done;
      };
      const paint = () => {
        const is = isOn(id);
        b.classList.toggle('is-on', is);
        b.classList.toggle('is-busy', live(id) && Gear.tryOf(id).running);
        b.setAttribute('aria-checked', is ? 'true' : 'false');
        const text = says(is);
        if (line.textContent !== text) line.textContent = text;   // read out only when it changes
      };
      b.addEventListener('click', () => {
        if (live(id)) { Gear.flip(id); return; }
        if (on.has(id)) on.delete(id); else on.add(id);
        changed();
      });
      paints.set(id, paint);
      paint();
      return b;
    }

    // A part's row, and what can be picked for it where there is something to pick.
    function part(id) {
      const b = row(id);
      if (id === 'fans') return [b];
      const choose = choosing(gear, id, { tr, el });
      const redraw = paints.get(id);
      paints.set(id, () => { redraw(); choose.paint(); });
      return [b, choose.box];
    }

    // Every row again: what a page is for is said anew when another is picked.
    function changed() {
      onPick(picked());
      for (const paint of paints.values()) paint();
    }

    node.append(...shown.flatMap(part));
    Gear.listen(changed);
    return { node, picks: picked };
  }

  window.XenonGearRows = { create, wordsOf };
})();

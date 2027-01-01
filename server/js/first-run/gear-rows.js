'use strict';

// The rows beside the picture (js/first-run/gear-picture.js): one for each thing this PC can do, off
// until it is tapped: its name, one short line, a switch. A part Xenon can reach now does it for real at
// the tap (js/first-run/gear.js flip); the others say what comes next. A second tap undoes the first.
// What a part shows is picked under its switch, and only once it is on: until then there is nothing to
// decide. The picture is the preview. Used by the first run's step and by Bit's card, with the words and
// elements of each (`tr`, `el`).
(() => {
  const fill = (text, vars) => Object.entries(vars).reduce((out, [k, v]) => out.replace(`{${k}}`, () => String(v)), text);

  // The page's own name, as the menu says it.
  const PAGES = Object.freeze({ pump: ['xmenu_sec_screens', 'Screens'], lights: ['settings_cat_lighting', 'Lighting'], fans: ['xmenu_sec_airflow', 'Fans'] });
  const pageName = (id, tr) => tr(...PAGES[id]);

  // [title, what it says while off, while on].
  function wordsOf(gear, id, tr) {
    const live = window.XenonGear.isLive(gear, id);
    if (id === 'pump') {
      const next = gear.pump.way === 'cam'
        ? tr('gear_pump_cam_on', 'When you finish here, you paste one address into NZXT CAM.')
        : tr('gear_pump_icue_on', 'When you finish here, iCUE asks to add Xenon.');
      return [tr('gear_pump_title', 'The screen on your pump'), tr('gear_pump_text', 'The time, temperatures, music or a GIF of yours.'),
        live ? tr('gear_pump_on', 'Later you add your photos, your GIFs or a style of your own.') : next];
    }
    if (id === 'lights') {
      return [tr('gear_lights_title', 'Your lights'),
        gear.lights.icue === 'closed' ? tr('gear_lights_icue', 'Colors in time with music. Open iCUE and I see CORSAIR lights too.') : tr('gear_lights_text', 'Colors in time with music, games and temperatures.'),
        live ? fill(tr('gear_lights_on', 'More effects and colors in Settings, {page}.'), { page: pageName('lights', tr) })
          : tr('gear_lights_board_on', 'When you finish here, you tell Xenon what is plugged in.')];
    }
    return [tr('gear_fans_title', 'Your fans'), tr('gear_fans_text', 'Quiet when you work, ready when you play.'),
      tr('gear_fans_on', 'When you finish here, you set them up.')];
  }

  /** What a part shows, one of a few side by side: folded away until the part is on. */
  function choosing(gear, id, { tr, el }) {
    const Gear = window.XenonGear;
    const box = el('div', 'fg-choose');
    box.dataset.for = id;
    const options = el('div', 'fg-options');
    options.setAttribute('role', 'radiogroup');
    options.setAttribute('aria-label', id === 'pump' ? tr('gear_face_label', 'What the pump shows') : tr('gear_look_label', 'How they light up'));
    const inputs = Gear.CHOICES[id].map((choice, n) => {
      const option = el('label', 'fg-option');
      const input = el('input', '');
      input.type = 'radio';
      input.name = `fg-${id}`;
      input.addEventListener('change', () => Gear.choose(id, n, id === 'lights' && !Gear.isLive(gear, id)));
      option.append(input, el('span', '', tr(choice.key, choice.words)));
      options.append(option);
      return input;
    });
    box.append(options);
    const paint = () => inputs.forEach((input, n) => { input.checked = Gear.chosen(id) === n; });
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
      const failed = fill(id === 'pump' ? tr('gear_pump_failed', 'It did not answer. Try again in Xenon: {page}.')
        : tr('gear_lights_failed', 'They did not answer. Try again in Settings: {page}.'), page);
      const later = fill(tr('gear_page_later', 'Whenever you like, in Xenon: {page}.'), page);
      // Room for the longest of what it can say, so the tap moves nothing.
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
        if (now.running) return tr('gear_wait', 'One moment…');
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

    // A part: its row, and what can be picked for it where there is something to pick.
    function part(id) {
      const box = el('div', 'fg-part');
      const b = row(id);
      box.append(b);
      if (id === 'fans') return box;
      const choose = choosing(gear, id, { tr, el });
      box.append(choose.box);
      // Opened under the edge of what scrolls (a phone, Bit's card): brought in, or nobody would see it.
      const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
      choose.box.addEventListener('transitionend', (e) => {
        if (e.target === choose.box && isOn(id)) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
      const redraw = paints.get(id);
      const paint = () => {
        redraw();
        const opens = isOn(id) && !box.classList.contains('is-open');
        box.classList.toggle('is-open', isOn(id));
        if (opens && box.isConnected && still()) box.scrollIntoView({ block: 'nearest' });   // no transition, so no end of one
        choose.paint();
      };
      paints.set(id, paint);
      paint();
      return box;
    }

    // Every row again: what a page is for is said anew when another is picked.
    function changed() {
      onPick(picked());
      for (const paint of paints.values()) paint();
    }

    node.append(...shown.map(part));
    Gear.listen(changed);
    return { node, picks: picked };
  }

  window.XenonGearRows = { create, wordsOf };
})();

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
        return [tr('gear_lights_title', 'Your lights'), tr('gear_lights_board', 'The lights on your motherboard and what is plugged into it, with music, games and temperatures.'),
          tr('gear_lights_board_on', 'Next: you tell Xenon what is plugged in. The page opens when you finish here.')];
      }
      return [tr('gear_lights_title', 'Your lights'),
        names ? fill(tr('gear_lights_text', '{names}. Tap and they light up now.'), { names }) : tr('gear_lights_text_plain', 'Tap and they light up now.'),
        fill(tr('gear_lights_on', 'Look at your PC. More effects in Settings, {page}.'), { page: pageName('lights', tr) })];
    }
    return [tr('gear_fans_title', 'Your fans'),
      tr('gear_fans_text', 'Quiet when you work, ready when you play: Xenon can run them by itself.'),
      tr('gear_fans_on', 'Nothing changes yet: the page opens when you finish here, and you start it when you like.')];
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

    // Every row again: what a page is for is said anew when another is picked.
    function changed() {
      onPick(picked());
      for (const paint of paints.values()) paint();
    }

    node.append(...shown.map(row));
    Gear.listen(changed);
    return { node, picks: picked };
  }

  window.XenonGearRows = { create, wordsOf };
})();

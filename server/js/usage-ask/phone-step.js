'use strict';

// "On my phone or tablet": the step that brings the phone in, one thing at a time. A key lets this
// PC answer other devices and shows the code to scan; the phone that comes in is named here, and
// the person says whether the dashboard stays on this PC too. It is the last step of the first run
// (js/usage-ask/steps.js), and has a window of its own later (js/usage-ask/bring-steps.js).
//
// The door stays shut until that key: "my phone" alone never opens this PC to the network (the
// paired-device rules). The key asks the engine to lend it to the code (paired/door.js): it is kept
// when somebody comes in, and shuts with the code when nobody does, even if this page is gone.
//
// Windows asks about Node.js the first time the door opens, and a No there blocks the phone for good
// (learn.microsoft.com, Windows Firewall rules): the step says what to press before it is needed.
(() => {
  const AT = '/api/remote-access/';
  const GUIDE = 'https://xenon-app.com/phone.html';
  const LOOK_MS = 5000;    // beside the live event (`look`), which a listener on the move can miss
  const STUCK_MS = 40000;  // nobody by then: what to check
  const RETRY_MS = 400;    // the door's listener moves a moment after the answer: a request meanwhile finds nobody
  const RETRIES = 12;
  const CODES_MAX = 10;    // a code lasts three minutes: after half an hour alone it waits to be asked again
  const NAME_MAX = 40;

  let step = null;   // { host, ctx, resolve, known, root, slots, pressed, invited, asking, making, codes, timer, late, busy, came }

  const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

  /** The engine's answer, or null when it could not be reached. A body makes it a POST; `still` says whether to try again. */
  async function ask(path, body, still = () => true) {
    const how = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' };
    for (let left = RETRIES; left > 0 && still(); left -= 1) {
      try { return await (await fetch(SERVER + AT + path, how)).json(); } catch { await wait(RETRY_MS); }
    }
    console.warn('[phone-step] the engine did not answer', path);
    return null;
  }

  function key(className, text, onClick) {
    const b = step.ctx.el('button', className, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  // Everything under the head is replaced, and the step itself takes the focus, read out whole,
  // never a button: a held Enter from "Continue" would press it.
  function show(title, ...nodes) {
    const { host, ctx } = step;
    host.querySelector('.ua-head h2').textContent = title;
    const root = ctx.el('div', 'uaf');
    root.tabIndex = -1;
    root.append(...nodes);
    for (const n of [...host.children]) if (!n.classList.contains('ua-head')) n.remove();
    host.append(root);
    step.root = root;
    root.focus();
  }

  function keys(...list) {
    const row = step.ctx.el('div', 'ua-acts');
    row.append(...(step.ctx.back && !step.came ? [step.ctx.back] : []), ...list);
    return row;
  }

  const later = (className) => key(className, step.ctx.later || step.ctx.tr('usage_key_later', "I'll do it later"), () => finish('later'));

  // ── The door ────────────────────────────────────────────────
  function drawDoor(problem = '') {
    const { tr, el } = step.ctx;
    const go = key('ua-go', tr('usage_phone_go', 'Show the code'), () => {
      go.disabled = true;
      go.setAttribute('aria-busy', 'true');
      Object.assign(step, { codes: 0, pressed: true });
      invite();
    });
    const other = el('p', 'ua-other');
    other.append(later('ua-phone-go'));
    const said = el('p', 'uaf-problem', problem);
    said.setAttribute('role', 'alert');
    show(tr('usage_phone_title', 'Connect your phone or tablet'),
      el('p', 'ua-sub', tr('usage_phone_sub', 'Xenon opens in its browser. There is nothing to install.')),
      el('p', 'ua-sub', tr('usage_phone_door', 'Only the devices you let in with the code can open it. You can turn this off any time in Settings, Phone.')),
      ...(problem ? [said] : []), keys(go), other);
  }

  const failed = () => step.ctx.tr('usage_phone_failed', 'That did not work. Try again.');

  // Who is in already: the new one is told apart by this. False when the engine did not say.
  async function readKnown(mine) {
    const now = await ask('status', null, () => step === mine);
    if (now) mine.known = new Set((now.devices || []).map((d) => d.id));
    return now;
  }

  // ── The code ────────────────────────────────────────────────
  // It lasts three minutes and burns after a few wrong tries: while the step is up the next one
  // takes its place by itself, so nothing here has to count down. Only the key (`pressed`, until its
  // first code) opens a shut door: a code that follows leaves it shut when Settings turned it off meanwhile.
  async function invite() {
    const mine = step;
    if (!mine.known && !await readKnown(mine)) { if (step === mine) drawDoor(failed()); return; }
    if (step !== mine) return;
    mine.invited = mine.making = true;
    mine.asking = ask('pair', mine.pressed ? { open: true } : {}, () => step === mine);   // `shut` waits for it, or it would undo too early
    const made = await mine.asking;
    mine.making = false;
    if (step !== mine || mine.came) return;
    if (made?.error === 'disabled') { rest(); drawDoor(); return; }
    const offline = made?.error === 'no_network';
    if (made?.ok !== true && !offline) { rest(); drawDoor(failed()); return; }
    if (!mine.slots) drawCode(!!made.secureUrl);
    if (made.ok) Object.assign(mine, { codes: mine.codes + 1, pressed: false });
    put(made.ok ? made : null);
    if (!mine.timer) watch();
  }

  const onWindows = () => window.XenonPlatform === 'win32';

  function drawCode(secure) {
    const { tr, el } = step.ctx;
    const slots = { qr: el('div', 'uaf-qr'), address: el('code'), code: el('b'), others: el('span', 'uaf-others'), scan: el('div', 'uaf-scan'), offline: el('p', 'uaf-problem', tr('ra_no_network', 'No network available. Connect this PC to Wi-Fi or Ethernet to pair a device.')), stuck: drawStuck(secure) };
    step.slots = slots;
    slots.qr.setAttribute('role', 'img');
    slots.qr.setAttribute('aria-label', tr('usage_phone_qr', 'QR code'));
    const list = el('ol', 'uaf-list');
    list.append(...[tr('usage_phone_s1', 'Open the camera on the phone.'), tr('usage_phone_s2', 'Point it at this code.'),
      tr('usage_phone_s3', 'Tap the link that appears, then Connect.')].map((line) => el('li', '', line)));
    slots.scan.append(slots.qr, list);
    const typed = el('details', 'uaf-typed');
    const way = el('p', '');
    way.append(slots.address, el('br'), slots.code, slots.others);
    typed.append(el('summary', '', tr('usage_phone_type', 'Or type the address and the code')), way);
    slots.typed = typed;
    show(tr('usage_phone_scan', 'Scan this with your phone'), slots.offline, slots.scan,
      ...(onWindows() ? [el('p', 'uaf-ask', tr('usage_phone_windows', 'If Windows asks about Node.js, press Allow. It is Xenon.'))] : []),
      slots.stuck, typed, keys(later('uak-later')));
  }

  // Nobody after a while: what usually is in the way, and the guide with pictures. The secure address
  // (`secure`) opens only where the phone has Tailscale on too, whatever network it is on.
  function drawStuck(secure) {
    const { tr, el } = step.ctx;
    const line = el('p', 'uaf-stuck');
    line.hidden = true;
    line.setAttribute('aria-live', 'polite');
    const guide = el('a', 'ua-phone-go', tr('ra_guide_link', 'Online guide'));
    Object.assign(guide, { href: GUIDE, target: '_blank', rel: 'noopener noreferrer' });
    line.append(secure ? tr('usage_phone_stuck_secure', 'Nothing yet? Open Tailscale on the phone and turn it on.')
      : tr('usage_phone_stuck', 'Nothing yet? The phone has to be on the same network as this PC, not on mobile data.'), ' ',
      ...(onWindows() && !secure ? [tr('usage_phone_stuck_windows', 'If you pressed Cancel to Windows, allow Node.js in its firewall settings.'), ' '] : []), guide);
    return line;
  }

  function put(made) {
    const { slots, ctx } = step;
    slots.offline.hidden = !!made;
    slots.scan.hidden = slots.typed.hidden = !made;
    if (!made) return;
    const at = (made.secureUrl || `http://${made.addresses[0]}:${made.port}`) + '/pair';
    slots.address.textContent = at;
    const others = made.secureUrl ? [] : made.addresses.slice(1);
    slots.others.textContent = others.length ? `${ctx.tr('ra_address_alt', 'Other addresses:')} ${others.join(', ')}` : '';
    // In the fragment, which is never sent: the live invitation stays out of logs and of any proxy between.
    slots.code.textContent = made.display;
    window.QrGrid.draw(slots.qr, `${at}#${made.code}`, ctx.tr('ra_qr_failed', 'QR code unavailable: type the code below on your phone.'))
      .then((drawn) => { if (!drawn) slots.typed.open = true; });
  }

  // ── Somebody comes in ───────────────────────────────────────
  function watch() {
    const mine = step;
    mine.timer = setInterval(() => { if (!document.hidden) look(); }, LOOK_MS);
    mine.late = setTimeout(() => { mine.slots.stuck.hidden = false; }, STUCK_MS);
  }

  function rest() {
    clearInterval(step.timer);
    clearTimeout(step.late);
    Object.assign(step, { timer: 0, late: 0, slots: null });
  }

  // Asked on a clock, and at once when the engine says a device paired (js/grid/data-stream.js).
  async function look() {
    const mine = step;
    if (!mine?.timer || mine.busy || mine.making) return;
    mine.busy = true;
    const now = await ask('status');
    mine.busy = false;
    if (step !== mine || !mine.timer || !now) return;
    const fresh = (now.devices || []).find((d) => !mine.known.has(d.id));
    if (fresh) { connected(fresh); return; }
    if (now.pairing?.display === mine.slots.code.textContent) return;   // the code on screen still holds
    // Another screen of this PC made a newer one, and there is one at a time: this step gives way.
    if (now.pairing) { mine.invited = false; rest(); drawDoor(); return; }
    if (mine.codes < CODES_MAX) { await invite(); return; }
    rest();
    drawDoor();
  }

  function connected(device) {
    rest();
    step.came = true;
    step.host.closest('.ua-overlay')?.classList.add('is-phone-in');   // the picture's phone shows the dashboard
    step.ctx.onPaired?.();
    window.BitCompanion?.bornElsewhere();
    const { tr, el, keep } = step.ctx;
    const name = String(device.name || '').slice(0, NAME_MAX);
    const apple = /iphone|ipad/i.test(name);
    const native = window.XenonNative;
    const canHide = keep === true && native?.isNative && typeof native.choosePhoneScreen === 'function';
    show(tr('usage_phone_done', '{name} is connected').replace('{name}', () => name),
      el('p', 'ua-sub', tr('usage_phone_done_line', 'Xenon is open on it now.') + ' ' + (apple
        ? tr('usage_phone_home_ios', 'To open it like an app: Share, then Add to Home Screen.')
        : tr('usage_phone_home_android', 'To open it like an app, add it to the Home screen from the browser menu.'))),
      ...(canHide ? [el('p', 'uaf-question', tr('usage_phone_keep_title', 'Xenon on this PC')),
        keys(key('ua-go', tr('usage_phone_keep', 'Keep it here too'), () => finish('keep')), key('uak-later', tr('usage_phone_only', 'Only on the phone'), () => finish('hide'))),
        el('p', 'uaf-note', tr('usage_phone_only_note', 'Only on the phone: this PC shows no window, and Xenon keeps running for the phone. Its icon next to the clock brings the window back.'))]
        : [keys(key('ua-go', tr('usage_phone_close', 'Done'), () => finish('keep')))]));
  }

  // ── The end ─────────────────────────────────────────────────
  // Enter presses the green key, Esc leaves for later; once the phone is in there is a choice to make.
  function onKey(e) {
    if (!step) return;
    if (e.key === 'Escape' && !step.came) finish('later');
    else if (e.key === 'Enter' && !e.repeat && !e.target?.closest?.('button, a, summary')) step.root?.querySelector('.ua-go')?.click();
    else return;
    e.preventDefault();
  }

  // Nobody came in: the code is thrown away, and a door lent to it shuts. Waited for, because the
  // listener moves then and would drop what the page asks next.
  async function shut({ invited, asking }) {
    if (!invited) return;
    await asking;
    await ask('pair/cancel', {});
    await ask('status');
  }

  // The page goes away half way (closed, loaded again): the same, without waiting for the answer.
  function leaving({ invited, came }) {
    if (invited && !came) fetch(SERVER + AT + 'pair/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', keepalive: true }).catch(() => {});
  }

  async function finish(how) {
    const mine = step;
    if (!mine) return;
    rest();
    step = null;
    document.removeEventListener('keydown', onKey, true);
    if (!mine.came) await shut(mine);
    window.removeEventListener('pagehide', mine.leave);
    mine.resolve(how);
  }

  /**
   * host: the dialog's column (its .ua-head stays, its title changes). ctx: { tr, el, back, later,
   * keep, onPaired }: `keep` asks whether the dashboard stays on this PC too, `onPaired` runs the
   * moment a phone is in, `later` is the way out's own words. Resolves 'later', 'keep' or 'hide'.
   */
  async function run(host, ctx) {
    await finish('later');
    const mine = { host, ctx, resolve: null, known: null, root: null, slots: null, pressed: false, invited: false, asking: null, making: false, codes: 0, timer: 0, late: 0, busy: false, came: false };
    step = mine;
    const answer = new Promise((resolve) => { mine.resolve = resolve; });
    document.addEventListener('keydown', onKey, true);
    mine.leave = () => leaving(mine);
    window.addEventListener('pagehide', mine.leave);
    const now = await readKnown(mine);
    if (step !== mine) return answer;
    if (now?.enabled === true) await invite(); else drawDoor();
    return answer;
  }

  window.UsageAskPhone = Object.freeze({ run, look, isOn: () => !!step, cancel: () => finish('later') });
})();

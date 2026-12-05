// Breaks each rule of pointing one fan out ("Find this fan") once and checks the tests notice:
//   node tools/mutate/mutate.mjs tools/airflow-sim/identify-mutations.mjs
// Rerun after any change to server/airflow/identify.js, its lines in loop.js and actions.js, or
// its row in server/menu/menu-airflow-fans.js; every mutation must be caught. Under two minutes.
const IDENTIFY = 'server/airflow/identify.js';
const LOOP = 'server/airflow/loop.js';
const ACTIONS = 'server/airflow/actions.js';
const LIVE = 'server/airflow/live.js';
const MENU = 'server/menu/menu-airflow-fans.js';
const PHONE = 'server/paired/remote-actions.js';
const m = (name, file, from, to) => ({ name, file, from, to });

export default {
  tests: [
    'server/test/airflow-identify.test.mjs', 'server/test/airflow-actions.test.mjs',
    'server/test/airflow-menu.test.mjs', 'server/test/airflow-surfaces.test.mjs',
  ],
  mutations: [
    // Which fan, and for how long.
    m('every fan goes to full', IDENTIFY, 'return { ...duties, [spin.id]: FULL };', 'return Object.fromEntries(Object.keys(duties).map((id) => [id, FULL]));'),
    m('the spin never ends by itself', IDENTIFY, '!driving || now >= spin.until || now < spin.seen || !(spin.id in duties)', '!driving || now < spin.seen || !(spin.id in duties)'),
    m('the spin lasts a second more', IDENTIFY, '!driving || now >= spin.until ||', '!driving || now > spin.until ||'),
    m('a clock set back stretches the spin', IDENTIFY, ' || now < spin.seen || ', ' || '),
    m('a clock set back is measured from the press only', IDENTIFY, 'spin.seen = spin.applied = now;', 'spin.applied = now;'),
    m('a slow fan spins as long as any other', IDENTIFY, 'const ms = Math.min(SPIN_MAX_MS, Math.max(SPIN_MS, slowOf(ch) * SLOW_SHARE));', 'const ms = SPIN_MS;'),
    m('a spin as long as a driver says', IDENTIFY, 'const ms = Math.min(SPIN_MAX_MS, Math.max(SPIN_MS, slowOf(ch) * SLOW_SHARE));', 'const ms = Math.max(SPIN_MS, slowOf(ch) * SLOW_SHARE);'),
    m('an engine gone silent keeps its spin', IDENTIFY, '    if (spin && clock() - last.status.at > STALE_MS) end(clock());\n', ''),
    m('the spin goes on while only watching', IDENTIFY, 'if (!driving || now >= spin.until', 'if (now >= spin.until'),
    m('a fan the brain does not plan is put in the plan', IDENTIFY, ' || !(spin.id in duties)) {', ') {'),
    m('the brain\'s own plan is written over', IDENTIFY, 'return { ...duties, [spin.id]: FULL };', 'duties[spin.id] = FULL;\n      return duties;'),
    m('stop does nothing', IDENTIFY, '    stop() { end(clock()); },', '    stop() {},'),
    m('the first fan is not ended when another is pressed', IDENTIFY, "      end(now);\n      // Read where", '      // Read where'),
    // What ends it besides its time.
    m('too hot does not end it', IDENTIFY, "return verdict.mode === 'brain' && verdict.channels", 'return verdict.channels'),
    m('a fan handed back keeps its spin', IDENTIFY, "return verdict.mode === 'brain' && verdict.channels?.[spin.id]?.action === 'set';", "return verdict.mode === 'brain';"),
    m('a status that is no tick keeps it', IDENTIFY, '    if (!verdict) return false;\n', ''),
    m('a tick that never applied it keeps it', IDENTIFY, 'if (spin.waited || at > spin.since) return false;', 'if (spin.waited) return false;'),
    m('a tick under way at the press ends it', IDENTIFY, 'if (spin.waited || at > spin.since) return false;', 'return false;'),
    m('every status from before the press is let pass', IDENTIFY, 'if (spin.waited || at > spin.since) return false;', 'if (at > spin.since) return false;'),
    m('the engine never tells the spin its statuses', LOOP, 'identify: identify.settle(status, s) };', 'identify: null };'),
    m('stopping the engine leaves the spin', LOOP, "      identify.stop();\n", ''),
    // Under the safety layer, apart from the brain.
    m('the spin skips the safety layer', LOOP, 'targets: identify.targets(out, !watching, now),', 'targets: out?.duties || {},'),
    m('the spin runs while watching', LOOP, 'identify.targets(out, !watching, now)', 'identify.targets(out, true, now)'),
    m('the brain reads the fan at full', LOOP, 'const rpm = identify.unseen(Object.fromEntries(channels.map((c) => [c.id, c.rpm])), now);', 'const rpm = Object.fromEntries(channels.map((c) => [c.id, c.rpm]));'),
    m('the brain reads it again the moment the spin ends', IDENTIFY, 'const back = !spinning(id) && (now >= b.until || !(rpm[id] > b.rpm + b.band));', 'const back = !spinning(id);'),
    m('the old reading is never dropped', IDENTIFY, '(now >= b.until || !(rpm[id] > b.rpm + b.band))', '!(rpm[id] > b.rpm + b.band)'),
    m('the old reading is kept until its time whatever the fan reads', IDENTIFY, '(now >= b.until || !(rpm[id] > b.rpm + b.band))', 'now >= b.until'),
    m('a press while it comes down takes the high reading as asked', IDENTIFY, 'const rpm = masked.get(id)?.rpm ?? last.status.fans', 'const rpm = last.status.fans'),
    m('the brain reads where the fan was, not what it asks now', IDENTIFY, '        if (Number.isFinite(asked[id])) b.rpm = asked[id] * b.top;\n', ''),
    m('what the brain asks is not kept', IDENTIFY, "      asked = out?.fractions || {};\n", ''),
    m('a missing reading is made up', IDENTIFY, 'else if (Number.isFinite(rpm[id])) out[id] = b.rpm;', 'else out[id] = b.rpm;'),
    // Who may be pointed out.
    m('a pump is sped up', IDENTIFY, "    if (fan.kind === 'pump') return 'pump';\n", ''),
    m('during the fan check', IDENTIFY, "    if (s.state === 'checking') return 'checking';\n", ''),
    m('while not driving', IDENTIFY, "if (s.state !== 'driving' || clock() - s.at > STALE_MS) return 'not-driving';", "if (clock() - s.at > STALE_MS) return 'not-driving';"),
    m('on a status gone old', IDENTIFY, "if (s.state !== 'driving' || clock() - s.at > STALE_MS) return 'not-driving';", "if (s.state !== 'driving') return 'not-driving';"),
    m('while every fan is at full', IDENTIFY, "    if (s.safety === 'full') return 'hot';\n", ''),
    m('a fan the PC has', IDENTIFY, 'if (!fan.xenon || !(ch?.maxRpm > 0)', 'if (!(ch?.maxRpm > 0)'),
    m('a fan near full is offered', IDENTIFY, "return rpm > ch.maxRpm * (1 - ROOM) ? 'fast' : null;", 'return null;'),
    m('a fan just pointed out is judged where the spin left it', IDENTIFY, 'const rpm = masked.get(id)?.rpm ?? fan.rpm;', 'const rpm = fan.rpm;'),
    // The action and the surfaces.
    m('judged on an old look at the fans', ACTIONS, "        await fresh();\n        const out = loop.identify.start(a.fan);", '        const out = loop.identify.start(a.fan);'),
    m('stop starts it', ACTIONS, "if (a.do === 'stop') { loop.identify.stop(); return { ok: true }; }", ''),
    m('a refusal reads as done', ACTIONS, ': { ok: false, error: IDENTIFY_ERRORS[out.why] };', ': { ok: true };'),
    m('the view does not say which fan can be found', ACTIONS, ', identify: loop.identify.state(f.id) };', ' };'),
    m('open menus are not told a spin began or ended', LIVE, 's.unavailable, s.identify ?? null,', 's.unavailable,'),
    m('a phone may not point a fan out', PHONE, "'airflowMode', 'airflowSet', 'airflowGet', 'airflowIdentify',", "'airflowMode', 'airflowSet', 'airflowGet',"),
    m('the menu offers the button where it cannot work', MENU, '  if (!IDENTIFY_WHYS.includes(f.identify)) return null;\n  return { kind: \'status\', id, label,', '  if (!IDENTIFY_WHYS.includes(f.identify)) return null;\n  return { kind: \'button\', act: act(\'start\'), id, label,'),
    m('the menu draws a row for a pump', MENU, "const IDENTIFY_WHYS = Object.freeze(['not-driving',", "const IDENTIFY_WHYS = Object.freeze(['pump', 'not-driving',"),
    m('the button of a spinning fan starts it again', MENU, "action: k('airflow_btn_stop'), act: act('stop'), primary: true };", "action: k('airflow_btn_stop'), act: act('start'), primary: true };"),
    m('no row at all', MENU, '        identifyRow(f),\n', ''),
  ],
};

'use strict';
// Airflow (server/airflow/): Xenon drives the PC's fans. The Xenon menu, a Deck key, a
// paired phone and Bit change it through these entries, so server/airflow/actions.js
// holds the one rule set for all of them. There is no raw fan speed here, on purpose:
// a mode, a few choices, the fan check and pointing one fan out are all, and every speed
// still goes through the safety layer (server/airflow/safety.js). Same shape as capability-catalog.js,
// which appends them; the page loads this file just before it.
((root, factory) => {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.CapabilityCatalogAirflow = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  // Same list as js/airflow/airflow-model.js MODES (a test keeps them equal).
  const MODES = ['auto', 'quiet', 'balanced', 'cool', 'pc'];
  const keys = (list, prefix) => Object.fromEntries(list.map((v) => [v, prefix + v]));

  const CAPABILITIES = [
    {
      type: 'airflowMode', group: 'system', labelKey: 'deck_act_airflowMode',
      params: [{ name: 'mode', kind: 'select', options: MODES, optionKeys: keys(MODES, 'airflow_mode_') }],
      capability: {
        domain: 'perf', risk: 'safe', requires: 'fanControl',
        ai: {
          name: 'set_fan_mode',
          description: 'Change how Xenon drives the PC\'s fans (Airflow) while it is on: auto (Xenon picks, by what the PC is doing), quiet (as silent as the temperatures allow), balanced, cool (more air, lower temperatures), pc (hand every fan back to the PC\'s own settings, Airflow stays on). Error "airflow_off": Airflow is switched off, the person turns it on in the Xenon menu, Fans. Use it for "make the fans quieter", "cool the PC more", "give the fans back to the BIOS".',
          params: { mode: 'auto, quiet, balanced, cool or pc' },
        },
      },
    },
    {
      type: 'airflowGet', group: 'system', hidden: true, labelKey: 'deck_act_airflowGet', params: [],
      capability: {
        domain: 'perf', risk: 'safe', requires: 'fanControl',
        ai: {
          name: 'get_fans',
          description: 'How the PC\'s fans are now (Airflow): state (off; watching = Xenon only shows what it would do; driving; pc = handed back to the PC; checking = the fan check runs; unavailable = Xenon cannot reach the fans, unavailable says why per driver: service = the Xenon Sensors service is missing or old, access = Linux needs access to the fan files, laptop; it can also name one driver while the rest drive, e.g. the LINK hub drives and lhm is outdated: then the motherboard and graphics card fans stay with the PC until Settings, Performance updates the sensor service), mode, why (the headline reason code: hot, stall, sensor, game-prepare, heat-cpu, heat-gpu, call-quiet, night-quiet, spike-ignored, learning, idle...), liquid (the AIO\'s coolant in °C as Xenon reads it now, null without one; at 50 every fan Xenon drives goes full), every fan (name, place, rpm, duty, xenon = Xenon drives it now, planned = what Xenon would set, leave = left to the PC, checked = the fan check measured it, speedOf = on a motherboard header the PC keeps, the id of the fan or pump in this list whose speed that header shows (an AIO pump\'s speed wire on the CPU fan header): its rpm is that one\'s, not a second fan, problem = no-start, no-speed, pump-stopped, no-handback, slow-duty = its header took a new speed too slowly at the check to be driven (the sensor software eases it), or changed = it turned far from its check while driven, most likely replaced: the PC has it until the person runs the fan check again, identify = ready when identify_fan can point it out now, on while it does, else why not, lit = pointed out it also lights up), the shadow score (dbNow vs dbXenon, quieterDb, changesNow vs changesXenon, minutes watched), health (wear, dust, parts = the day a new processor or graphics card was found, its learning started again then and the new card\'s fans need the fan check) and rise (the last time the fans sped up enough to be heard, or null: reason, to = the speed of the loudest fan (%), at, app = the program behind it, { name, cpu = % of the whole processor } or { name, game: true }, absent when none stood out). Use it for "why are my fans loud?", "why did the fans speed up?", "which fan is that?", "how much quieter would Xenon be?".',
          params: {},
        },
      },
    },
    // The menu's switches and Bit's changes: one patch, never a Deck key.
    {
      type: 'airflowSet', group: 'system', hidden: true, labelKey: 'deck_act_airflowSet',
      params: [{ name: 'patch', kind: 'text', maxLen: 1000 }],
      capability: {
        domain: 'perf', risk: 'safe', requires: 'fanControl',
        ai: {
          name: 'set_airflow',
          description: 'Change Airflow\'s choices. patch is JSON with any of: drive ("off" = the PC drives its fans; "shadow" = Xenon only shows what it would do, writes nothing; "on" = Xenon drives them; shadow and on need the fan check done first, error "needs_check": tell the person to run it in the Xenon menu, Fans, it moves every fan for a few minutes), mode (auto, quiet, balanced, cool, pc), slider (0 = quietest to 100 = coolest), night ({"on":true,"from":23,"to":7}: quieter in those hours), callQuiet (true: quieter during a call or a recording), allowZero (true: fans that can stop may stop when the PC is cool), riseAlert (false: no pop-up saying why when the fans speed up; on by default), roomAir (true: the radiator breathes room air, from its own chamber or a front or side intake, so the coolant is held where the slider asks instead of rising with the case air; off by default), linkHub (true: Xenon also drives a CORSAIR iCUE LINK hub\'s fans and pump, on Windows or Linux, only while iCUE is closed; the hub\'s lights stay off meanwhile, say so before turning it on), fan ({"id":"<a fan id from get_fans>","leave":true} to leave one fan to the PC, "place":"front|top|rear|bottom|side|radiator|cpu|gpu|case" where it sits, "pump":true for a pump), cleaned (true: the person cleaned the dust filters today; Health then measures what it gained), relearn (true: Xenon forgets what it learned of this PC\'s cooling and learns it again; the fan checks and every choice stay; for a new cooler, radiator, case or fan layout, the fans may run a bit louder for the first minutes; a new processor or graphics card is noticed by itself). Only the keys given change. Use it for "turn on Airflow", "quieter at night", "leave the rear fan alone", "I changed my cooler".',
          params: { patch: 'JSON object with the keys to change' },
        },
      },
    },
    // The fan check: every fan moves for a few minutes. Started from the menu on this
    // PC only, never a Deck key, Bit or a paired phone (paired/remote-actions.js). A value
    // that is not one of these reads as 'cancel' (the first), never as 'start'.
    {
      type: 'airflowCheck', group: 'system', hidden: true, labelKey: 'deck_act_airflowCheck',
      params: [{ name: 'do', kind: 'select', options: ['cancel', 'start'] }],
      capability: { domain: 'perf', risk: 'safe', requires: 'fanControl' },
    },
    // Pointing one fan out: full speed for a moment, then back to what Airflow asks
    // (server/airflow/identify.js). From the fan's card in the menu and from Bit, never a Deck
    // key: it takes a fan of this PC. No speed is named: 'start' and 'stop' are all it knows.
    {
      type: 'airflowIdentify', group: 'system', hidden: true, labelKey: 'deck_act_airflowIdentify',
      params: [{ name: 'fan', kind: 'text', maxLen: 96 }, { name: 'do', kind: 'select', options: ['start', 'stop'] }],
      capability: {
        domain: 'perf', risk: 'safe', requires: 'fanControl',
        ai: {
          name: 'identify_fan',
          description: 'Point one fan out so the person can tell which one it is inside the case: Xenon runs it at full speed for a moment (about 10 seconds, 20 on an iCUE LINK hub, the answer says how many), then it goes back to what Airflow sets by itself; do "stop" ends it sooner. A fan of an iCUE LINK hub also lights up white meanwhile, the rest of the hub dark: the answer then has lit: true, so tell the person to look for the one that lights up. One fan at a time: a second call moves to the other fan. Only for a fan whose identify is "ready" in get_fans. Errors: "fans_not_driven" = Xenon is not driving the fans (Airflow off, only watching, or handed back to the PC): the person first turns on "Let Xenon drive the fans" in the Xenon menu, Fans, or picks a mode other than Back to the PC; "fan_not_driven" = the PC has that fan (left to the PC, not checked, read-only, handed back); "fan_is_pump" = a pump is never sped up for this; "fan_check_running"; "fans_at_full" = something is too hot and every fan already runs at full; "fan_near_full" = that fan already turns near its top speed, it would not stand out: try when the PC is at rest; "unknown_fan". Tell the person to listen and look for the fan that speeds up, then set where it sits with set_airflow. Use it for "which fan is the rear one?", "which one is LX fan 2?", "I don\'t know where this fan is".',
          params: { fan: 'a fan id from get_fans', do: 'start (default) or stop' },
        },
      },
    },
  ];

  return { CAPABILITIES, MODES };
});

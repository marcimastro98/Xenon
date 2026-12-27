// The Leave key: held for a moment, so a stray touch never ends a call. The keyboard and screen readers
// press it as any other key.
'use strict';

window.DiscordWidgetLeaveKey = (wrapper) => {
  const { t, ICONS, discordState, runAction, say } = wrapper;
  const HOLD_MS = 600;            // as long as the fill in DiscordWidgetControls.css
  const armed = new WeakSet();
  const inCall = () => !!(discordState.voice?.ok && discordState.voice.channel);

  function arm(btn) {
    armed.add(btn);
    let timer = null;
    const leave = () => runAction(btn, { type: 'discordLeave' });
    const release = (early) => {
      if (!timer) return;
      clearTimeout(timer); timer = null;
      btn.classList.remove('is-holding');
      if (early) say(t('discord_w_leave_hold', 'Hold Leave to leave the call'));
    };
    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !inCall() || timer) return;
      btn.classList.add('is-holding');
      timer = setTimeout(() => {
        release(false);
        if (btn.isConnected && inCall()) { say(''); leave(); }
      }, HOLD_MS);
    });
    btn.addEventListener('pointerup', () => release(true));
    for (const type of ['pointerleave', 'pointercancel', 'blur']) btn.addEventListener(type, () => release(false));
    btn.addEventListener('contextmenu', (e) => { if (timer) e.preventDefault(); });   // a finger held down
    // Only a click without a pointer (detail 0). A finger that closed something lying over this key also
    // sends it a click, with no press of its own.
    btn.addEventListener('click', (e) => { if (e.detail === 0 && inCall()) leave(); });
  }

  function paintLeave(mount) {
    const btn = mount.querySelector('.dc-leave');
    if (!armed.has(btn)) { arm(btn); btn.querySelector('.dc-btn-ico').innerHTML = ICONS.leave; }   // static, trusted SVG
    btn.classList.toggle('is-idle', !inCall());
    btn.title = inCall() ? t('discord_w_leave_hold', 'Hold Leave to leave the call') : '';
    btn.querySelector('.dc-btn-lbl').textContent = t('discord_w_leave', 'Leave');
  }

  return { paintLeave };
};

// Writing from the Chat tab: the field under the messages, the key on each message, and the chat that
// turns into Discord's own page in the same place (web-chat.js does the page).
'use strict';

window.DiscordWidgetChatWriting = (wrapper) => {
  const { el, t, ICONS, paint, store, permission, glyph } = wrapper;
  const NEAR_END = 60;      // this close to the last message counts as reading along

  // Not from a paired phone: it acts on the computer, and that hand holds the Discord app already.
  const canWrite = () => !permission.isRemote() && window.DiscordWebChat.available();

  /** Opens a chat to write in it, at a message or at the newest one; false when this computer cannot. */
  function write(from, id, message = '') {
    const mount = from.closest('.discord-widget-mount');
    if (!mount || !canWrite()) return false;
    const view = mount.querySelector('.dc-chat-view');
    window.DiscordWebChat.start(view, id, message, { kit: { el, t, ICONS }, repaint: paint, moved: (chat) => store.openChat(mount, chat) });
    mount.dataset.dcTab = 'chat';
    store.openChat(mount, id);
    return true;
  }

  // The other way: Discord itself comes forward on that chat, on this computer.
  async function openConversation(btn, channelId) {
    if (btn.disabled) return;
    btn.disabled = true; btn.classList.remove('ok', 'err');
    const r = await apiJson('/stream/discord/open-chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ channelId }),
    }).catch(() => null);
    const ok = !!r?.ok;
    btn.classList.add(ok && r.selected ? 'ok' : 'err');
    // Said, not left to a red flash: either Discord came up without the chat,
    // or it could not be started at all, and the user needs to know which.
    if (window.XenonToast && !(ok && r.selected)) {
      window.XenonToast.show({
        type: ok ? 'info' : 'warn',
        title: t(ok ? 'discord_w_notif_reply_partial' : 'discord_w_notif_reply_failed',
          ok ? "Discord is open, but the conversation didn't open: find it there" : "Couldn't open Discord on this PC"),
      });
    }
    setTimeout(() => { btn.classList.remove('ok', 'err'); btn.disabled = false; }, 1200);
  }

  /** To answer in a chat: here in the tile, or in the Discord app where this computer cannot. */
  function replyTo(btn, id) { if (!write(btn, id)) openConversation(btn, id); }

  function stopWriting(view) { window.DiscordWebChat.stop(view); paint(); }

  // The line under the messages: a field to tap, then what is happening, or what to do when Discord did not open.
  function sayLine(view, id, state) {
    const key = (words, onClick) => {
      const b = el('button', 'dc-chat-write-key', words);
      b.type = 'button';
      b.addEventListener('click', () => onClick(b));
      return b;
    };
    if (state === 'opening' || state === 'signin') {
      const line = el('div', 'dc-chat-write is-waiting');
      const words = el('span', 'dc-chat-write-words', t('discord_w_say_opening', 'Opening Discord…'));
      words.setAttribute('role', 'status');
      line.append(words, key(t('dlg_cancel', 'Cancel'), () => stopWriting(view)));
      return line;
    }
    if (state === 'failed' || state === 'missing') {
      const missing = state === 'missing';
      const line = el('div', 'dc-chat-write is-failed');
      const words = el('span', 'dc-chat-write-words', missing ? t('discord_w_say_missing', 'Your Discord account doesn’t have this chat') : t('discord_w_say_failed', 'Discord did not open here'));
      words.setAttribute('role', 'status');
      const keys = el('div', 'dc-chat-write-keys');
      keys.append(missing ? key(t('discord_w_say_account', 'Change account'), () => window.DiscordWebChat.changeAccount(view)) : key(t('discord_w_ask_again', 'Try again'), (b) => write(b, id)), key(t('discord_w_open', 'Open Discord'), (b) => { window.DiscordWebChat.stop(view); openConversation(b, id); }));
      line.append(words, keys);
      return line;
    }
    const field = el('button', 'dc-chat-write');
    field.type = 'button';
    field.append(el('span', 'dc-chat-write-words', t('discord_w_say', 'Write a message')), glyph('dc-chat-write-ico', ICONS.smile));
    field.addEventListener('click', () => replyTo(field, id));
    return field;
  }

  function paintWriting(view, id) {
    const state = window.DiscordWebChat.stateOf(view);
    view.classList.toggle('is-writing', state === 'live');
    view.querySelector('.dc-chat-live').hidden = !state || state === 'failed' || state === 'missing';
    const say = view.querySelector('.dc-chat-say');
    const sig = permission.isRemote() ? 'none' : JSON.stringify([id, state === 'signin' ? 'opening' : state, document.documentElement.lang]);     // one line for both: the focus comes back to it
    if (say.dataset.dcSig === sig) return;
    say.dataset.dcSig = sig;
    const box = view.querySelector('.dc-chat-msgs');
    const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight <= NEAR_END;
    const focused = say.contains(document.activeElement);
    say.replaceChildren(...(sig === 'none' ? [] : [sayLine(view, id, state)]));
    if (focused) say.querySelector('button')?.focus({ preventScroll: true });
    if (atEnd) box.scrollTop = box.scrollHeight;
  }

  // A tap on a message shows its key; the key, or a reaction under the words, opens Discord at that message.
  function pickMessage(e) {
    const row = e.target.closest('[data-dc-msg]');
    const mount = row?.closest('.discord-widget-mount');
    if (!row || e.target.closest('a')) return;
    if (e.target.closest('.dc-msg-act, .dc-react')) { write(row, store.openChatOf(mount), row.dataset.dcMsg); return; }
    if (e.target.closest('button')) return;
    const was = row.classList.contains('is-picked');
    row.parentElement.querySelector('.is-picked')?.classList.remove('is-picked');
    row.classList.toggle('is-picked', !was);
  }

  function withKey(row, m) {
    if (m.system || !canWrite()) return row;
    row.dataset.dcMsg = m.id;
    const key = el('button', 'dc-msg-act');
    key.type = 'button';
    key.append(glyph('dc-msg-act-ico', ICONS.smile), el('span', '', t('discord_w_msg_answer', 'Reply or react')));
    row.append(key);
    return row;
  }

  return { NEAR_END, canWrite, replyTo, stopWriting, withKey, pickMessage, paintWriting };
};

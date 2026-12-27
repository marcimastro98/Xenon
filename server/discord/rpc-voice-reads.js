'use strict';
// What Discord is asked about voice: the servers and their channels, who is in them, the channel
// the user is in, the soundboard, and the full voice state the tile shows.

const { GUILD_VOICE, TEXT_KINDS, MAX_TEXT_PER_GUILD, GUILD_ICON_TTL_MS } = require('./rpc-limits.js');
const {
  isSnowflake, guildIconUrl, channelMembers, isSoundId, parseSoundRef, normSound,
} = require('./rpc-shapes.js');

const DEFAULT_SOUND_GUILD = '0'; // the guild Discord takes for its own default sounds
const RPC_INVALID_SOUND = 4018; // Discord's answer to a sound it will not play

function makeVoiceReads({ creds, watchState, command, learnNames = (_channels) => {}, deviceRev = (_vs) => 0 }) {
  // Our own account id, for the self check below. Reads the persisted creds
  // (identify wrote it at link time); '' when unknown, which fails open — the
  // refusal is a UX nicety, not a security boundary.
  async function selfUserId() {
    try { const c = await creds(); return c && c.userId ? String(c.userId) : ''; }
    catch { return ''; }
  }

  // Enumerate the user's guilds and their channels, capped: the voice channels
  // (id/name/guild/guildId) and, per guild, its text channels. Shared by the editor
  // picker (listVoiceChannels), the widget roster (voiceRoster) and the SDK's
  // discordChannels catalog (channelCatalog). One GET_CHANNELS per guild answers
  // both lists, six guilds at a time. Best-effort: a guild we can't read is skipped.
  //
  // guildId rides along with the name because the widget's Channels tab remembers
  // which servers the user collapsed, and it has to remember them by something
  // that survives a rename — and that tells two servers with the same name apart.
  // With `includeActive`, the server holding the voice channel the user is in is
  // listed too when the first 30 guilds or the cap left it out, so the widget and the
  // pickers can show where the user is talking.
  async function enumGuildChannels(cap, { includeActive = false } = {}) {
    const g = await command('GET_GUILDS');
    const all = Array.isArray(g?.guilds) ? g.guilds : [];
    const guilds = all.slice(0, 30);
    const voice = [];
    const servers = [];
    const add = (read, room) => {
      voice.push(...read.voice.slice(0, room));
      if (isSnowflake(String(read.guild.id || ''))) servers.push({ guild: read.guild, text: read.text });
    };
    const BATCH = 6;
    for (let i = 0; i < guilds.length && voice.length < cap; i += BATCH) {
      for (const read of await Promise.all(guilds.slice(i, i + BATCH).map(readGuild))) {
        if (voice.length >= cap) break;
        if (read) add(read, cap - voice.length);
      }
    }
    const active = includeActive ? await activeVoice(all) : null;
    if (active && !voice.some((c) => c.id === active.channelId)) {
      const read = await readGuild(active.guild);
      const listed = servers.some((s) => String(s.guild.id) === String(active.guild.id));
      if (read && listed) voice.push(...read.voice.filter((c) => !voice.some((v) => v.id === c.id)));
      else if (read) add(read, Infinity);
    }
    return { voice, servers };
  }

  // One guild's voice channels and its text channels; null when it cannot be read.
  async function readGuild(guild) {
    try {
      const ch = await command('GET_CHANNELS', { guild_id: guild.id });
      const chans = Array.isArray(ch?.channels) ? ch.channels : [];
      learnNames(chans);
      const voice = [];
      const text = [];
      for (const c of chans) {
        if (c.type === GUILD_VOICE) {
          voice.push({ id: String(c.id), name: c.name || '', guild: guild.name || '', guildId: String(guild.id || '') });
        } else if (Object.hasOwn(TEXT_KINDS, c.type) && typeof c.type === 'number' && text.length < MAX_TEXT_PER_GUILD && isSnowflake(String(c.id))) {
          text.push({ id: String(c.id), name: c.name || '', type: TEXT_KINDS[c.type] });
        }
      }
      return { guild, voice, text };
    } catch { return null; /* skip unreadable guild */ }
  }

  // The voice channel the user is in and its server; null in a DM or group call, or in none.
  async function activeVoice(guilds) {
    try {
      const ch = await command('GET_SELECTED_VOICE_CHANNEL');
      const id = ch?.guild_id ? String(ch.guild_id) : '';
      const guild = id && guilds.find((gu) => String(gu.id) === id);
      return guild ? { guild, channelId: String(ch.id || '') } : null;
    } catch { return null; }
  }

  async function enumVoiceChannels(cap, opts) {
    return (await enumGuildChannels(cap, opts)).voice;
  }

  // Server icons, kept for GUILD_ICON_TTL_MS: GET_GUILDS names the servers but has
  // no icon, so each one costs a GET_GUILD. Read in small parallel batches, and a
  // server whose read fails keeps the icon it had (or none).
  const guildIcons = new Map();   // guild id -> { url, at }
  async function iconsFor(guilds) {
    const now = Date.now();
    const stale = guilds.filter((g) => {
      const known = guildIcons.get(String(g.id));
      return !known || now - known.at > GUILD_ICON_TTL_MS;
    });
    const BATCH = 6;
    for (let i = 0; i < stale.length; i += BATCH) {
      await Promise.all(stale.slice(i, i + BATCH).map(async (g) => {
        const id = String(g.id);
        let url = guildIconUrl({ id, icon: g.icon, icon_url: g.icon_url });
        if (!url) {
          try { url = guildIconUrl({ ...(await command('GET_GUILD', { guild_id: id })), id }); }  // the asked id wins
          catch { url = guildIcons.get(id)?.url || ''; }
        }
        guildIcons.set(id, { url, at: now });
      }));
    }
    for (const id of guildIcons.keys()) {
      if (!guilds.some((g) => String(g.id) === id)) guildIcons.delete(id);
    }
    return (id) => guildIcons.get(String(id))?.url || '';
  }

  // The SDK's discordChannels catalog: every voice channel, and the servers in
  // Discord's order, each with its icon and its text channels. A text channel's id
  // is what discordOpenChat opens. Degrades to empty lists when Discord is offline.
  async function channelCatalog() {
    try {
      const { voice, servers } = await enumGuildChannels(300, { includeActive: true });
      const icon = await iconsFor(servers.map((s) => s.guild));
      const guilds = servers.map(({ guild, text }) => ({
        id: String(guild.id), name: guild.name || '', icon: icon(guild.id), text,
      }));
      return { channels: voice, guilds };
    } catch { return { channels: [], guilds: [] }; }
  }

  // Voice channels across the user's guilds, for the editor picker. Degrades to []
  // so an offline Discord falls back to a typed channel-id field.
  async function listVoiceChannels() {
    try { return await enumVoiceChannels(300, { includeActive: true }); } catch { return []; }
  }

  // Live roster for the widget's Channels tab: who is currently connected in each
  // voice channel. GET_CHANNELS only lists the channels, so we GET_CHANNEL each one
  // to read its voice_states. Capped (a user with many channels can't fan out into
  // hundreds of calls) and read in bounded-parallel batches to stay responsive
  // without flooding the pipe. Client-safe (display name + mute/deaf only, via
  // channelMembers — no tokens/avatars). Degrades to { ok:false } like voiceState().
  async function voiceRoster(cap = 40) {
    try {
      const chans = await enumVoiceChannels(cap);
      const channels = [];
      const BATCH = 6;
      for (let i = 0; i < chans.length; i += BATCH) {
        const filled = await Promise.all(chans.slice(i, i + BATCH).map(async (vc) => {
          try {
            const full = await command('GET_CHANNEL', { channel_id: vc.id });
            return { id: vc.id, name: vc.name, guild: vc.guild, guildId: vc.guildId, members: channelMembers(full) };
          } catch { return { id: vc.id, name: vc.name, guild: vc.guild, guildId: vc.guildId, members: [] }; }
        }));
        for (const r of filled) channels.push(r);
      }
      return { ok: true, channels };
    } catch (e) {
      const msg = (e && e.message) || 'discord_failed';
      return { ok: false, error: msg === 'not_connected' ? 'not_connected' : msg };
    }
  }

  // ── Soundboard (UNDOCUMENTED RPC: GET_SOUNDBOARD_SOUNDS / PLAY_SOUNDBOARD_SOUND) ─
  // The Discord desktop client drives its soundboard over these two RPC commands,
  // but Discord does not document them — so they're best-effort: a client update
  // could change or drop them, and both degrade to []/{ok:false} like the rest of
  // the provider. Playing a sound targets the voice channel the user is CURRENTLY
  // in (the same effect as clicking the sound in Discord's own soundboard panel);
  // it needs no extra scope beyond the voice ones already granted.
  //
  // The channel the user is currently connected to (guild voice channel), read on
  // demand so a soundboard play lands in the right place. Uses the watch's learned
  // id when live (covers DM/group calls), else asks Discord directly. null = none.
  async function currentChannelId() {
    if (watchState.currentVoiceChannelId) return watchState.currentVoiceChannelId;
    try { const ch = await command('GET_SELECTED_VOICE_CHANNEL'); return (ch && ch.id) ? String(ch.id) : null; }
    catch { return null; }
  }

  // The user's usable soundboard sounds (guild + built-in), for the editor picker.
  // Client-safe: id + origin-guild id + name + a "Server" label only (no tokens,
  // no audio). Degrades to [] so an offline Discord leaves the picker empty rather
  // than erroring. Capped so a user in many servers can't bloat the response.
  async function listSoundboardSounds(cap = 500) {
    try {
      const data = await command('GET_SOUNDBOARD_SOUNDS');
      const raw = Array.isArray(data) ? data : (data && Array.isArray(data.sounds) ? data.sounds : []);
      const sounds = [];
      for (const s of raw) { const n = normSound(s); if (n) sounds.push(n); if (sounds.length >= cap) break; }
      // Best-effort guild names so the picker can label "Server › Sound".
      const names = {};
      try {
        const g = await command('GET_GUILDS');
        const guilds = (g && Array.isArray(g.guilds)) ? g.guilds : [];
        for (const gu of guilds) if (gu && gu.id) names[String(gu.id)] = gu.name || '';
      } catch { /* labels are optional */ }
      return sounds.map((s) => ({ id: s.id, guildId: s.guildId, name: s.name, guild: names[s.guildId] || '' }));
    } catch { return []; }
  }

  // Play a soundboard sound into the user's current voice channel. sound_id is
  // required; guild_id (the sound's origin server) is sent when known so Discord
  // can locate a guild sound; channel_id pins the target channel (mirrors what the
  // desktop client sends, and sidesteps an "Invalid Sound" when both are set).
  async function playSoundboard(ref) {
    const { soundId, guildId } = parseSoundRef(ref);
    if (!isSoundId(soundId)) return { ok: false, error: 'bad_sound' };
    // Discord lists its default sounds with no guild, and plays one sent without a guild as 4018 Invalid Sound.
    const payload = { sound_id: soundId, guild_id: isSnowflake(guildId) ? guildId : DEFAULT_SOUND_GUILD };
    const chId = await currentChannelId();
    if (chId) payload.channel_id = chId;
    try {
      await command('PLAY_SOUNDBOARD_SOUND', payload);
    } catch (e) {
      // Refused (another server's sound without Nitro, or one this account cannot use here): named, so the
      // widget can say why instead of only flashing red.
      if (e && e.code === RPC_INVALID_SOUND) return { ok: false, error: 'sound_refused' };
      throw e;
    }
    return { ok: true };
  }

  // Current voice state for the dashboard widget: self mute/deaf, voice mode,
  // input/output volumes, the audio-processing toggles, and the voice channel the
  // user is in (or null). Client-safe (no tokens/devices). Best-effort — a closed
  // Discord or a missing token degrades to { ok:false } so the widget shows the
  // "not linked" / offline state instead of erroring.
  async function voiceState() {
    try {
      const vs = await command('GET_VOICE_SETTINGS');
      // Which of the people in the list is YOU. Discord has no per-user setting
      // for your own account (your levels are discordInputVol/OutputVol), so the
      // widget needs this to leave your own row alone rather than offering a
      // slider that answers `self_not_supported`. Your own id, on your own
      // dashboard, next to your own name — nothing is revealed that the list
      // does not already show.
      const selfId = await selfUserId();
      let channel = null;
      let members = [];
      try {
        let ch = await command('GET_SELECTED_VOICE_CHANNEL');
        // GET_SELECTED_VOICE_CHANNEL only reports GUILD voice channels — it returns
        // null for DM/group CALLS. When a VOICE_CHANNEL_SELECT event told us the
        // current channel (e.g. a DM call joined while watching), read it directly.
        if ((!ch || !ch.id) && watchState.currentVoiceChannelId) {
          try { ch = await command('GET_CHANNEL', { channel_id: watchState.currentVoiceChannelId }); }
          catch { /* channel not readable — leave as not-in-a-channel */ }
        }
        if (ch && ch.id) {
          channel = { id: String(ch.id), name: ch.name || '' };
          members = channelMembers(ch);
        }
      } catch (e) {
        // A genuine RPC error (not just "not in a channel") — surface it so a scope/
        // permission problem is diagnosable instead of silently looking idle.
        console.warn('[discord] voice-channel read failed:', (e && e.message) || e);
      }
      const vol = (side) => (vs && vs[side] && Number.isFinite(vs[side].volume) ? Math.round(vs[side].volume) : null);
      return {
        ok: true, connected: true,
        // Your own camera and screen share: null until Discord has said (rpc-watch.js).
        camera: watchState.camera ?? null, screen: watchState.screen ?? null,
        mute: !!(vs && vs.mute), deaf: !!(vs && vs.deaf),
        mode: (vs && vs.mode && vs.mode.type) || '',
        inputVolume: vol('input'), outputVolume: vol('output'),
        features: {
          noise_suppression: !!(vs && vs.noise_suppression),
          echo_cancellation: !!(vs && vs.echo_cancellation),
          automatic_gain_control: !!(vs && vs.automatic_gain_control),
          qos: !!(vs && vs.qos),
        },
        channel, members, selfId, deviceRev: deviceRev(vs),
      };
    } catch (e) {
      const msg = (e && e.message) || 'discord_failed';
      return { ok: false, error: msg === 'not_connected' ? 'not_connected' : msg };
    }
  }


  return {
    selfUserId, listVoiceChannels, channelCatalog, voiceRoster, currentChannelId, listSoundboardSounds,
    playSoundboard, voiceState,
  };
}

module.exports = { makeVoiceReads };

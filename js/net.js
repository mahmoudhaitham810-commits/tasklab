// ============================================================
//  net.js: connecting friends without a server of our own
//
//  Trystero uses free public Nostr relays only to introduce browsers to each
//  other (signaling). After that, all data, voice and video go directly
//  between browsers over WebRTC, encrypted. No servers to run or pay for.
//
// ============================================================
import { joinRoom } from './vendor/trystero.js';
import { APP_ID } from './config.js';

// optional: ?relay=wss://... to use your own relay instead of the public ones
function relayConfig() {
  const relays = new URLSearchParams(location.search).getAll('relay');
  return relays.length ? { relayConfig: { urls: relays, redundancy: relays.length } } : {};
}

// A small side room used by the friends system (inboxes and friend-to-friend
// links). It uses throwaway peer ids, so several tabs never clash.
export function openRoom(roomId, password) {
  return joinRoom({ appId: APP_ID, ...relayConfig(), password, identity: 'none' }, roomId);
}

export async function connect({ roomId, password, testMode }) {
  const room = joinRoom(
    {
      appId: APP_ID,
      ...relayConfig(),
      password,                                   // encrypts the signaling, so only people with the link can join
      ...(testMode ? { identity: 'none' } : {}),  // separate identities per tab when testing on one machine
    },
    roomId
  );

  // ---- per-user state (each person writes only their own slot)
  const profile = room.makeUserState('profile', null, { maxBytes: 24000 }); // name, colour, photo
  const pos     = room.makeUserState('pos', null);                          // position in the apartment
  const tasks   = room.makeUserState('tasks', [], { maxBytes: 16000 });     // their task list
  const react   = room.makeUserState('react', null);                        // reaction game result
  const door    = room.makeUserState('door', null);                         // { in, at }: let in yet? (room size limit)
  const score   = room.makeUserState('score', null, { maxBytes: 3000 });    // { wk, pts, top }: weekly points (score.js)

  // ---- shared state for the whole room
  const meta  = room.makeState('meta', null);   // apartment name and owner
  const timer = room.makeState('timer', null);  // pomodoro
  const music = room.makeState('music', null);  // what is playing
  const xo    = room.makeState('xo', null);     // tic-tac-toe
  const reactGame = room.makeState('reactGame', null); // reaction game
  const share = room.makeState('share', null);  // who is sharing their screen right now

  // ---- one-off messages, nothing to keep
  const chat = room.makeAction('chat');
  const screen = room.makeAction('screen');  // "send me your screen" / "stop sending"
  const shot = room.makeAction('shot');      // small preview picture of a shared screen

  const self = await room.getSelf();
  return { room, self, profile, pos, tasks, react, door, score, meta, timer, music, xo, reactGame, share, chat, screen, shot };
}

// invite link: room id + password + apartment name. Anyone with the link can join.
export function makeInviteLink({ roomId, password, name }) {
  const u = new URL(location.href);
  u.search = ''; // drop ?test and friends
  u.hash = `join=${encodeURIComponent(roomId)}.${encodeURIComponent(password)}&n=${encodeURIComponent(name || '')}`;
  return u.toString();
}

export function parseInvite(text) {
  const s = (text || '').trim();
  const m = s.match(/join=([^.&#]+)\.([^&#]+)(?:&n=([^&#]*))?/);
  if (!m) return null;
  return { roomId: decodeURIComponent(m[1]), password: decodeURIComponent(m[2]), name: decodeURIComponent(m[3] || '') };
}

export function randomId(n = 12) {
  const a = 'abcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return [...bytes].map(b => a[b % a.length]).join('');
}

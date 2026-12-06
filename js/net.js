// ============================================================
//  net.js — الاتصال بين الأصحاب من غير أي سيرفر
//
//  الفكرة: بنستخدم مكتبة Trystero. هي بتستخدم سيرفرات Nostr عامة ومجانية
//  بس عشان "تعرّف" المتصفحات على بعض (signaling). بعد كده كل الكلام والصوت
//  والصورة بيروحوا مباشرة من متصفحك لمتصفح صاحبك (WebRTC peer-to-peer)
//  ومتشفرين. يعني: صفر سيرفرات، صفر اشتراكات.
// ============================================================
import { joinRoom } from './vendor/trystero.js';
import { APP_ID } from './config.js';

export async function connect({ roomId, password, testMode }) {
  // اختياري: ?relay=wss://... عشان تستخدم relay خاص بيكم بدل العامة
  const relays = new URLSearchParams(location.search).getAll('relay');
  const room = joinRoom(
    {
      appId: APP_ID,
      ...(relays.length ? { relayConfig: { urls: relays, redundancy: relays.length } } : {}),
      password,                                   // الباسورد بيشفّر التعارف، فمحدش من برة يقدر يدخل
      ...(testMode ? { identity: 'none' } : {}),  // للتجربة على نفس الجهاز بتابتين
    },
    roomId
  );

  // ---- state لكل شخص (كل واحد بيكتب في الخانة بتاعته بس)
  const profile = room.makeUserState('profile', null, { maxBytes: 24000 }); // اسم، لون، صورة
  const pos     = room.makeUserState('pos', null);                          // مكانه في الشقة
  const tasks   = room.makeUserState('tasks', [], { maxBytes: 16000 });     // التاسكات بتاعته
  const react   = room.makeUserState('react', null);                        // نتيجته في لعبة السرعة

  // ---- state مشتركة للأوضة كلها
  const meta  = room.makeState('meta', null);   // اسم الشقة وصاحبها
  const timer = room.makeState('timer', null);  // البومودورو
  const music = room.makeState('music', null);  // الأغنية الشغالة
  const xo    = room.makeState('xo', null);     // لعبة XO
  const reactGame = room.makeState('reactGame', null); // لعبة السرعة

  // ---- رسايل لحظية (مش محتاجين نحفظها)
  const chat = room.makeAction('chat');

  const self = await room.getSelf();
  return { room, self, profile, pos, tasks, react, meta, timer, music, xo, reactGame, chat };
}

// لينك الدعوة: فيه اسم الأوضة + الباسورد + اسم الشقة. اللي معاه اللينك يقدر يدخل.
export function makeInviteLink({ roomId, password, name }) {
  const u = new URL(location.href);
  u.search = ''; // نشيل ?test وغيره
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

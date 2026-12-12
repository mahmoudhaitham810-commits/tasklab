// ============================================================
//  analytics.js: tells the 7EdTech Admin dashboard who is using the app
//
//  The app itself is peer-to-peer and has no server, so nothing would know
//  how many people opened it or which apartments exist. This module writes a
//  few small records to a free Firebase Realtime Database:
//
//    users/<uid>            name, photo, first/last visit, number of visits
//    presence/<uid>         who has the app open right now, and where
//                           (removed by Firebase itself when the tab closes)
//    rooms/<roomId>         apartment name, who made it, when, visit count
//    events/<auto id>       a short activity log: opened / joined / created
//    days/<yyyy-mm-dd>      daily counters for the dashboard chart
//
//  Only the admin can read any of it (see admin/rules.json). Room passwords,
//  chat, tasks, voice and video never go there: those stay peer-to-peer.
//
//  Everything here is best-effort: if Firebase is not configured, blocked, or
//  offline, the app works exactly the same.
// ============================================================
import { FIREBASE } from './config.js';

const params = new URLSearchParams(location.search);
// ?emu=127.0.0.1 points at the local Firebase emulators (used for testing)
const EMU = params.get('emu');
const ENABLED = !!(EMU || FIREBASE?.databaseURL) && !(params.has('test') && !EMU) && !params.has('notrack');

const cleanStr = (s, n = 40) => String(s ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, n);
// the day in Cairo time, so "today" on the dashboard matches the admin's clock
export const dayKey = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(t);

function deviceName() {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iPhone' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'جهاز';
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung'
    : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return `${os} ${br}`.trim();
}

export function createAnalytics({ getProfile, friendId }) {
  let fb = null, db = null, uid = null;
  let place = null;        // { roomId, name } while inside an apartment
  const since = Date.now();
  const queue = [];        // calls made before Firebase finished loading

  const ready = !ENABLED ? Promise.resolve(false) : (async () => {
    fb = await import('./vendor/firebase.js');
    const app = fb.initializeApp(EMU ? { apiKey: 'demo-key', projectId: 'demo-7edtech', databaseURL: `http://${EMU}:9000?ns=demo-7edtech` } : FIREBASE, 'tracker');
    const auth = fb.getAuth(app);
    db = fb.getDatabase(app);
    if (EMU) { fb.connectAuthEmulator(auth, `http://${EMU}:9099`, { disableWarnings: true }); fb.connectDatabaseEmulator(db, EMU, 9000); }
    // an anonymous account: no sign-up, it only gives this browser a stable id
    uid = (await fb.signInAnonymously(auth)).user.uid;
    return true;
  })().catch(err => { console.info('[analytics] off:', err?.code || err?.message || err); return false; });

  const run = fn => ready.then(ok => ok && fn()).catch(err => console.info('[analytics]', err?.code || err?.message || err));
  const r = path => fb.ref(db, path);
  const ts = () => fb.serverTimestamp();
  const myName = () => cleanStr(getProfile()?.name) || 'زائر جديد';

  function event(t, extra = {}) {
    return fb.set(fb.push(r('events')), { uid, name: myName(), t, at: ts(), ...extra });
  }

  function presence() {
    const p = { name: myName(), at: ts(), since };
    if (place) { p.room = place.roomId; p.roomName = cleanStr(place.name) || 'شقة'; }
    return fb.set(r('presence/' + uid), p);
  }

  async function saveUser({ visit = false } = {}) {
    const prof = getProfile() || {};
    const u = { name: myName(), last: ts(), device: deviceName() };
    if (friendId) u.friendId = friendId;
    if (prof.color) u.color = cleanStr(prof.color, 12);
    if (typeof prof.avatar === 'string' && prof.avatar.length <= 12000) u.avatar = prof.avatar;
    if (visit) {
      u.visits = fb.increment(1);
      const first = await fb.get(r(`users/${uid}/first`));
      if (!first.exists()) {
        u.first = Date.now();
        await fb.set(r(`days/${dayKey()}/newUsers/${uid}`), true).catch(() => {});
      }
    }
    return fb.update(r('users/' + uid), u);
  }

  // ---- page opened
  run(async () => {
    // keep "online now" honest: Firebase deletes our presence when the
    // connection drops, and we write it again whenever we reconnect
    fb.onValue(r('.info/connected'), snap => {
      if (snap.val() !== true) return;
      fb.onDisconnect(r('presence/' + uid)).remove().then(presence).catch(() => {});
    });
    await saveUser({ visit: true });
    const day = dayKey();
    await Promise.all([
      fb.set(r(`days/${day}/users/${uid}`), true),
      fb.set(r(`days/${day}/visits`), fb.increment(1)),
      event('open'),
    ]);
  });

  return {
    ready,
    get uid() { return uid; },
    // entered an apartment (isNew = they just created it)
    enterRoom({ roomId, name, isNew }) {
      place = { roomId, name };
      run(async () => {
        const roomName = cleanStr(name) || 'شقة';
        const room = { name: roomName, last: ts(), visits: fb.increment(1) };
        if (isNew) Object.assign(room, { created: ts(), by: uid, byName: myName() });
        await fb.update(r('rooms/' + roomId), room);
        const mem = await fb.get(r(`rooms/${roomId}/members/${uid}/visits`));
        await Promise.all([
          fb.set(r(`rooms/${roomId}/members/${uid}`), { name: myName(), last: ts(), visits: (mem.val() || 0) + 1 }),
          fb.set(r(`days/${dayKey()}/rooms/${roomId}`), true),
          presence(),
          event(isNew ? 'create' : 'join', { room: roomId, roomName }),
        ]);
      });
    },
    // the apartment got a (new) name from its owner
    roomRenamed(name) {
      if (!place || cleanStr(name) === cleanStr(place.name)) return;
      place.name = name;
      run(() => Promise.all([fb.set(r(`rooms/${place.roomId}/name`), cleanStr(name) || 'شقة'), presence()]));
    },
    // name or photo changed in settings / lobby
    profileChanged() { run(() => Promise.all([saveUser(), presence()])); },
  };
}

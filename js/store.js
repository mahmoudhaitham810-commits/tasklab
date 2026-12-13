// ============================================================
//  store.js: what we keep on this device (localStorage)
// ============================================================
const KEY = 'tasklab:';

function load(k, def) {
  try { const v = localStorage.getItem(KEY + k); return v ? JSON.parse(v) : def; } catch { return def; }
}
function save(k, v) { localStorage.setItem(KEY + k, JSON.stringify(v)); }

// settings: one object, saved whenever a value changes
const DEFAULT_SETTINGS = {
  sound: true,          // notification sounds
  notify: true,         // browser notifications
  hearMode: 'room',     // 'room' = only hear people in the same room | 'all' = hear everyone
  musicVolume: 50,
  musicOn: true,        // music on or off (just for you)
  ytKey: '',            // optional YouTube API key for in-app search
  quality: 'auto',       // graphics: 'auto' (light on phones, high on computers) | 'high' | 'low'
  dhikr: true,          // dhikr reminder every 5 minutes (deen.js)
  prayer: true,         // adhan, dua and prayer break at prayer times
  adhanSound: true,     // play the adhan audio (the text still shows when off)
  prayerCity: 'cairo',  // a key of CITIES in deen.js, or 'gps'
  prayerGps: null,      // { lat, lng } rounded, when prayerCity is 'gps'
};
// merge saved values over the defaults, so settings saved by an older version still get new keys
export const settings = new Proxy({ ...DEFAULT_SETTINGS, ...load('settings', {}) }, {
  set(t, k, v) { t[k] = v; save('settings', t); return true; },
});

export const profileStore = {
  get: () => load('profile', null),
  set: p => save('profile', p),
};

// recently opened apartments, one click to go back
export const recentRooms = {
  list: () => load('recent', []),
  add(r) {
    const list = load('recent', []).filter(x => x.roomId !== r.roomId);
    list.unshift({ ...r, at: Date.now() });
    save('recent', list.slice(0, 30));
  },
  remove(roomId) { save('recent', load('recent', []).filter(x => x.roomId !== roomId)); },
};

// your own tasks are kept locally too, so they survive everyone leaving
export const taskStore = {
  get: roomId => load('tasks:' + roomId, []),
  set: (roomId, t) => save('tasks:' + roomId, t),
};

// ---- friends
// Your friend ID is made once on this device and never changes (unless you
// import a backup from another device). It is not a secret: you share it so
// people can send you a request.
const ID_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L to avoid typos
export const FRIEND_ID_RE = /^7ED-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/;
const newFriendId = () => '7ED-' + [...crypto.getRandomValues(new Uint8Array(6))].map(b => ID_ALPHABET[b % ID_ALPHABET.length]).join('');

export const friendStore = {
  myId() {
    let id = load('me', null)?.id;
    if (!FRIEND_ID_RE.test(id || '')) { id = newFriendId(); save('me', { id }); }
    return id;
  },
  setMyId: id => save('me', { id }),
  friends: () => load('friends', []).filter(f => f && FRIEND_ID_RE.test(f.id) && typeof f.key === 'string'),
  saveFriends: l => save('friends', l),
  requests: () => load('requests', []).filter(r => r && FRIEND_ID_RE.test(r.id) && typeof r.key === 'string'),
  saveRequests: l => save('requests', l),
  declined: () => load('declined', []),
  saveDeclined: l => save('declined', l.slice(-100)),
};

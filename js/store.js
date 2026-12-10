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
  quality: 'high',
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

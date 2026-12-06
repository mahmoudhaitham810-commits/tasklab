// ============================================================
//  store.js — الحاجات اللي بنحفظها على جهازك (localStorage)
// ============================================================
const KEY = 'tasklab:';

function load(k, def) {
  try { const v = localStorage.getItem(KEY + k); return v ? JSON.parse(v) : def; } catch { return def; }
}
function save(k, v) { localStorage.setItem(KEY + k, JSON.stringify(v)); }

// الإعدادات: object واحد بيتحفظ لوحده كل ما يتغير
const DEFAULT_SETTINGS = {
  sound: true,          // أصوات الإشعارات
  notify: true,         // إشعارات المتصفح
  hearMode: 'room',     // 'room' = تسمع اللي معاك في نفس الأوضة بس | 'all' = تسمع الكل
  musicVolume: 50,
  musicOn: true,        // تسمع المزيكا ولا لأ (ليك إنت بس)
  ytKey: '',            // اختياري: مفتاح YouTube API للبحث جوه التطبيق
  quality: 'high',
};
// بندمج المحفوظ مع الافتراضي: لو نسخة قديمة كانت حافظة إعدادات ناقصة، الناقص ياخد القيمة الافتراضية
export const settings = new Proxy({ ...DEFAULT_SETTINGS, ...load('settings', {}) }, {
  set(t, k, v) { t[k] = v; save('settings', t); return true; },
});

export const profileStore = {
  get: () => load('profile', null),
  set: p => save('profile', p),
};

// آخر شقق دخلتها عشان ترجعلها بضغطة
export const recentRooms = {
  list: () => load('recent', []),
  add(r) {
    const list = load('recent', []).filter(x => x.roomId !== r.roomId);
    list.unshift({ ...r, at: Date.now() });
    save('recent', list.slice(0, 30));
  },
  remove(roomId) { save('recent', load('recent', []).filter(x => x.roomId !== roomId)); },
};

// التاسكات بتاعتك بتتحفظ عندك كمان، عشان لو الكل قفل ترجع تلاقيها
export const taskStore = {
  get: roomId => load('tasks:' + roomId, []),
  set: (roomId, t) => save('tasks:' + roomId, t),
};

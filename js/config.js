// ============================================================
//  config.js: constants and the whole floor plan in one place.
//  Adding a room, a piece of furniture or a seat? This is the file.
//
//  Coordinates are 2D pixels (x to the right, y down).
//  The 3D scene maps them at 60 px = 1 m, with y becoming z.
//  The house is 2400x1600 px, roughly 40x27 m.
// ============================================================

// never change appId: existing invite links depend on it
export const APP_ID = 'tasklab-study-apartment-v1';

// Most people in one apartment. Everyone is linked to everyone (no server in the
// middle), so each extra person adds voice/video links for all the others.
export const MAX_PEOPLE = (() => {
  const q = new URLSearchParams(location.search), n = Number(q.get('max'));
  return q.has('test') && n >= 2 ? n : 8; // ?test&max=3 tries the limit with fewer browsers
})();
export const APP_NAME = '7EdTech Lab';

// Firebase project used only for the 7EdTech Admin dashboard (visits, rooms,
// who is online). Leave databaseURL empty to turn tracking off completely.
// These values are not secrets: access is controlled by admin/rules.json.
export const FIREBASE = {
  apiKey: 'AIzaSyA7B0M-wjTIVJGYcRpW7oUInwpMGAtrgz0',
  authDomain: 'edtech-lab-ae623.firebaseapp.com',
  databaseURL: 'https://edtech-lab-ae623-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'edtech-lab-ae623',
  appId: '1:547885011351:web:2cf1e5fda1f0c52de5f4d2',
};

export const WORLD = { w: 2400, h: 1600 };
export const PX_PER_M = 60;
export const WALL_H = 3.0; // wall and ceiling height in meters

export const ROOMS = [
  { id: 'study',   name: 'أوضة المذاكرة', emoji: '📚', x: 0,    y: 0,   w: 900,  h: 720, floor: 'walnut' },
  { id: 'living',  name: 'الليفينج',      emoji: '🛋️', x: 900,  y: 0,   w: 800,  h: 720, floor: 'lightwood' },
  { id: 'kitchen', name: 'المطبخ والسفرة', emoji: '🍽️', x: 1700, y: 0,   w: 700,  h: 720, floor: 'kitchen' },
  { id: 'hall',    name: 'الطرقة',        emoji: '🚪', x: 0,    y: 720, w: 2400, h: 180, floor: 'darkwood' },
  { id: 'break',   name: 'أوضة البريك',   emoji: '🎮', x: 0,    y: 900, w: 800,  h: 700, floor: 'checker' },
  { id: 'bed',     name: 'أوضة النوم',    emoji: '😴', x: 800,  y: 900, w: 700,  h: 700, floor: 'carpet' },
  { id: 'bath',    name: 'الحمام',        emoji: '🚿', x: 1500, y: 900, w: 400,  h: 700, floor: 'tiles' },
  { id: 'bed2',    name: 'أوضة النوم 2',  emoji: '🛏️', x: 1900, y: 900, w: 500,  h: 700, floor: 'carpet2' },
];

// ---------- walls ----------
// horizontal/vertical walls with gaps for doors. doors = [[from, to], ...]
const T = 16;
function hWall(y, x0, x1, doors = []) {
  const out = []; let x = x0;
  for (const [a, b] of doors) { if (a > x) out.push({ x, y: y - T / 2, w: a - x, h: T }); x = b; }
  if (x < x1) out.push({ x, y: y - T / 2, w: x1 - x, h: T });
  return out;
}
function vWall(x, y0, y1, doors = []) {
  const out = []; let y = y0;
  for (const [a, b] of doors) { if (a > y) out.push({ x: x - T / 2, y, w: T, h: a - y }); y = b; }
  if (y < y1) out.push({ x: x - T / 2, y, w: T, h: y1 - y });
  return out;
}
export const WALLS = [
  { x: 0, y: 0, w: 2400, h: T }, { x: 0, y: 1600 - T, w: 2400, h: T },
  { x: 0, y: 0, w: T, h: 1600 }, { x: 2400 - T, y: 0, w: T, h: 1600 },
  // the empty gap at 900 splits the wall where the study ends, so the study camera can hide its own part
  ...hWall(720, T, 2400 - T, [[375, 525], [900, 900], [1225, 1375], [1975, 2125]]),
  ...hWall(900, T, 2400 - T, [[325, 475], [1075, 1225], [1625, 1775], [2075, 2225]]),
  ...vWall(900, T, 712, [[280, 430]]),
  ...vWall(1700, T, 712, [[220, 520]]),          // kitchen is open to the living room
  ...vWall(800, 908, 1600 - T), ...vWall(1500, 908, 1600 - T), ...vWall(1900, 908, 1600 - T),
];

// ---------- furniture ----------
// seats: where you can sit. face: n/s/e/w. pose: sit or lie. exit: where you stand up.
const seat = (x, y, face, exit, pose = 'sit') => ({ x, y, face, pose, exit });
const bed = (x, y, color) => ({ type: 'bed', x, y, w: 110, h: 140, solid: true, color, label: 'السرير',
  seats: [seat(x + 55, y + 132, 's', { x: x + 55, y: y + 180 }, 'lie')] });
// A study desk with chairs on one side. side = where the chairs are (n/s/e/w);
// the person faces the desk. acts[i] = what seat i does there: type (laptop), write or read.
const FACING = { n: 's', s: 'n', e: 'w', w: 'e' };
const studyDesk = (x, y, w, h, side, acts) => {
  const n = acts.length, along = side === 'n' || side === 's';
  const seats = acts.map((act, i) => {
    const t = (i + 0.5) / n;
    let sx, sy, ex, ey;
    if (along) { sx = ex = x + w * t; sy = side === 'n' ? y - 30 : y + h + 30; ey = side === 'n' ? sy - 50 : sy + 58; }
    else { sy = y + h * t; sx = side === 'w' ? x - 24 : x + w + 24; ex = sx; ey = y + h + 34; }
    return { ...seat(sx, sy, FACING[side], { x: ex, y: ey }), act };
  });
  return { type: 'studydesk', x, y, w, h, side, solid: true, hotspot: 'tasks', label: 'مكتب المذاكرة', seats };
};
const plant = (x, y) => ({ type: 'plant', x, y, w: 40, h: 40, solid: true });

export const FURNITURE = [
  // ---- study room: a cozy library. Everyone has a desk and faces the middle of the room,
  // so in the study camera you see each other. Two shared tables seat 3 and 2.
  // One screen on the north wall shows the logo, the shared timer and screen shares.
  // inner wall faces: north y=16, west x=16, east x=892, south y=712
  { type: 'wallpaper', x: 16, y: 16, w: 876, h: 696, doors: { s: [[375, 525]], e: [[280, 430]] } },
  { type: 'bookshelf', x: 30, y: 16, w: 220, h: 40, solid: true },
  { type: 'sharescreen', x: 340, y: 16, w: 220, h: 22, solid: true, hotspot: 'share', label: 'شاشة الأوضة' },
  { type: 'bookshelf', x: 740, y: 16, w: 130, h: 40, solid: true },
  { type: 'stringlights', x: 20, y: 16, w: 300, h: 4 },   // fairy lights on both sides of the screen
  { type: 'stringlights', x: 580, y: 16, w: 300, h: 4 },
  { type: 'window', x: 16, y: 250, w: 4, h: 150 },
  { type: 'window', x: 16, y: 560, w: 4, h: 110 },
  { type: 'rug3', x: 250, y: 150, w: 400, h: 420 },
  studyDesk(76, 150, 48, 96, 'w', ['write']),            // solo desks along the west wall
  studyDesk(76, 400, 48, 96, 'w', ['type']),
  studyDesk(776, 130, 48, 96, 'e', ['read']),            // solo desks along the east wall (door in between)
  studyDesk(776, 470, 48, 96, 'e', ['type']),
  studyDesk(342, 230, 216, 52, 'n', ['type', 'write', 'read']), // shared table for 3, facing the camera
  studyDesk(378, 420, 144, 52, 's', ['write', 'type']),  // shared table for 2, facing the screen
  { type: 'floorlamp', x: 836, y: 630, w: 36, h: 36, solid: true },
  { type: 'floorlamp', x: 24, y: 70, w: 32, h: 32, solid: true },
  plant(836, 66),
  { type: 'beanbag', x: 40, y: 640, w: 60, h: 56, solid: true, color: '#c8875a', label: 'البين باج', seats: [seat(70, 668, 'n', { x: 70, y: 610 })] },
  { type: 'beanbag', x: 130, y: 650, w: 60, h: 56, solid: true, color: '#7f9a6b', label: 'البين باج', seats: [seat(160, 678, 'n', { x: 160, y: 620 })] },
  // ---- living room
  { type: 'rug', x: 1070, y: 150, w: 460, h: 400 },
  { type: 'tv', x: 1150, y: 18, w: 300, h: 30, solid: true, hotspot: 'screen', label: 'الشاشة' },
  { type: 'speaker', x: 1100, y: 20, w: 36, h: 36, solid: true, hotspot: 'screen' },
  { type: 'speaker', x: 1464, y: 20, w: 36, h: 36, solid: true, hotspot: 'screen' },
  { type: 'coffeetable', x: 1220, y: 280, w: 160, h: 60, solid: true },
  { type: 'sofa', x: 1140, y: 430, w: 320, h: 72, solid: true, hotspot: 'screen', label: 'الكنبة',
    seats: [1193, 1300, 1407].map(x => seat(x, 472, 'n', { x, y: 395 })) },
  { type: 'armchair', x: 1580, y: 240, w: 76, h: 84, solid: true, label: 'الفوتيه', seats: [seat(1620, 282, 'w', { x: 1546, y: 282 })] },
  { type: 'armchair', x: 960, y: 100, w: 76, h: 84, solid: true, label: 'الفوتيه', flip: true, seats: [seat(996, 142, 'e', { x: 1070, y: 142 })] },
  plant(930, 650), plant(1640, 650), plant(1640, 30),
  { type: 'lamp', x: 1600, y: 560, w: 44, h: 44, solid: true },
  // ---- kitchen and dining
  { type: 'kitchencounter', x: 1730, y: 18, w: 480, h: 62, solid: true, label: 'المطبخ' },
  { type: 'fridge', x: 2240, y: 18, w: 80, h: 70, solid: true },
  { type: 'island', x: 1880, y: 200, w: 300, h: 70, solid: true, label: 'البار',
    seats: [1940, 2030, 2120].map(x => seat(x, 296, 'n', { x, y: 336 })) },
  { type: 'diningtable', x: 1880, y: 440, w: 300, h: 120, solid: true, label: 'ترابيزة السفرة',
    seats: [...[1930, 2030, 2130].map(x => seat(x, 416, 's', { x, y: 380 })), ...[1930, 2030, 2130].map(x => seat(x, 584, 'n', { x, y: 624 }))] },
  plant(2340, 650), plant(1730, 650),
  // ---- hall
  plant(30, 760), plant(2330, 760), plant(1160, 740),
  // ---- break room
  { type: 'arcade', x: 40, y: 920, w: 64, h: 60, solid: true, hotspot: 'games', label: 'الأركيد', color: '#9b6cf0' },
  { type: 'arcade', x: 124, y: 920, w: 64, h: 60, solid: true, hotspot: 'games', label: 'الأركيد', color: '#2fb8d1' },
  { type: 'arcade', x: 208, y: 920, w: 64, h: 60, solid: true, hotspot: 'games', label: 'الأركيد', color: '#ef6f8e' },
  { type: 'gametable', x: 300, y: 1150, w: 180, h: 100, solid: true, hotspot: 'games', label: 'ترابيزة الألعاب',
    seats: [seat(276, 1200, 'e', { x: 240, y: 1200 }), seat(504, 1200, 'w', { x: 540, y: 1200 })] },
  { type: 'pingpong', x: 500, y: 1360, w: 220, h: 130, solid: true },
  { type: 'counter', x: 560, y: 920, w: 110, h: 44, solid: true },
  { type: 'fridge', x: 690, y: 916, w: 56, h: 56, solid: true },
  { type: 'beanbag', x: 60, y: 1460, w: 60, h: 56, solid: true, color: '#f2a93b', label: 'البين باج', seats: [seat(90, 1490, 'n', { x: 90, y: 1430 })] },
  { type: 'beanbag', x: 170, y: 1480, w: 60, h: 56, solid: true, color: '#ef6f8e', label: 'البين باج', seats: [seat(200, 1510, 'n', { x: 200, y: 1450 })] },
  // ---- bedroom
  bed(840, 960, '#5b8def'), { type: 'nightstand', x: 966, y: 960, w: 42, h: 40, solid: true }, bed(1290, 960, '#ef6f8e'),
  { type: 'rug2', x: 950, y: 1300, w: 340, h: 100 },
  { type: 'wardrobe', x: 1404, y: 1440, w: 76, h: 124, solid: true },
  { type: 'desk', x: 830, y: 1480, w: 240, h: 64, solid: true, label: 'مكتب' },
  // ---- bathroom
  { type: 'sink', x: 1795, y: 918, w: 90, h: 46, solid: true },
  { type: 'bathmat', x: 1600, y: 1250, w: 140, h: 70 },
  { type: 'toilet', x: 1520, y: 1460, w: 50, h: 62, solid: true, label: 'التواليت', seats: [seat(1545, 1490, 's', { x: 1545, y: 1546 })] },
  { type: 'bathtub', x: 1740, y: 1440, w: 140, h: 120, solid: true },
  // ---- bedroom 2
  bed(1960, 960, '#3fbf8f'), { type: 'nightstand', x: 2086, y: 960, w: 42, h: 40, solid: true }, bed(2260, 960, '#f2a93b'),
  { type: 'rug2', x: 2000, y: 1300, w: 300, h: 100 },
  { type: 'wardrobe', x: 1920, y: 1440, w: 76, h: 124, solid: true, flip: true },
  plant(2340, 1540),
  // ---- study room again: the weekly leaderboard (score.js) on the north wall, between the
  // screen and the narrower bookshelf. It is listed last because seat ids are index based,
  // so adding it anywhere earlier would change the ids of every seat after it.
  { type: 'leaderboard', x: 592, y: 16, w: 116, h: 10, solid: true, hotspot: 'tasks', label: 'لوحة أبطال الأسبوع' },
];

// every seat gets a stable id so we know who sits where
export const SEATS = [];
FURNITURE.forEach((f, fi) => (f.seats || []).forEach((s, si) => { s.id = `${f.type}${fi}-${si}`; s.furniture = f; SEATS.push(s); }));

// Where the person sharing their screen stands, next to the screen, facing the room.
// It is not in the screen's seats list, so nobody can "sit" here by clicking the screen:
// you only get here by starting a share. pose null = standing.
export const SHARE_SCREEN = FURNITURE.find(f => f.type === 'sharescreen');
export const SCREEN_CENTER = { x: SHARE_SCREEN.x + SHARE_SCREEN.w / 2, y: SHARE_SCREEN.y + SHARE_SCREEN.h };
export const PRESENTER_SPOT = { id: 'present', x: 600, y: 72, face: 's', pose: null, exit: { x: 600, y: 72 }, furniture: SHARE_SCREEN };
SEATS.push(PRESENTER_SPOT);

export const SPAWN = { x: 1200, y: 810 };

export const HOTSPOT_LABELS = { timer: 'تايمر المذاكرة', tasks: 'التاسكات', screen: 'الشاشة', games: 'الألعاب', share: 'شاشة العرض' };

export const ROOM_STATUS = {
  study: '📚 بيذاكر', living: '🛋️ في الليفينج', kitchen: '🍽️ في المطبخ', hall: '🚶 ماشي',
  break: '☕ في البريك', bed: '😴 بيريّح', bed2: '😴 بيريّح', bath: '🚿 جاي حالاً',
};

export const SHIRT_COLORS = ['#5b8def', '#ef6f8e', '#3fbf8f', '#f2a93b', '#9b6cf0', '#2fb8d1', '#e85d4a', '#6b7a99'];

export const DEFAULT_TIMER = { focus: 25, brk: 5 };

// Animal characters: everyone can pick one. Fur colours live in scene3d.js.
export const ANIMALS = [
  { id: 'bear', name: 'دبدوب' }, { id: 'fox', name: 'تعلب' }, { id: 'raccoon', name: 'راكون' }, { id: 'cat', name: 'قطة' },
  { id: 'bunny', name: 'أرنب' }, { id: 'panda', name: 'باندا' }, { id: 'koala', name: 'كوالا' }, { id: 'frog', name: 'ضفدع' },
];
export const ACCESSORIES = [
  { id: 'none', name: 'ولا حاجة' }, { id: 'glasses', name: 'نضارة' }, { id: 'beanie', name: 'طاقية' }, { id: 'headphones', name: 'سماعة' },
];

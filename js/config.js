// ============================================================
//  config.js — كل الثوابت وشكل البيت في مكان واحد
//  عايز تزود أوضة أو قطعة أثاث أو كرسي؟ ده الملف اللي تعدل فيه.
//
//  الإحداثيات هنا 2D (x يمين، y لتحت) بوحدة "بكسل".
//  الـ 3D بيحوّلها: كل 60 بكسل = 1 متر، و y بتبقى z.
//  البيت كله 2400×1600 بكسل = 40×27 متر تقريباً.
// ============================================================

// appId لازم يفضل زي ما هو عشان الشقق القديمة تفضل شغالة
export const APP_ID = 'tasklab-study-apartment-v1';
export const APP_NAME = '7EdTech Lab';

export const WORLD = { w: 2400, h: 1600 };
export const PX_PER_M = 60;
export const WALL_H = 3.0; // ارتفاع الحيطان والسقف بالمتر

export const ROOMS = [
  { id: 'study',   name: 'أوضة المذاكرة', emoji: '📚', x: 0,    y: 0,   w: 900,  h: 720, floor: 'wood' },
  { id: 'living',  name: 'الليفينج',      emoji: '🛋️', x: 900,  y: 0,   w: 800,  h: 720, floor: 'lightwood' },
  { id: 'kitchen', name: 'المطبخ والسفرة', emoji: '🍽️', x: 1700, y: 0,   w: 700,  h: 720, floor: 'kitchen' },
  { id: 'hall',    name: 'الطرقة',        emoji: '🚪', x: 0,    y: 720, w: 2400, h: 180, floor: 'darkwood' },
  { id: 'break',   name: 'أوضة البريك',   emoji: '🎮', x: 0,    y: 900, w: 800,  h: 700, floor: 'checker' },
  { id: 'bed',     name: 'أوضة النوم',    emoji: '😴', x: 800,  y: 900, w: 700,  h: 700, floor: 'carpet' },
  { id: 'bath',    name: 'الحمام',        emoji: '🚿', x: 1500, y: 900, w: 400,  h: 700, floor: 'tiles' },
  { id: 'bed2',    name: 'أوضة النوم 2',  emoji: '🛏️', x: 1900, y: 900, w: 500,  h: 700, floor: 'carpet2' },
];

// ---------- الحيطان ----------
// حيطة أفقية/رأسية بتتقطع عند الأبواب. doors = [[من، لحد], ...]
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
  ...hWall(720, T, 2400 - T, [[375, 525], [1225, 1375], [1975, 2125]]),
  ...hWall(900, T, 2400 - T, [[325, 475], [1075, 1225], [1625, 1775], [2075, 2225]]),
  ...vWall(900, T, 712, [[280, 430]]),
  ...vWall(1700, T, 712, [[220, 520]]),          // المطبخ مفتوح على الليفينج
  ...vWall(800, 908, 1600 - T), ...vWall(1500, 908, 1600 - T), ...vWall(1900, 908, 1600 - T),
];

// ---------- الأثاث ----------
// seats: أماكن القعدة. face: الوش باصص فين (n/s/e/w). pose: sit أو lie. exit: فين تقف لما تقوم.
const seat = (x, y, face, exit, pose = 'sit') => ({ x, y, face, pose, exit });
const desk = (x, y) => ({ type: 'desk', x, y, w: 240, h: 64, solid: true, hotspot: 'tasks', label: 'مكتب المذاكرة',
  seats: [60, 180].map(dx => seat(x + dx, y + 88, 'n', { x: x + dx, y: y + 126 })) });
const pc = (y) => ({ type: 'pcdesk', x: 20, y, w: 66, h: 96, solid: true, hotspot: 'tasks', label: 'الكومبيوتر',
  seats: [seat(116, y + 48, 'w', { x: 158, y: y + 48 })] });
const bed = (x, y, color) => ({ type: 'bed', x, y, w: 110, h: 140, solid: true, color, label: 'السرير',
  seats: [seat(x + 55, y + 132, 's', { x: x + 55, y: y + 180 }, 'lie')] });
const plant = (x, y) => ({ type: 'plant', x, y, w: 40, h: 40, solid: true });

export const FURNITURE = [
  // ---- أوضة المذاكرة
  { type: 'bookshelf', x: 80, y: 18, w: 200, h: 40, solid: true },
  { type: 'whiteboard', x: 340, y: 18, w: 240, h: 30, solid: true, hotspot: 'timer', label: 'سبورة التايمر' },
  { type: 'bookshelf', x: 640, y: 18, w: 220, h: 40, solid: true },
  pc(130), pc(280), pc(430),
  desk(280, 200), desk(580, 200), desk(280, 440), desk(580, 440),
  plant(24, 650), plant(840, 650),
  // ---- الليفينج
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
  // ---- المطبخ والسفرة
  { type: 'kitchencounter', x: 1730, y: 18, w: 480, h: 62, solid: true, label: 'المطبخ' },
  { type: 'fridge', x: 2240, y: 18, w: 80, h: 70, solid: true },
  { type: 'island', x: 1880, y: 200, w: 300, h: 70, solid: true, label: 'البار',
    seats: [1940, 2030, 2120].map(x => seat(x, 296, 'n', { x, y: 336 })) },
  { type: 'diningtable', x: 1880, y: 440, w: 300, h: 120, solid: true, label: 'ترابيزة السفرة',
    seats: [...[1930, 2030, 2130].map(x => seat(x, 416, 's', { x, y: 380 })), ...[1930, 2030, 2130].map(x => seat(x, 584, 'n', { x, y: 624 }))] },
  plant(2340, 650), plant(1730, 650),
  // ---- الطرقة
  plant(30, 760), plant(2330, 760), plant(1160, 740),
  // ---- أوضة البريك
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
  // ---- أوضة النوم
  bed(840, 960, '#5b8def'), { type: 'nightstand', x: 966, y: 960, w: 42, h: 40, solid: true }, bed(1290, 960, '#ef6f8e'),
  { type: 'rug2', x: 950, y: 1300, w: 340, h: 100 },
  { type: 'wardrobe', x: 1404, y: 1440, w: 76, h: 124, solid: true },
  { type: 'desk', x: 830, y: 1480, w: 240, h: 64, solid: true, label: 'مكتب' },
  // ---- الحمام
  { type: 'sink', x: 1795, y: 918, w: 90, h: 46, solid: true },
  { type: 'bathmat', x: 1600, y: 1250, w: 140, h: 70 },
  { type: 'toilet', x: 1520, y: 1460, w: 50, h: 62, solid: true, label: 'التواليت', seats: [seat(1545, 1490, 's', { x: 1545, y: 1546 })] },
  { type: 'bathtub', x: 1740, y: 1440, w: 140, h: 120, solid: true },
  // ---- أوضة النوم 2
  bed(1960, 960, '#3fbf8f'), { type: 'nightstand', x: 2086, y: 960, w: 42, h: 40, solid: true }, bed(2260, 960, '#f2a93b'),
  { type: 'rug2', x: 2000, y: 1300, w: 300, h: 100 },
  { type: 'wardrobe', x: 1920, y: 1440, w: 76, h: 124, solid: true, flip: true },
  plant(2340, 1540),
];

// كل كرسي بياخد id ثابت عشان نعرف مين قاعد فين
export const SEATS = [];
FURNITURE.forEach((f, fi) => (f.seats || []).forEach((s, si) => { s.id = `${f.type}${fi}-${si}`; s.furniture = f; SEATS.push(s); }));

export const SPAWN = { x: 1200, y: 810 };

export const HOTSPOT_LABELS = { timer: 'تايمر المذاكرة', tasks: 'التاسكات', screen: 'الشاشة', games: 'الألعاب' };

export const ROOM_STATUS = {
  study: '📚 بيذاكر', living: '🛋️ في الليفينج', kitchen: '🍽️ في المطبخ', hall: '🚶 ماشي',
  break: '☕ في البريك', bed: '😴 بيريّح', bed2: '😴 بيريّح', bath: '🚿 جاي حالاً',
};

export const SHIRT_COLORS = ['#5b8def', '#ef6f8e', '#3fbf8f', '#f2a93b', '#9b6cf0', '#2fb8d1', '#e85d4a', '#6b7a99'];

export const DEFAULT_TIMER = { focus: 25, brk: 5 };

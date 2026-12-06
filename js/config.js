// ============================================================
//  config.js — كل الثوابت وشكل الشقة في مكان واحد
//  عايز تزود أوضة أو قطعة أثاث؟ ده الملف اللي تعدل فيه.
// ============================================================

// appId لازم يكون فريد على مستوى العالم عشان Trystero يفصل غرفنا عن أي تطبيق تاني
export const APP_ID = 'tasklab-study-apartment-v1';

export const WORLD = { w: 1600, h: 1000 };

// كل أوضة: مستطيل الأرضية + اسمها + نوع الأرضية
export const ROOMS = [
  { id: 'study',  name: 'أوضة المذاكرة', emoji: '📚', x: 0,    y: 0,   w: 760, h: 560, floor: 'wood' },
  { id: 'living', name: 'الليفينج',      emoji: '🛋️', x: 760,  y: 0,   w: 840, h: 560, floor: 'lightwood' },
  { id: 'hall',   name: 'الطرقة',        emoji: '🚪', x: 0,    y: 560, w: 1600, h: 100, floor: 'darkwood' },
  { id: 'break',  name: 'أوضة البريك',   emoji: '🎮', x: 0,    y: 660, w: 620, h: 340, floor: 'checker' },
  { id: 'bed',    name: 'أوضة النوم',    emoji: '😴', x: 620,  y: 660, w: 560, h: 340, floor: 'carpet' },
  { id: 'bath',   name: 'الحمام',        emoji: '🚿', x: 1180, y: 660, w: 420, h: 340, floor: 'tiles' },
];

// الحيطان (مستطيلات بتمنع الحركة). الفتحات اللي بينها هي الأبواب.
export const WALLS = [
  // الحيطان الخارجية
  { x: 0, y: 0, w: 1600, h: 16 }, { x: 0, y: 984, w: 1600, h: 16 },
  { x: 0, y: 0, w: 16, h: 1000 }, { x: 1584, y: 0, w: 16, h: 1000 },
  // بين المذاكرة والليفينج (باب من 220 لـ 320)
  { x: 752, y: 16, w: 16, h: 204 }, { x: 752, y: 320, w: 16, h: 240 },
  // بين الأوض اللي فوق والطرقة
  { x: 0, y: 552, w: 330, h: 16 }, { x: 430, y: 552, w: 700, h: 16 }, { x: 1230, y: 552, w: 370, h: 16 },
  // بين الطرقة والأوض اللي تحت
  { x: 0, y: 652, w: 260, h: 16 }, { x: 360, y: 652, w: 490, h: 16 },
  { x: 950, y: 652, w: 390, h: 16 }, { x: 1420, y: 652, w: 180, h: 16 },
  // بين البريك والنوم والحمام
  { x: 612, y: 668, w: 16, h: 332 }, { x: 1172, y: 668, w: 16, h: 332 },
];

// الأثاث. solid = بيمنع الحركة. hotspot = لما تقرب منه تقدر تفتح لوحة.
export const FURNITURE = [
  // ---- أوضة المذاكرة
  { type: 'bookshelf', x: 30,  y: 18,  w: 190, h: 40, solid: true },
  { type: 'whiteboard', x: 280, y: 18, w: 220, h: 34, solid: true, hotspot: 'timer' },
  { type: 'bookshelf', x: 540, y: 18,  w: 190, h: 40, solid: true },
  { type: 'desk', x: 110, y: 170, w: 240, h: 64, solid: true, hotspot: 'tasks' },
  { type: 'desk', x: 420, y: 170, w: 240, h: 64, solid: true, hotspot: 'tasks' },
  { type: 'desk', x: 110, y: 370, w: 240, h: 64, solid: true, hotspot: 'tasks' },
  { type: 'desk', x: 420, y: 370, w: 240, h: 64, solid: true, hotspot: 'tasks' },
  { type: 'plant', x: 24,  y: 490, w: 44, h: 44, solid: true },
  { type: 'plant', x: 690, y: 490, w: 44, h: 44, solid: true },
  // ---- الليفينج
  { type: 'rug', x: 940, y: 150, w: 380, h: 280 },
  { type: 'tv', x: 1000, y: 18, w: 260, h: 44, solid: true, hotspot: 'music' },
  { type: 'speaker', x: 950, y: 22, w: 36, h: 40, solid: true, hotspot: 'music' },
  { type: 'speaker', x: 1274, y: 22, w: 36, h: 40, solid: true, hotspot: 'music' },
  { type: 'coffeetable', x: 1050, y: 220, w: 160, h: 60, solid: true },
  { type: 'sofa', x: 990, y: 340, w: 280, h: 70, solid: true },
  { type: 'armchair', x: 1360, y: 200, w: 76, h: 84, solid: true },
  { type: 'plant', x: 1530, y: 24, w: 44, h: 44, solid: true },
  { type: 'plant', x: 790, y: 490, w: 44, h: 44, solid: true },
  { type: 'lamp', x: 1500, y: 470, w: 50, h: 50, solid: true },
  // ---- أوضة البريك
  { type: 'arcade', x: 30,  y: 680, w: 64, h: 70, solid: true, hotspot: 'games' },
  { type: 'arcade', x: 104, y: 680, w: 64, h: 70, solid: true, hotspot: 'games' },
  { type: 'gametable', x: 210, y: 800, w: 200, h: 110, solid: true, hotspot: 'games' },
  { type: 'counter', x: 420, y: 680, w: 110, h: 44, solid: true },
  { type: 'fridge', x: 540, y: 676, w: 60, h: 62, solid: true },
  { type: 'beanbag', x: 470, y: 860, w: 60, h: 56 },
  { type: 'beanbag', x: 60,  y: 880, w: 60, h: 56 },
  // ---- أوضة النوم
  { type: 'rug2', x: 690, y: 905, w: 300, h: 64 },
  { type: 'bed', x: 650, y: 690, w: 140, h: 190, solid: true, color: '#5b8def' },
  { type: 'nightstand', x: 800, y: 690, w: 44, h: 40, solid: true },
  { type: 'bed', x: 855, y: 690, w: 140, h: 190, solid: true, color: '#ef6f8e' },
  { type: 'wardrobe', x: 1080, y: 680, w: 80, h: 130, solid: true },
  // ---- الحمام
  { type: 'bathmat', x: 1330, y: 800, w: 120, h: 60 },
  { type: 'toilet', x: 1200, y: 684, w: 50, h: 62, solid: true },
  { type: 'sink', x: 1470, y: 680, w: 90, h: 46, solid: true },
  { type: 'bathtub', x: 1430, y: 850, w: 140, h: 120, solid: true },
];

// نقطة الدخول (أول ما تدخل الشقة بتظهر في الطرقة)
export const SPAWN = { x: 800, y: 610 };

export const HOTSPOT_LABELS = {
  timer: 'تايمر المذاكرة',
  tasks: 'التاسكات',
  music: 'المزيكا',
  games: 'الألعاب',
};

// حالة كل واحد بتتحدد أوتوماتيك من الأوضة اللي هو فيها
export const ROOM_STATUS = {
  study: '📚 بيذاكر',
  living: '🛋️ قاعد في الليفينج',
  hall: '🚶 ماشي',
  break: '☕ في البريك',
  bed: '😴 بيريّح',
  bath: '🚿 جاي حالاً',
};

export const SHIRT_COLORS = ['#5b8def', '#ef6f8e', '#3fbf8f', '#f2a93b', '#9b6cf0', '#2fb8d1', '#e85d4a', '#6b7a99'];

export const DEFAULT_TIMER = { focus: 25, brk: 5 };

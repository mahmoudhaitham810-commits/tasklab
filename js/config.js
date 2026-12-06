// ============================================================
//  config.js — كل الثوابت وشكل الشقة في مكان واحد
//  عايز تزود أوضة أو قطعة أثاث أو كرسي؟ ده الملف اللي تعدل فيه.
//
//  الإحداثيات هنا 2D (x يمين، y لتحت) بوحدة "بكسل".
//  الـ 3D بيحوّلها: كل 60 بكسل = 1 متر، و y بتبقى z.
// ============================================================

// appId لازم يكون فريد على مستوى العالم عشان Trystero يفصل غرفنا عن أي تطبيق تاني
export const APP_ID = 'tasklab-study-apartment-v1';

export const WORLD = { w: 1600, h: 1000 };
export const PX_PER_M = 60;
export const WALL_H = 2.6; // ارتفاع الحيطان بالمتر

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
  { x: 0, y: 0, w: 1600, h: 16 }, { x: 0, y: 984, w: 1600, h: 16 },
  { x: 0, y: 0, w: 16, h: 1000 }, { x: 1584, y: 0, w: 16, h: 1000 },
  { x: 752, y: 16, w: 16, h: 204 }, { x: 752, y: 320, w: 16, h: 240 },
  { x: 0, y: 552, w: 330, h: 16 }, { x: 430, y: 552, w: 700, h: 16 }, { x: 1230, y: 552, w: 370, h: 16 },
  { x: 0, y: 652, w: 260, h: 16 }, { x: 360, y: 652, w: 650, h: 16 },
  { x: 1110, y: 652, w: 230, h: 16 }, { x: 1420, y: 652, w: 180, h: 16 },
  { x: 612, y: 668, w: 16, h: 332 }, { x: 1172, y: 668, w: 16, h: 332 },
];

// اتجاه الوش لما تقعد: n = ناحية الحيطة اللي فوق، s = تحت، e = يمين، w = شمال
// seats: أماكن القعدة. pose: sit (قاعد) أو lie (نايم). exit: المكان اللي بتقف فيه لما تقوم.
const deskSeats = d => [50, 150].map(dx => ({ x: d.x + dx, y: d.y + d.h + 24, face: 'n', pose: 'sit', exit: { x: d.x + dx, y: d.y + d.h + 62 } }));
const desk = (x, y) => { const d = { type: 'desk', x, y, w: 200, h: 64, solid: true, hotspot: 'tasks', label: 'مكتب المذاكرة' }; d.seats = deskSeats(d); return d; };
const pc = i => { const y = 100 + i * 130; return { type: 'pcdesk', x: 20, y, w: 66, h: 96, solid: true, hotspot: 'tasks', label: 'الكومبيوتر', seats: [{ x: 116, y: y + 48, face: 'w', pose: 'sit', exit: { x: 156, y: y + 48 } }] }; };

export const FURNITURE = [
  // ---- أوضة المذاكرة
  { type: 'bookshelf', x: 110, y: 18, w: 150, h: 40, solid: true },
  { type: 'whiteboard', x: 290, y: 18, w: 220, h: 30, solid: true, hotspot: 'timer', label: 'سبورة التايمر' },
  { type: 'bookshelf', x: 560, y: 18, w: 170, h: 40, solid: true },
  pc(0), pc(1), pc(2),
  desk(250, 170), desk(510, 170), desk(250, 380), desk(510, 380),
  { type: 'plant', x: 24, y: 494, w: 40, h: 40, solid: true },
  { type: 'plant', x: 694, y: 494, w: 40, h: 40, solid: true },
  // ---- الليفينج
  { type: 'rug', x: 940, y: 150, w: 380, h: 290 },
  { type: 'tv', x: 1000, y: 18, w: 260, h: 30, solid: true, hotspot: 'screen', label: 'الشاشة' },
  { type: 'speaker', x: 950, y: 20, w: 34, h: 34, solid: true, hotspot: 'screen' },
  { type: 'speaker', x: 1276, y: 20, w: 34, h: 34, solid: true, hotspot: 'screen' },
  { type: 'coffeetable', x: 1050, y: 220, w: 160, h: 60, solid: true },
  { type: 'sofa', x: 990, y: 340, w: 280, h: 72, solid: true, hotspot: 'screen', label: 'الكنبة',
    seats: [1037, 1130, 1223].map(x => ({ x, y: 382, face: 'n', pose: 'sit', exit: { x, y: 312 } })) },
  { type: 'armchair', x: 1360, y: 200, w: 76, h: 84, solid: true, label: 'الفوتيه',
    seats: [{ x: 1400, y: 244, face: 'w', pose: 'sit', exit: { x: 1328, y: 244 } }] },
  { type: 'plant', x: 1530, y: 24, w: 40, h: 40, solid: true },
  { type: 'plant', x: 790, y: 494, w: 40, h: 40, solid: true },
  { type: 'lamp', x: 1506, y: 470, w: 44, h: 44, solid: true },
  // ---- أوضة البريك
  { type: 'arcade', x: 30, y: 680, w: 64, h: 60, solid: true, hotspot: 'games', label: 'الأركيد', color: '#9b6cf0' },
  { type: 'arcade', x: 104, y: 680, w: 64, h: 60, solid: true, hotspot: 'games', label: 'الأركيد', color: '#2fb8d1' },
  { type: 'gametable', x: 230, y: 800, w: 170, h: 100, solid: true, hotspot: 'games', label: 'ترابيزة الألعاب',
    seats: [{ x: 206, y: 850, face: 'e', pose: 'sit', exit: { x: 176, y: 850 } }, { x: 424, y: 850, face: 'w', pose: 'sit', exit: { x: 456, y: 850 } }] },
  { type: 'counter', x: 420, y: 680, w: 110, h: 44, solid: true },
  { type: 'fridge', x: 540, y: 676, w: 56, h: 56, solid: true },
  { type: 'beanbag', x: 480, y: 870, w: 60, h: 56, solid: true, color: '#ef6f8e', label: 'البين باج',
    seats: [{ x: 510, y: 900, face: 'n', pose: 'sit', exit: { x: 510, y: 840 } }] },
  { type: 'beanbag', x: 50, y: 880, w: 60, h: 56, solid: true, color: '#f2a93b', label: 'البين باج',
    seats: [{ x: 80, y: 910, face: 'n', pose: 'sit', exit: { x: 80, y: 850 } }] },
  // ---- أوضة النوم
  { type: 'rug2', x: 690, y: 905, w: 300, h: 64 },
  { type: 'bed', x: 660, y: 700, w: 110, h: 140, solid: true, color: '#5b8def', label: 'السرير',
    seats: [{ x: 715, y: 832, face: 's', pose: 'lie', exit: { x: 715, y: 878 } }] },
  { type: 'nightstand', x: 794, y: 700, w: 42, h: 40, solid: true },
  { type: 'bed', x: 860, y: 700, w: 110, h: 140, solid: true, color: '#ef6f8e', label: 'السرير',
    seats: [{ x: 915, y: 832, face: 's', pose: 'lie', exit: { x: 915, y: 878 } }] },
  { type: 'wardrobe', x: 1084, y: 846, w: 76, h: 124, solid: true },
  // ---- الحمام
  { type: 'bathmat', x: 1330, y: 800, w: 120, h: 60 },
  { type: 'toilet', x: 1200, y: 684, w: 50, h: 62, solid: true, label: 'التواليت',
    seats: [{ x: 1225, y: 714, face: 's', pose: 'sit', exit: { x: 1225, y: 772 } }] },
  { type: 'sink', x: 1470, y: 680, w: 90, h: 46, solid: true },
  { type: 'bathtub', x: 1430, y: 850, w: 140, h: 120, solid: true },
];

// كل كرسي بياخد id ثابت عشان نعرف مين قاعد فين
export const SEATS = [];
FURNITURE.forEach((f, fi) => (f.seats || []).forEach((s, si) => { s.id = `${f.type}${fi}-${si}`; s.furniture = f; SEATS.push(s); }));

export const SPAWN = { x: 800, y: 610 };

export const HOTSPOT_LABELS = { timer: 'تايمر المذاكرة', tasks: 'التاسكات', screen: 'الشاشة', games: 'الألعاب' };

export const ROOM_STATUS = {
  study: '📚 بيذاكر', living: '🛋️ في الليفينج', hall: '🚶 ماشي',
  break: '☕ في البريك', bed: '😴 بيريّح', bath: '🚿 جاي حالاً',
};

export const SHIRT_COLORS = ['#5b8def', '#ef6f8e', '#3fbf8f', '#f2a93b', '#9b6cf0', '#2fb8d1', '#e85d4a', '#6b7a99'];

export const DEFAULT_TIMER = { focus: 25, brk: 5 };

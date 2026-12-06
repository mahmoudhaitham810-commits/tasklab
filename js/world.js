// ============================================================
//  world.js — رسم الشقة والشخصيات + الحركة والتصادم وإيجاد الطريق
// ============================================================
import { WORLD, ROOMS, WALLS, FURNITURE } from './config.js';

const FOOT_R = 11;          // نص قطر "رجلين" الشخصية للتصادم
const GRID = 20;            // حجم خانة شبكة إيجاد الطريق

// ---------- التصادم ----------
const blockers = [...WALLS, ...FURNITURE.filter(f => f.solid)];

function circleHitsRect(cx, cy, r, b) {
  const nx = Math.max(b.x, Math.min(cx, b.x + b.w));
  const ny = Math.max(b.y, Math.min(cy, b.y + b.h));
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
}
export function blocked(x, y, r = FOOT_R) {
  if (x < r || y < r || x > WORLD.w - r || y > WORLD.h - r) return true;
  for (const b of blockers) if (circleHitsRect(x, y, r, b)) return true;
  return false;
}
// بنحرك على X و Y كل واحد لوحده عشان الشخصية "تزحلق" على الحيطة بدل ما تقف
export function moveWithCollision(p, dx, dy) {
  if (!blocked(p.x + dx, p.y)) p.x += dx;
  if (!blocked(p.x, p.y + dy)) p.y += dy;
}

export function roomAt(x, y) {
  for (const r of ROOMS) if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return r;
  return ROOMS[2];
}

export function nearestHotspot(x, y, maxDist = 46) {
  let best = null, bestD = maxDist;
  for (const f of FURNITURE) {
    if (!f.hotspot) continue;
    const nx = Math.max(f.x, Math.min(x, f.x + f.w));
    const ny = Math.max(f.y, Math.min(y - 20, f.y + f.h));
    const d = Math.hypot(x - nx, (y - 20) - ny);
    if (d < bestD) { bestD = d; best = f; }
  }
  return best;
}

// ---------- إيجاد الطريق (BFS على شبكة) ----------
// ده نفس الـ BFS اللي درسته في Data Structures بالظبط، بس على خريطة
const GW = Math.ceil(WORLD.w / GRID), GH = Math.ceil(WORLD.h / GRID);
const walk = new Uint8Array(GW * GH);
for (let gy = 0; gy < GH; gy++)
  for (let gx = 0; gx < GW; gx++)
    walk[gy * GW + gx] = blocked(gx * GRID + GRID / 2, gy * GRID + GRID / 2, FOOT_R + 2) ? 0 : 1;

function nearestWalkable(gx, gy) {
  for (let rad = 0; rad < 12; rad++)
    for (let dy = -rad; dy <= rad; dy++)
      for (let dx = -rad; dx <= rad; dx++) {
        const x = gx + dx, y = gy + dy;
        if (x >= 0 && y >= 0 && x < GW && y < GH && walk[y * GW + x]) return [x, y];
      }
  return null;
}

export function findPath(sx, sy, tx, ty) {
  const s = nearestWalkable(Math.floor(sx / GRID), Math.floor(sy / GRID));
  const t = nearestWalkable(Math.floor(tx / GRID), Math.floor(ty / GRID));
  if (!s || !t) return null;
  const start = s[1] * GW + s[0], goal = t[1] * GW + t[0];
  const prev = new Int32Array(GW * GH).fill(-1);
  prev[start] = start;
  const q = [start];
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (let i = 0; i < q.length; i++) {
    const c = q[i];
    if (c === goal) break;
    const cx = c % GW, cy = (c / GW) | 0;
    for (const [dx, dy] of dirs) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
      const n = ny * GW + nx;
      if (!walk[n] || prev[n] !== -1) continue;
      if (dx && dy && (!walk[cy * GW + nx] || !walk[ny * GW + cx])) continue; // ممنوع نقطع الزاوية
      prev[n] = c; q.push(n);
    }
  }
  if (prev[goal] === -1) return null;
  const cells = [];
  for (let c = goal; c !== start; c = prev[c]) cells.push(c);
  cells.reverse();
  const pts = cells.map(c => ({ x: (c % GW) * GRID + GRID / 2, y: ((c / GW) | 0) * GRID + GRID / 2 }));
  // آخر نقطة = المكان اللي دوست عليه بالظبط لو ينفع
  if (!blocked(tx, ty)) pts.push({ x: tx, y: ty });
  return smooth(pts, sx, sy);
}
// بنشيل النقط اللي ملهاش لازمة لو فيه خط مستقيم فاضي
function lineClear(a, b) {
  const d = Math.hypot(b.x - a.x, b.y - a.y), steps = Math.ceil(d / 8);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (blocked(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, FOOT_R + 1)) return false;
  }
  return true;
}
function smooth(pts, sx, sy) {
  const out = []; let cur = { x: sx, y: sy }, i = 0;
  while (i < pts.length) {
    let j = pts.length - 1;
    while (j > i && !lineClear(cur, pts[j])) j--;
    out.push(pts[j]); cur = pts[j]; i = j + 1;
  }
  return out;
}

// ---------- رسم الخلفية الثابتة (بنرسمها مرة واحدة في canvas مخفي) ----------
const SCALE = 2; // بنرسم بدقة الضعف عشان تبان حادة على الشاشات الكويسة
let staticCanvas = null;

function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

function drawFloor(c, r) {
  const { x, y, w, h } = r;
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  const R = rng(x * 7 + y * 13 + 1);
  if (r.floor.includes('wood')) {
    const base = { wood: ['#c99a6b', '#b98a5b'], lightwood: ['#e2c197', '#d4b085'], darkwood: ['#8d6a4c', '#7d5c40'] }[r.floor];
    const ph = 22;
    for (let yy = y, row = 0; yy < y + h; yy += ph, row++) {
      let xx = x - (row % 3) * 40;
      while (xx < x + w) {
        const len = 90 + R() * 80;
        c.fillStyle = R() > 0.5 ? base[0] : base[1];
        c.fillRect(xx, yy, len, ph);
        c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(xx, yy, 1.5, ph);
        xx += len;
      }
      c.fillStyle = 'rgba(0,0,0,0.13)'; c.fillRect(x, yy + ph - 1.5, w, 1.5);
    }
  } else if (r.floor === 'checker') {
    const s = 40;
    for (let yy = y; yy < y + h; yy += s)
      for (let xx = x; xx < x + w; xx += s) {
        c.fillStyle = ((xx - x) / s + (yy - y) / s) % 2 ? '#2d3a5c' : '#35466d';
        c.fillRect(xx, yy, s, s);
      }
  } else if (r.floor === 'carpet') {
    c.fillStyle = '#b9a8d8'; c.fillRect(x, y, w, h);
    for (let i = 0; i < 1400; i++) {
      c.fillStyle = R() > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(60,30,110,0.08)';
      c.fillRect(x + R() * w, y + R() * h, 3, 3);
    }
  } else if (r.floor === 'tiles') {
    const s = 30;
    c.fillStyle = '#e9f0f4'; c.fillRect(x, y, w, h);
    c.fillStyle = '#cfdbe3';
    for (let xx = x; xx < x + w; xx += s) c.fillRect(xx, y, 2, h);
    for (let yy = y; yy < y + h; yy += s) c.fillRect(x, yy, w, 2);
  }
  c.restore();
}

function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function shadow(c, x, y, w, h) { c.fillStyle = 'rgba(0,0,0,0.18)'; rr(c, x + 4, y + 6, w, h, 8); c.fill(); }

function drawFurniture(c, f) {
  const { x, y, w, h } = f;
  switch (f.type) {
    case 'bookshelf': {
      shadow(c, x, y, w, h);
      c.fillStyle = '#6b4a33'; rr(c, x, y, w, h, 4); c.fill();
      const cols = ['#e85d4a', '#5b8def', '#f2a93b', '#3fbf8f', '#9b6cf0', '#ef6f8e', '#2fb8d1'];
      let bx = x + 6; const R = rng(x + 3);
      while (bx < x + w - 10) {
        const bw = 7 + R() * 7;
        c.fillStyle = cols[(R() * cols.length) | 0];
        c.fillRect(bx, y + 6 + R() * 6, bw - 1, h - 14);
        bx += bw;
      }
      break;
    }
    case 'whiteboard':
      c.fillStyle = '#8a95a8'; rr(c, x - 4, y - 2, w + 8, h + 6, 4); c.fill();
      c.fillStyle = '#f7f9fc'; rr(c, x, y, w, h, 3); c.fill();
      break;
    case 'desk': {
      shadow(c, x, y, w, h);
      c.fillStyle = '#7a5235'; rr(c, x, y, w, h, 6); c.fill();
      c.fillStyle = '#946645'; rr(c, x + 3, y + 3, w - 6, h - 10, 5); c.fill();
      // لابتوبات و لمبات
      for (let i = 0; i < 2; i++) {
        const lx = x + 30 + i * (w / 2);
        c.fillStyle = '#2b2f3a'; rr(c, lx, y + 12, 54, 32, 3); c.fill();
        c.fillStyle = '#7fd0ff'; rr(c, lx + 4, y + 15, 46, 24, 2); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(lx + 8, y + 19, 24, 3); c.fillRect(lx + 8, y + 25, 30, 3);
        c.fillStyle = '#f7f1e3'; c.fillRect(lx + 64, y + 18, 26, 30); // كشكول
        c.fillStyle = '#d9cfb8'; for (let k = 0; k < 4; k++) c.fillRect(lx + 67, y + 23 + k * 6, 20, 1.5);
      }
      // كراسي
      for (let i = 0; i < 2; i++) {
        const cx = x + 40 + i * (w / 2);
        c.fillStyle = '#3a3f55'; rr(c, cx, y + h + 6, 40, 26, 8); c.fill();
        c.fillStyle = '#4a5170'; rr(c, cx + 4, y + h + 9, 32, 18, 6); c.fill();
      }
      break;
    }
    case 'plant':
      c.fillStyle = 'rgba(0,0,0,0.18)'; c.beginPath(); c.ellipse(x + w / 2 + 3, y + h - 4, w / 2.2, 8, 0, 0, 7); c.fill();
      c.fillStyle = '#c0663c'; rr(c, x + 10, y + h - 20, w - 20, 20, 4); c.fill();
      c.fillStyle = '#3fa565';
      for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(x + w / 2 + Math.cos(i) * 12, y + 16 + Math.sin(i * 2) * 8, 12, 0, 7); c.fill(); }
      c.fillStyle = '#58c27f'; c.beginPath(); c.arc(x + w / 2 - 4, y + 12, 8, 0, 7); c.fill();
      break;
    case 'rug':
      c.fillStyle = '#4f5fc9'; rr(c, x, y, w, h, 18); c.fill();
      c.strokeStyle = '#f2c14e'; c.lineWidth = 4; rr(c, x + 14, y + 14, w - 28, h - 28, 12); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 2; rr(c, x + 26, y + 26, w - 52, h - 52, 8); c.stroke();
      break;
    case 'rug2':
      c.fillStyle = '#f3d27a'; rr(c, x, y, w, h, 30); c.fill();
      c.strokeStyle = '#e0a93a'; c.lineWidth = 3; rr(c, x + 8, y + 8, w - 16, h - 16, 24); c.stroke();
      break;
    case 'tv':
      shadow(c, x, y, w, h);
      c.fillStyle = '#3b2a20'; rr(c, x, y + 20, w, h - 20, 4); c.fill();
      c.fillStyle = '#111318'; rr(c, x + 20, y - 4, w - 40, 30, 3); c.fill();
      break;
    case 'speaker':
      c.fillStyle = '#23262f'; rr(c, x, y, w, h, 5); c.fill();
      c.fillStyle = '#3c4150'; c.beginPath(); c.arc(x + w / 2, y + h * 0.62, w * 0.3, 0, 7); c.fill();
      c.fillStyle = '#3c4150'; c.beginPath(); c.arc(x + w / 2, y + h * 0.22, w * 0.14, 0, 7); c.fill();
      break;
    case 'coffeetable':
      shadow(c, x, y, w, h);
      c.fillStyle = '#6b4a33'; rr(c, x, y, w, h, 10); c.fill();
      c.fillStyle = '#85603f'; rr(c, x + 4, y + 4, w - 8, h - 12, 8); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(x + 40, y + 26, 9, 0, 7); c.fill();
      c.fillStyle = '#6b3b1f'; c.beginPath(); c.arc(x + 40, y + 26, 6, 0, 7); c.fill();
      c.fillStyle = '#e85d4a'; c.fillRect(x + 90, y + 14, 40, 26);
      break;
    case 'sofa':
      shadow(c, x, y, w, h);
      c.fillStyle = '#d9534f'; rr(c, x, y, w, h, 14); c.fill();
      c.fillStyle = '#c0403c'; rr(c, x, y + h - 26, w, 26, 12); c.fill();
      c.fillStyle = '#e8726e';
      for (let i = 0; i < 3; i++) { rr(c, x + 16 + i * ((w - 32) / 3), y + 8, (w - 32) / 3 - 6, h - 40, 8); c.fill(); }
      break;
    case 'armchair':
      shadow(c, x, y, w, h);
      c.fillStyle = '#3fa58a'; rr(c, x, y, w, h, 14); c.fill();
      c.fillStyle = '#56c2a5'; rr(c, x + 10, y + 10, w - 20, h - 30, 8); c.fill();
      break;
    case 'lamp':
      c.fillStyle = 'rgba(255,220,120,0.25)'; c.beginPath(); c.arc(x + w / 2, y + h / 2, 46, 0, 7); c.fill();
      c.fillStyle = '#f6d365'; c.beginPath(); c.arc(x + w / 2, y + h / 2, 20, 0, 7); c.fill();
      c.fillStyle = '#e8b93a'; c.beginPath(); c.arc(x + w / 2, y + h / 2, 10, 0, 7); c.fill();
      break;
    case 'arcade':
      shadow(c, x, y, w, h);
      c.fillStyle = f.x < 80 ? '#9b6cf0' : '#2fb8d1'; rr(c, x, y, w, h, 6); c.fill();
      c.fillStyle = '#11131a'; rr(c, x + 8, y + 8, w - 16, 30, 3); c.fill();
      c.fillStyle = '#5cf2a0'; c.fillRect(x + 14, y + 16, 10, 8); c.fillStyle = '#ff6b9a'; c.fillRect(x + 34, y + 22, 10, 8);
      c.fillStyle = '#e85d4a'; c.beginPath(); c.arc(x + 20, y + 52, 6, 0, 7); c.fill();
      c.fillStyle = '#f2c14e'; c.beginPath(); c.arc(x + 40, y + 52, 5, 0, 7); c.fill();
      break;
    case 'gametable':
      shadow(c, x, y, w, h);
      c.fillStyle = '#1f6f4a'; rr(c, x, y, w, h, 10); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 2; rr(c, x + 8, y + 8, w - 16, h - 16, 6); c.stroke();
      c.beginPath(); c.moveTo(x + w / 2, y + 8); c.lineTo(x + w / 2, y + h - 8); c.stroke();
      c.fillStyle = '#f7f9fc'; c.font = 'bold 22px sans-serif'; c.textAlign = 'center'; c.fillText('X  O', x + w / 2, y + h / 2 + 8);
      break;
    case 'counter':
      shadow(c, x, y, w, h);
      c.fillStyle = '#d7dce5'; rr(c, x, y, w, h, 5); c.fill();
      c.fillStyle = '#2b2f3a'; rr(c, x + 10, y + 6, 30, 30, 4); c.fill(); // ماكينة قهوة
      c.fillStyle = '#e85d4a'; c.beginPath(); c.arc(x + 25, y + 14, 3, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(x + 66, y + 22, 8, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(x + 90, y + 22, 8, 0, 7); c.fill();
      break;
    case 'fridge':
      shadow(c, x, y, w, h);
      c.fillStyle = '#eef2f7'; rr(c, x, y, w, h, 6); c.fill();
      c.fillStyle = '#c5ccd8'; c.fillRect(x, y + 22, w, 2); c.fillRect(x + w - 12, y + 6, 3, 12); c.fillRect(x + w - 12, y + 30, 3, 20);
      break;
    case 'beanbag':
      c.fillStyle = 'rgba(0,0,0,0.15)'; c.beginPath(); c.ellipse(x + w / 2 + 3, y + h / 2 + 5, w / 2, h / 2.2, 0, 0, 7); c.fill();
      c.fillStyle = x < 200 ? '#f2a93b' : '#ef6f8e'; c.beginPath(); c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2.2, 0, 0, 7); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.2)'; c.beginPath(); c.ellipse(x + w / 2 - 6, y + h / 2 - 6, w / 4, h / 6, 0, 0, 7); c.fill();
      break;
    case 'bed':
      shadow(c, x, y, w, h);
      c.fillStyle = '#6b4a33'; rr(c, x, y, w, h, 8); c.fill();
      c.fillStyle = '#f4f1ea'; rr(c, x + 6, y + 6, w - 12, h - 12, 6); c.fill();
      c.fillStyle = '#ffffff'; rr(c, x + 18, y + 14, w - 36, 34, 10); c.fill();
      c.fillStyle = f.color; rr(c, x + 6, y + 64, w - 12, h - 70, 6); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.18)'; for (let i = 0; i < 4; i++) c.fillRect(x + 6, y + 80 + i * 26, w - 12, 6);
      break;
    case 'nightstand':
      shadow(c, x, y, w, h);
      c.fillStyle = '#85603f'; rr(c, x, y, w, h, 4); c.fill();
      c.fillStyle = '#f6d365'; c.beginPath(); c.arc(x + w / 2, y + h / 2, 9, 0, 7); c.fill();
      break;
    case 'wardrobe':
      shadow(c, x, y, w, h);
      c.fillStyle = '#7a5235'; rr(c, x, y, w, h, 5); c.fill();
      c.fillStyle = '#5e3e28'; c.fillRect(x + w / 2 - 1, y + 4, 2, h - 8);
      c.fillStyle = '#e8c27a'; c.fillRect(x + w / 2 - 8, y + h / 2, 3, 12); c.fillRect(x + w / 2 + 5, y + h / 2, 3, 12);
      break;
    case 'bathmat':
      c.fillStyle = '#7fd0c4'; rr(c, x, y, w, h, 14); c.fill();
      break;
    case 'toilet':
      shadow(c, x, y, w, h);
      c.fillStyle = '#ffffff'; rr(c, x + 6, y, w - 12, 18, 4); c.fill();
      c.beginPath(); c.ellipse(x + w / 2, y + 40, w / 2 - 2, 22, 0, 0, 7); c.fill();
      c.fillStyle = '#d6e3ec'; c.beginPath(); c.ellipse(x + w / 2, y + 42, w / 2 - 10, 14, 0, 0, 7); c.fill();
      break;
    case 'sink':
      shadow(c, x, y, w, h);
      c.fillStyle = '#ffffff'; rr(c, x, y, w, h, 10); c.fill();
      c.fillStyle = '#cfe3ef'; c.beginPath(); c.ellipse(x + w / 2, y + h / 2 + 4, w / 3, h / 3.5, 0, 0, 7); c.fill();
      c.fillStyle = '#9aa7b8'; c.fillRect(x + w / 2 - 2, y + 4, 4, 10);
      break;
    case 'bathtub':
      shadow(c, x, y, w, h);
      c.fillStyle = '#ffffff'; rr(c, x, y, w, h, 24); c.fill();
      c.fillStyle = '#9fd8f2'; rr(c, x + 12, y + 12, w - 24, h - 24, 18); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.6)'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(x + 40 + i * 16, y + 40 + (i % 2) * 14, 6, 0, 7); c.fill(); }
      break;
  }
}

function drawWalls(c) {
  for (const wl of WALLS) {
    c.fillStyle = '#2a2e40'; c.fillRect(wl.x, wl.y, wl.w, wl.h);
    c.fillStyle = '#454b66'; c.fillRect(wl.x, wl.y, wl.w, Math.min(5, wl.h));
  }
}

function drawRoomLabels(c) {
  c.textAlign = 'center';
  for (const r of ROOMS) {
    if (r.id === 'hall') continue;
    c.font = '700 26px Cairo, sans-serif';
    c.fillStyle = r.floor === 'checker' ? 'rgba(255,255,255,0.10)' : 'rgba(40,30,60,0.13)';
    const ly = r.id === 'study' ? r.y + r.h - 60 : r.id === 'living' ? r.y + r.h - 70 : r.y + r.h - 40;
    const lx = r.id === 'bed' ? r.x + r.w - 92 : r.id === 'break' ? r.x + r.w / 2 + 90 : r.id === 'bath' ? r.x + 110 : r.x + r.w / 2;
    c.fillText(`${r.emoji} ${r.name}`, lx, ly);
  }
}

export function buildStatic() {
  staticCanvas = document.createElement('canvas');
  staticCanvas.width = WORLD.w * SCALE; staticCanvas.height = WORLD.h * SCALE;
  const c = staticCanvas.getContext('2d');
  c.scale(SCALE, SCALE);
  for (const r of ROOMS) drawFloor(c, r);
  drawRoomLabels(c);
  for (const f of FURNITURE) drawFurniture(c, f);
  drawWalls(c);
}

// ---------- الحاجات اللي بتتغير كل فريم ----------
const tv = FURNITURE.find(f => f.type === 'tv');
const board = FURNITURE.find(f => f.type === 'whiteboard');

function drawLive(c, live, t) {
  // التايمر على السبورة
  c.textAlign = 'center';
  c.font = '800 20px Cairo, sans-serif';
  c.fillStyle = live.timerPhase === 'focus' ? '#e85d4a' : live.timerPhase === 'break' ? '#2f9e6e' : '#6b7a99';
  c.fillText(live.timerText || 'TaskLab', board.x + board.w / 2, board.y + 25);
  // التليفزيون بينور لما فيه مزيكا
  const sx = tv.x + 24, sy = tv.y - 1, sw = tv.w - 48, sh = 22;
  if (live.musicOn) {
    const g = c.createLinearGradient(sx, sy, sx + sw, sy);
    const hue = (t / 30) % 360;
    g.addColorStop(0, `hsl(${hue},80%,60%)`); g.addColorStop(1, `hsl(${(hue + 80) % 360},80%,55%)`);
    c.fillStyle = g; c.fillRect(sx, sy, sw, sh);
    c.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 18; i++) {
      const bh = 4 + Math.abs(Math.sin(t / 180 + i * 0.9)) * 14;
      c.fillRect(sx + 10 + i * 10, sy + sh - bh, 6, bh);
    }
    // نوت موسيقية طايرة
    c.font = '18px sans-serif';
    for (let i = 0; i < 3; i++) {
      const p = ((t / 2200) + i / 3) % 1;
      c.globalAlpha = 1 - p;
      c.fillText('♪', tv.x + 40 + i * 90, tv.y + 70 - p * 40);
    }
    c.globalAlpha = 1;
  } else {
    c.fillStyle = '#1b1e27'; c.fillRect(sx, sy, sw, sh);
  }
}

// ---------- الشخصية (ماينكرافت ستايل والراس صورتك) ----------
const CHAR_SCALE = 1.3; // كبّر أو صغّر الشخصيات من هنا
function drawCharacter(c, p, t, isMe) {
  c.save();
  c.translate(p.x, p.y); c.scale(CHAR_SCALE, CHAR_SCALE); c.translate(-p.x, -p.y);
  drawCharacterInner(c, p, t, isMe);
  c.restore();
}
function drawCharacterInner(c, p, t, isMe) {
  const x = Math.round(p.x), y = Math.round(p.y);
  const swing = p.moving ? Math.sin(p.walkT * 12) : 0;
  const bob = p.moving ? Math.abs(Math.sin(p.walkT * 12)) * 2 : 0;
  // ضل
  c.fillStyle = 'rgba(0,0,0,0.22)'; c.beginPath(); c.ellipse(x, y + 2, 15, 6, 0, 0, 7); c.fill();
  if (isMe) { c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 2; c.beginPath(); c.ellipse(x, y + 2, 19, 8, 0, 0, 7); c.stroke(); }
  const shirt = p.color || '#5b8def';
  // رجلين
  c.fillStyle = '#2c3a66';
  c.fillRect(x - 9, y - 18 + swing * 3, 8, 18 - swing * 3);
  c.fillRect(x + 1, y - 18 - swing * 3, 8, 18 + swing * 3);
  c.fillStyle = '#3b3b3b';
  c.fillRect(x - 9, y - 3 + Math.max(0, swing) * 0, 8, 3); c.fillRect(x + 1, y - 3, 8, 3);
  // جسم
  const by = y - 40 - bob;
  c.fillStyle = shirt; c.fillRect(x - 12, by, 24, 23);
  c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(x - 12, by + 17, 24, 6);
  // دراعات
  c.save();
  c.translate(x - 15, by + 2); c.rotate(swing * 0.5);
  c.fillStyle = shirt; c.fillRect(-3, 0, 7, 10); c.fillStyle = '#e8b48a'; c.fillRect(-3, 10, 7, 10);
  c.restore();
  c.save();
  c.translate(x + 15, by + 2); c.rotate(-swing * 0.5);
  c.fillStyle = shirt; c.fillRect(-4, 0, 7, 10); c.fillStyle = '#e8b48a'; c.fillRect(-4, 10, 7, 10);
  c.restore();
  // الراس = الصورة الشخصية (أو الكاميرا لو مفتوحة!)
  const hs = 34, hx = x - hs / 2, hy = by - hs;
  c.fillStyle = '#1d2030'; c.fillRect(hx - 2, hy - 2, hs + 4, hs + 4);
  const src = p.video && p.video.readyState >= 2 ? p.video : p.img;
  if (src) {
    c.save();
    c.beginPath(); c.rect(hx, hy, hs, hs); c.clip();
    if (src === p.video) {
      const vw = src.videoWidth, vh = src.videoHeight, m = Math.min(vw, vh);
      // مراية للكاميرا بتاعتي عشان تحس إنها طبيعية
      if (isMe) { c.translate(hx * 2 + hs, 0); c.scale(-1, 1); }
      c.drawImage(src, (vw - m) / 2, (vh - m) / 2, m, m, hx, hy, hs, hs);
    } else {
      if (p.dir < 0) { c.translate(hx * 2 + hs, 0); c.scale(-1, 1); }
      c.drawImage(src, hx, hy, hs, hs);
    }
    c.restore();
  } else {
    c.fillStyle = '#e8b48a'; c.fillRect(hx, hy, hs, hs);
  }
  if (p.video) { c.fillStyle = '#e85d4a'; c.beginPath(); c.arc(hx + hs - 2, hy + 2, 4, 0, 7); c.fill(); }
  // اسم + تاسكات + مايك
  c.font = '700 13px Cairo, sans-serif'; c.textAlign = 'center';
  let label = p.name || '...';
  if (p.owner) label = '👑 ' + label;
  if (p.tasksTotal) label += `  ${p.tasksDone}/${p.tasksTotal}`;
  const tw = c.measureText(label).width + 16;
  const ty = hy - 12;
  c.fillStyle = isMe ? 'rgba(91,141,239,0.92)' : 'rgba(20,22,34,0.78)';
  rr(c, x - tw / 2, ty - 15, tw, 20, 10); c.fill();
  c.fillStyle = '#fff'; c.fillText(label, x, ty);
  if (p.speaking) {
    c.strokeStyle = '#5cf2a0'; c.lineWidth = 3; c.strokeRect(hx - 3, hy - 3, hs + 6, hs + 6);
  }
  if (p.micOn === false && p.hasMic) { c.font = '12px sans-serif'; c.fillText('🔇', x + tw / 2 + 6, ty); }
  // فقاعة الكلام
  if (p.bubble && p.bubble.until > t) {
    c.font = '600 14px Cairo, sans-serif';
    const text = p.bubble.text.length > 40 ? p.bubble.text.slice(0, 40) + '…' : p.bubble.text;
    const bw = c.measureText(text).width + 22, bh = 28, bx = x - bw / 2, byy = ty - 52;
    c.fillStyle = '#fff'; rr(c, bx, byy, bw, bh, 12); c.fill();
    c.beginPath(); c.moveTo(x - 6, byy + bh); c.lineTo(x + 6, byy + bh); c.lineTo(x, byy + bh + 8); c.fill();
    c.fillStyle = '#1d2030'; c.fillText(text, x, byy + 19);
  }
  // إيموجي طايرة
  if (p.emojis) {
    p.emojis = p.emojis.filter(e => t - e.at < 2200);
    for (const e of p.emojis) {
      const k = (t - e.at) / 2200;
      c.globalAlpha = 1 - k; c.font = '28px sans-serif';
      c.fillText(e.e, x + Math.sin(k * 8 + e.at) * 10, ty - 30 - k * 60);
    }
    c.globalAlpha = 1;
  }
}

// ---------- الرسم الكامل ----------
export function render(c, view, players, meId, live, t, hint) {
  const { scale, ox, oy, dpr } = view;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = '#14161f'; c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  c.setTransform(scale * dpr, 0, 0, scale * dpr, ox * dpr, oy * dpr);
  c.imageSmoothingEnabled = true;
  c.drawImage(staticCanvas, 0, 0, WORLD.w, WORLD.h);
  drawLive(c, live, t);
  // هدف الحركة
  const me = players.get(meId);
  if (me && me.path && me.path.length) {
    const g = me.path[me.path.length - 1];
    c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 2;
    c.beginPath(); c.ellipse(g.x, g.y, 10 + Math.sin(t / 150) * 2, 5, 0, 0, 7); c.stroke();
  }
  // الهوتسبوت القريب
  if (hint) {
    c.strokeStyle = 'rgba(92,242,160,0.9)'; c.lineWidth = 3; c.setLineDash([8, 6]);
    rr(c, hint.x - 6, hint.y - 6, hint.w + 12, hint.h + 12, 10); c.stroke(); c.setLineDash([]);
  }
  // الشخصيات مترتبة بالـ y عشان اللي قدام يغطي اللي ورا
  const list = [...players.values()].sort((a, b) => a.y - b.y);
  for (const p of list) drawCharacter(c, p, t, p.id === meId);
}

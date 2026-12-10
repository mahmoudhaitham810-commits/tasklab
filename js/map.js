// ============================================================
//  map.js: map logic. Collisions, rooms, seats and pathfinding
//  (no drawing here; that all lives in scene3d.js)
// ============================================================
import { WORLD, ROOMS, WALLS, FURNITURE, SEATS } from './config.js';

export const FOOT_R = 11;
const GRID = 20;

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
// move on x and y separately so the player slides along walls instead of stopping dead
export function moveWithCollision(p, dx, dy) {
  if (!blocked(p.x + dx, p.y)) p.x += dx;
  if (!blocked(p.x, p.y + dy)) p.y += dy;
}

export function roomAt(x, y) {
  for (const r of ROOMS) if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return r;
  return ROOMS[2];
}

const distToRect = (x, y, f) => Math.hypot(x - Math.max(f.x, Math.min(x, f.x + f.w)), y - Math.max(f.y, Math.min(y, f.y + f.h)));

// nearest thing you can interact with: a seat, sofa, bed, or a hotspot like the whiteboard
export function nearestInteractive(x, y, maxDist = 44) {
  let best = null, bestD = maxDist;
  for (const f of FURNITURE) {
    if (!f.hotspot && !f.seats) continue;
    const d = distToRect(x, y, f);
    if (d < bestD) { bestD = d; best = f; }
  }
  return best;
}

// nearest free seat on a given piece of furniture
export function freeSeatOf(f, x, y, taken) {
  const free = (f.seats || []).filter(s => !taken.has(s.id));
  free.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  return free[0] || null;
}
export const seatById = id => SEATS.find(s => s.id === id) || null;

// ---------- pathfinding (BFS on a grid) ----------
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
      if (dx && dy && (!walk[cy * GW + nx] || !walk[ny * GW + cx])) continue;
      prev[n] = c; q.push(n);
    }
  }
  if (prev[goal] === -1) return null;
  const cells = [];
  for (let c = goal; c !== start; c = prev[c]) cells.push(c);
  cells.reverse();
  const pts = cells.map(c => ({ x: (c % GW) * GRID + GRID / 2, y: ((c / GW) | 0) * GRID + GRID / 2 }));
  if (!blocked(tx, ty)) pts.push({ x: tx, y: ty });
  return smooth(pts, sx, sy);
}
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

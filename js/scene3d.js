// ============================================================
//  scene3d.js: the apartment in 3D with Three.js
//
//  Game logic (movement, collisions, pathfinding) stays 2D in map.js.
//  This file only draws: it takes x,y from the map and places things at x,z.
//  Keeping the two apart makes both simpler; plenty of games do the same.
// ============================================================
import * as THREE from './vendor/three.js';
import { GLTFLoader, cloneSkinned } from './vendor/three-addons.js';
import { WORLD, ROOMS, WALLS, FURNITURE, PX_PER_M, WALL_H } from './config.js';
import { studyBuilders } from './study3d.js';
import { drawLeaderboard } from './leaderboard3d.js';
import { makeAnimalClass } from './animal3d.js';

const S = 1 / PX_PER_M;               // pixels -> meters
const SCREEN_W = 3.5, SCREEN_H = SCREEN_W * 9 / 16; // the wall screen for screen sharing, in meters
const FACE = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 };
export const faceAngle = f => FACE[f] ?? 0;

// ---------- helpers ----------
const matCache = new Map();
function mat(color, extra = {}) {
  const key = color + JSON.stringify(extra);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...extra }));
  return matCache.get(key);
}
// box(width, height, depth) in meters, positioned by its base
function box(parent, w, h, d, color, x = 0, y = 0, z = 0, extra) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), color instanceof THREE.Material ? color : mat(color, extra));
  m.position.set(x, y + h / 2, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
function cyl(parent, rt, rb, h, color, x = 0, y = 0, z = 0, seg = 16) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color));
  m.position.set(x, y + h / 2, z); m.castShadow = m.receiveShadow = true;
  parent.add(m); return m;
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.userData = { canvas: c, ctx: c.getContext('2d') };
  if (draw) { draw(t.userData.ctx, w, h); t.needsUpdate = true; }
  return t;
}
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
// split text into lines no wider than maxW (by words)
function wrapText(c, text, maxW) {
  const lines = []; let line = '';
  for (const word of String(text).split(/\s+/)) {
    const t = line ? line + ' ' + word : word;
    if (line && c.measureText(t).width > maxW) { lines.push(line); line = word; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}
function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

// Every mesh is one draw call, and a phone slows down fast with hundreds of them.
// Furniture is built from many small boxes that never move, so inside one group the
// meshes that look alike are baked into a single mesh. Meshes whose materials differ
// only in colour count as alike: the colour moves into the vertices, and they share
// one white material. Anything in `keep` (chairs that swivel, the live screen) is
// left alone, with everything under it.
const _m4 = new THREE.Matrix4(), _inv = new THREE.Matrix4();
const sigCache = new WeakMap(), tintMats = new Map();
// what a material looks like apart from its colour; null = can't be tinted per vertex
function tintSig(m) {
  if (m.type !== 'MeshStandardMaterial' && m.type !== 'MeshBasicMaterial') return null;
  if (!sigCache.has(m)) {
    sigCache.set(m, [m.type, m.map?.uuid, m.alphaMap?.uuid, m.roughness, m.metalness, m.emissive?.getHex(), m.emissiveIntensity,
      m.transparent, m.opacity, m.side, m.flatShading, m.blending, m.depthWrite, m.toneMapped, m.alphaTest, m.vertexColors, m.colorWrite].join(','));
  }
  return sigCache.get(m);
}
function tintMat(m, sig) {
  if (!tintMats.has(sig)) { const t = m.clone(); t.color.set('#ffffff'); t.vertexColors = true; tintMats.set(sig, t); }
  return tintMats.get(sig);
}
function mergeStatic(group, keep = new Set()) {
  group.updateMatrixWorld(true);
  _inv.copy(group.matrixWorld).invert();
  const buckets = new Map();
  const walk = o => {
    if (keep.has(o)) return;
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && o.visible && o.geometry.attributes.position) {
      const noRay = o.raycast !== THREE.Mesh.prototype.raycast;
      const sig = o.material.vertexColors ? null : tintSig(o.material);
      const key = `${sig ?? o.material.uuid}|${o.castShadow}|${o.receiveShadow}|${noRay}|${o.renderOrder}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(o);
    }
    o.children.forEach(walk);
  };
  group.children.forEach(walk);
  const removed = [];
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const pos = [], nor = [], uv = [], col = [];
    const sig = list[0].material.vertexColors ? null : tintSig(list[0].material);
    for (const o of list) {
      const c = o.material.color;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      if (!g.attributes.normal) g.computeVertexNormals();
      _m4.multiplyMatrices(_inv, o.matrixWorld);
      g.applyMatrix4(_m4);
      const P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv?.array;
      const n = g.attributes.position.count;
      // a mirrored transform turns triangles inside out: swap two corners to fix the winding
      const flip = _m4.determinant() < 0;
      for (let i = 0; i < n; i++) {
        const j = flip ? i - (i % 3) + [0, 2, 1][i % 3] : i;
        pos.push(P[j * 3], P[j * 3 + 1], P[j * 3 + 2]);
        nor.push(N[j * 3], N[j * 3 + 1], N[j * 3 + 2]);
        uv.push(U ? U[j * 2] : 0, U ? U[j * 2 + 1] : 0);
        if (sig) col.push(c.r, c.g, c.b);
      }
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (sig) geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeBoundingSphere();
    const first = list[0], m = new THREE.Mesh(geo, sig ? tintMat(first.material, sig) : first.material);
    m.castShadow = first.castShadow; m.receiveShadow = first.receiveShadow; m.renderOrder = first.renderOrder;
    if (first.raycast !== THREE.Mesh.prototype.raycast) m.raycast = () => {};
    group.add(m);
    for (const o of list) { o.parent.remove(o); removed.push(o.geometry); }
  }
  // free the old geometry, unless a mesh that stayed still uses it (e.g. a cloned plant leaf)
  const used = new Set();
  group.traverse(o => o.geometry && used.add(o.geometry));
  for (const g of new Set(removed)) if (!used.has(g)) g.dispose();
}

// ---------- floors (drawn on a canvas and used as a texture) ----------
function drawFloor(c, r) {
  const { w, h } = r, R = rng(r.x * 7 + r.y * 13 + 1);
  const planks = { wood: ['#c99a6b', '#bb8b5c'], lightwood: ['#e4c49b', '#d7b48a'], darkwood: ['#8d6a4c', '#7d5c40'], walnut: ['#9a6a45', '#8a5d3b'] }[r.floor];
  if (planks) {
    const base = planks;
    const ph = 22;
    for (let yy = 0, row = 0; yy < h; yy += ph, row++) {
      let xx = -(row % 3) * 40;
      while (xx < w) {
        const len = 90 + R() * 80;
        c.fillStyle = R() > 0.5 ? base[0] : base[1]; c.fillRect(xx, yy, len, ph);
        c.fillStyle = 'rgba(0,0,0,0.10)'; c.fillRect(xx, yy, 1.5, ph);
        xx += len;
      }
      c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(0, yy + ph - 1.5, w, 1.5);
    }
  } else if (r.floor === 'checker') {
    const s = 40;
    for (let yy = 0; yy < h; yy += s) for (let xx = 0; xx < w; xx += s) {
      c.fillStyle = (xx / s + yy / s) % 2 ? '#2d3a5c' : '#3a4b75'; c.fillRect(xx, yy, s, s);
    }
  } else if (r.floor === 'kitchen') {
    const s = 60;
    for (let yy = 0; yy < h; yy += s) for (let xx = 0; xx < w; xx += s) {
      c.fillStyle = (xx / s + yy / s) % 2 ? '#d9dde3' : '#f2f4f7'; c.fillRect(xx, yy, s, s);
    }
  } else if (r.floor.startsWith('carpet')) {
    c.fillStyle = r.floor === 'carpet2' ? '#a9cfc4' : '#bcaedb'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) { c.fillStyle = R() > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(60,30,110,0.07)'; c.fillRect(R() * w, R() * h, 3, 3); }
  } else if (r.floor === 'tiles') {
    const s = 30; c.fillStyle = '#eef3f6'; c.fillRect(0, 0, w, h); c.fillStyle = '#cfdbe3';
    for (let xx = 0; xx < w; xx += s) c.fillRect(xx, 0, 2, h);
    for (let yy = 0; yy < h; yy += s) c.fillRect(0, yy, w, 2);
  }
  if (r.id !== 'hall') {
    c.font = '700 30px Cairo, sans-serif'; c.textAlign = 'center';
    c.fillStyle = r.floor === 'checker' ? 'rgba(255,255,255,0.12)' : 'rgba(40,30,60,0.14)';
    c.direction = 'rtl';
    c.fillText(`${r.name} ${r.emoji}`, w / 2, h - 18);
  }
}

// ---------- furniture ----------
// each builder fills a group centred on the footprint; W/D are width/depth in meters
const BUILD = {
  bookshelf(g, W, D) {
    box(g, W, 2.1, D, '#6b4a33');
    const R = rng(Math.round(W * 100));
    const cols = ['#e85d4a', '#5b8def', '#f2a93b', '#3fbf8f', '#9b6cf0', '#ef6f8e', '#2fb8d1'];
    for (let s = 0; s < 4; s++) {
      let x = -W / 2 + 0.06;
      while (x < W / 2 - 0.12) {
        const bw = 0.06 + R() * 0.07, bh = 0.3 + R() * 0.12;
        box(g, bw - 0.01, bh, 0.05, cols[(R() * cols.length) | 0], x + bw / 2, 0.12 + s * 0.5, D / 2 + 0.005);
        x += bw;
      }
    }
  },
  desk(g, W, D, f, api) {
    box(g, W, 0.06, D, '#946645', 0, 0.72);
    for (const [x, z] of [[-W / 2 + 0.08, -D / 2 + 0.08], [W / 2 - 0.08, -D / 2 + 0.08], [-W / 2 + 0.08, D / 2 - 0.08], [W / 2 - 0.08, D / 2 - 0.08]]) box(g, 0.07, 0.72, 0.07, '#6b4a33', x, 0, z);
    for (const sx of [-W / 4, W / 4]) {
      // open laptop, screen facing the chair
      box(g, 0.5, 0.025, 0.34, '#c5ccd8', sx, 0.78, 0.05);
      const scr = box(g, 0.5, 0.32, 0.02, '#2b2f3a', sx, 0.8, -0.13);
      scr.rotation.x = -0.25;
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.26), mat('#7fd0ff', { emissive: '#4aa8e8', emissiveIntensity: 0.8 }));
      glow.position.set(sx, 0.96, -0.115); glow.rotation.x = -0.25; g.add(glow);
      box(g, 0.24, 0.02, 0.3, '#f7f1e3', sx + 0.42, 0.78, 0.02);       // notebook
      // chair, in its own group so it can swivel towards the wall screen
      const chair = new THREE.Group();
      chair.position.set(sx, 0, D / 2 + 24 * S); g.add(chair);
      box(chair, 0.46, 0.07, 0.44, '#3a3f55', 0, 0.42, 0);
      box(chair, 0.46, 0.5, 0.07, '#4a5170', 0, 0.49, 0.2);
      cyl(chair, 0.03, 0.03, 0.42, '#2b2f3a', 0, 0, 0);
      const seat = f.seats?.find(st => Math.abs((st.x - (f.x + f.w / 2)) * S - sx) < 0.05);
      if (seat) api.chairs.set(seat.id, { g: chair, base: faceAngle(seat.face) });
    }
    // desk lamp
    cyl(g, 0.08, 0.1, 0.03, '#2b2f3a', 0, 0.78, -0.2); cyl(g, 0.015, 0.015, 0.35, '#2b2f3a', 0, 0.8, -0.2);
    const sh = cyl(g, 0.04, 0.12, 0.1, '#f2c14e', 0, 1.12, -0.2); sh.material = mat('#f2c14e', { emissive: '#f2c14e', emissiveIntensity: 0.4 });
  },
  plant(g, W) {
    cyl(g, W * 0.32, W * 0.25, 0.4, '#c0663c');
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(W * 0.48, 0), mat('#3fa565', { flatShading: true }));
    leaf.position.y = 0.8; leaf.castShadow = true; g.add(leaf);
    const l2 = leaf.clone(); l2.scale.setScalar(0.6); l2.position.set(0.1, 1.15, 0.05); l2.material = mat('#58c27f', { flatShading: true }); g.add(l2);
  },
  rug(g, W, D) {
    const t = canvasTex(380, 290, (c, w, h) => {
      c.fillStyle = '#4f5fc9'; rr(c, 0, 0, w, h, 24); c.fill();
      c.strokeStyle = '#f2c14e'; c.lineWidth = 6; rr(c, 16, 16, w - 32, h - 32, 16); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 3; rr(c, 32, 32, w - 64, h - 64, 10); c.stroke();
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: t, transparent: true }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.012; m.receiveShadow = true; g.add(m);
  },
  rug2(g, W, D) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32), mat('#f3d27a'));
    m.scale.set(W, D, 1); m.rotation.x = -Math.PI / 2; m.position.y = 0.012; m.receiveShadow = true; g.add(m);
  },
  tv(g, W, D, f, api) {
    box(g, W, 0.5, D, '#3b2a20');
    box(g, W * 0.86, 1.3, 0.08, '#0d0f14', 0, 0.75, -D / 2 + 0.06);
    const tex = canvasTex(640, 360);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.82, 1.2), new THREE.MeshBasicMaterial({ map: tex }));
    scr.position.set(0, 1.4, -D / 2 + 0.105); g.add(scr);
    api.tv = tex;
  },
  // The study room's one screen, on the north wall facing south into the room.
  // It shows the 7EdTech logo and the shared timer, or a live screen share.
  sharescreen(g, W, D, f, api) {
    const wall = -D / 2, y0 = 0.82;              // the wall is on the -z side of this footprint
    const frame = box(g, SCREEN_W + 0.12, SCREEN_H + 0.12, 0.06, '#121318', 0, y0 - 0.06, wall + 0.04);
    frame.material = mat('#121318', { roughness: 0.35, metalness: 0.4 });
    box(g, SCREEN_W * 0.5, 0.07, 0.09, '#23262f', 0, y0 - 0.2, wall + 0.06);   // soundbar
    const tex = canvasTex(1024, 576);
    const m = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN_W, SCREEN_H), m);
    scr.position.set(0, y0 + SCREEN_H / 2, wall + 0.075); g.add(scr);
    // a slim strip under the screen that always shows the timer, even during a share
    const stripTex = canvasTex(512, 48);
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.15), new THREE.MeshBasicMaterial({ map: stripTex, toneMapped: false }));
    strip.position.set(0, y0 - 0.13, wall + 0.106); g.add(strip);
    const led = new THREE.Mesh(new THREE.CircleGeometry(0.025, 16), new THREE.MeshBasicMaterial({ color: '#3a3f55' }));
    led.position.set(SCREEN_W / 2 - 0.08, y0 - 0.03, wall + 0.075); g.add(led); // red while someone is sharing
    // a soft glow on the wall around the screen, so it feels lit
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN_W + 1.4, SCREEN_H + 1.0), new THREE.MeshBasicMaterial({ map: haloTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.35, toneMapped: false }));
    halo.position.set(0, y0 + SCREEN_H / 2, wall + 0.012); halo.raycast = () => {}; g.add(halo);
    api.share = { tex, mat: m, mesh: scr, led, strip: stripTex, halo: halo.material, video: null, videoTex: null, key: null, stripKey: null };
  },
  speaker(g, W, D) {
    box(g, W, 1.0, D, '#23262f');
    for (const [y, r] of [[0.75, 0.09], [0.35, 0.15]]) {
      const c = new THREE.Mesh(new THREE.CircleGeometry(r, 20), mat('#3c4150')); c.position.set(0, y, D / 2 + 0.003); g.add(c);
    }
  },
  coffeetable(g, W, D) {
    box(g, W, 0.06, D, '#85603f', 0, 0.38);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(g, 0.06, 0.38, 0.06, '#6b4a33', x * (W / 2 - 0.08), 0, z * (D / 2 - 0.08));
    cyl(g, 0.06, 0.05, 0.12, '#ffffff', -0.6, 0.44, 0);
    box(g, 0.4, 0.04, 0.3, '#e85d4a', 0.4, 0.44, 0);
  },
  sofa(g, W, D) {
    box(g, W, 0.42, D, '#c0403c');
    box(g, W, 0.55, 0.24, '#d9534f', 0, 0.42, D / 2 - 0.12);
    for (const x of [-W / 2 + 0.12, W / 2 - 0.12]) box(g, 0.24, 0.3, D, '#d9534f', x, 0.42, 0);
    for (let i = 0; i < 3; i++) box(g, (W - 0.5) / 3 - 0.04, 0.1, D - 0.3, '#e8726e', -W / 2 + 0.25 + (i + 0.5) * ((W - 0.5) / 3), 0.42, -0.1);
  },
  armchair(g, W, D, f) {
    box(g, W, 0.42, D, '#3fa58a');
    const bx = f.flip ? -W / 2 + 0.125 : W / 2 - 0.125;
    box(g, 0.25, 0.55, D, '#56c2a5', bx, 0.42, 0);
    for (const z of [-D / 2 + 0.1, D / 2 - 0.1]) box(g, W, 0.25, 0.2, '#56c2a5', 0, 0.42, z);
  },
  lamp(g) {
    cyl(g, 0.18, 0.2, 0.04, '#2b2f3a'); cyl(g, 0.02, 0.02, 1.5, '#2b2f3a', 0, 0.04);
    const shade = cyl(g, 0.15, 0.3, 0.35, '#f6d365', 0, 1.45); shade.material = mat('#f6d365', { emissive: '#f6c445', emissiveIntensity: 0.7 });
  },
  arcade(g, W, D, f) {
    box(g, W, 1.75, D, f.color);
    box(g, W - 0.1, 0.12, 0.3, '#2b2f3a', 0, 1.0, D / 2 + 0.1);
    const t = canvasTex(64, 64, (c) => { c.fillStyle = '#11131a'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#5cf2a0'; c.fillRect(12, 30, 10, 8); c.fillStyle = '#ff6b9a'; c.fillRect(38, 18, 10, 8); c.fillStyle = '#f2c14e'; c.fillRect(28, 44, 6, 6); });
    t.magFilter = THREE.NearestFilter;
    const s = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.2, 0.55), new THREE.MeshBasicMaterial({ map: t }));
    s.position.set(0, 1.4, D / 2 + 0.005); g.add(s);
  },
  gametable(g, W, D) {
    box(g, W, 0.06, D, '#1f6f4a', 0, 0.72);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(g, 0.07, 0.72, 0.07, '#2b2f3a', x * (W / 2 - 0.1), 0, z * (D / 2 - 0.1));
    const t = canvasTex(256, 160, (c, w, h) => {
      c.fillStyle = '#1f6f4a'; c.fillRect(0, 0, w, h); c.strokeStyle = '#fff'; c.lineWidth = 4; c.strokeRect(10, 10, w - 20, h - 20);
      c.font = 'bold 70px sans-serif'; c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText('X O', w / 2, h / 2 + 25);
    });
    const top = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.04, D - 0.04), new THREE.MeshStandardMaterial({ map: t }));
    top.rotation.x = -Math.PI / 2; top.position.y = 0.785; g.add(top);
    for (const x of [-W / 2 - 0.32, W / 2 + 0.32]) { box(g, 0.42, 0.07, 0.42, '#f2a93b', x, 0.42, 0); cyl(g, 0.03, 0.03, 0.42, '#2b2f3a', x, 0, 0); }
  },
  counter(g, W, D) {
    box(g, W, 0.9, D, '#d7dce5');
    box(g, 0.3, 0.35, 0.3, '#2b2f3a', -W / 2 + 0.3, 0.9, 0);
    cyl(g, 0.05, 0.04, 0.1, '#ffffff', 0.3, 0.9, 0.05); cyl(g, 0.05, 0.04, 0.1, '#ffffff', 0.55, 0.9, 0.05);
  },
  fridge(g, W, D) { box(g, W, 1.85, D, '#eef2f7'); box(g, 0.03, 0.4, 0.04, '#9aa7b8', W / 2 - 0.12, 1.2, D / 2 + 0.02); },
  beanbag(g, W, D, f) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), mat(f.color));
    m.scale.set(W, 0.6, D); m.position.y = 0.2; m.castShadow = m.receiveShadow = true; g.add(m);
  },
  bed(g, W, D, f) {
    box(g, W, 0.35, D, '#6b4a33');
    box(g, W - 0.08, 0.2, D - 0.08, '#f4f1ea', 0, 0.35);
    box(g, W + 0.04, 0.95, 0.1, '#5e3e28', 0, 0, -D / 2);              // headboard
    box(g, W * 0.7, 0.12, 0.38, '#ffffff', 0, 0.55, -D / 2 + 0.32);    // pillow
    box(g, W - 0.04, 0.08, D * 0.58, f.color, 0, 0.55, D * 0.2);       // blanket
  },
  nightstand(g, W, D) {
    box(g, W, 0.55, D, '#85603f');
    const l = cyl(g, 0.08, 0.12, 0.2, '#f6d365', 0, 0.55); l.material = mat('#f6d365', { emissive: '#f6c445', emissiveIntensity: 0.6 });
  },
  wardrobe(g, W, D, f) {
    if (f.flip) g.rotation.y = Math.PI;
    box(g, W, 2.1, D, '#7a5235');
    box(g, 0.02, 2.0, 0.02, '#5e3e28', -W / 2 - 0.005, 0.05, 0).scale.set(1, 1, 1);
    box(g, 0.03, 0.3, 0.05, '#e8c27a', -W / 2 - 0.02, 1.0, -0.12); box(g, 0.03, 0.3, 0.05, '#e8c27a', -W / 2 - 0.02, 1.0, 0.12);
  },
  bathmat(g, W, D) { box(g, W, 0.015, D, '#7fd0c4'); },
  toilet(g, W, D) {
    box(g, W * 0.8, 0.45, 0.2, '#ffffff', 0, 0.3, -D / 2 + 0.1);
    const b = cyl(g, 0.22, 0.17, 0.42, '#ffffff', 0, 0, 0.1); b.scale.z = 1.2;
    cyl(g, 0.21, 0.21, 0.03, '#e9eef3', 0, 0.42, 0.1);
  },
  sink(g, W, D) {
    box(g, W, 0.85, D, '#ffffff');
    const basin = cyl(g, 0.22, 0.18, 0.06, '#cfe3ef', 0, 0.82, 0.02); basin.scale.z = 0.7;
    box(g, 0.04, 0.2, 0.04, '#9aa7b8', 0, 0.85, -D / 2 + 0.08);
    box(g, W * 0.8, 0.7, 0.03, '#bfe4f5', 0, 1.2, -D / 2 - 0.01, { metalness: 0.6, roughness: 0.15 });
  },
  kitchencounter(g, W, D) {
    box(g, W, 0.9, D, '#e9e4dc');
    box(g, W + 0.04, 0.05, D + 0.04, '#3b3f4e', 0, 0.9);                 // countertop
    for (let x = -W / 2 + 0.45; x < W / 2 - 0.2; x += 0.6) box(g, 0.5, 0.7, 0.02, '#d6cfc3', x, 0.1, D / 2 + 0.01); // cabinet doors
    box(g, 0.7, 0.03, 0.5, '#1d2030', -W / 4, 0.95, 0);                    // stove
    for (const [x, z] of [[-0.15, -0.12], [0.15, -0.12], [-0.15, 0.12], [0.15, 0.12]]) cyl(g, 0.08, 0.08, 0.01, '#444a5c', -W / 4 + x, 0.98, z);
    const sink = box(g, 0.6, 0.02, 0.4, '#c5ccd8', W / 4, 0.95, 0); sink.material = mat('#c5ccd8', { metalness: 0.6, roughness: 0.3 });
    box(g, 0.04, 0.3, 0.04, '#9aa7b8', W / 4, 0.95, -0.18);
    box(g, W, 0.7, 0.35, '#e9e4dc', 0, 1.6, -D / 2 + 0.175);              // wall cabinets
    cyl(g, 0.12, 0.12, 0.3, '#e85d4a', 0.3, 0.95, 0.05);                  // kettle
  },
  island(g, W, D, f) {
    box(g, W, 1.0, D, '#6b4a33');
    box(g, W + 0.1, 0.06, D + 0.2, '#f2f4f7', 0, 1.0);
    for (const s of f.seats) {                                             // bar stools
      const sx = s.x * S - (f.x + f.w / 2) * S, sz = s.y * S - (f.y + f.h / 2) * S;
      cyl(g, 0.2, 0.2, 0.06, '#2b2f3a', sx, 0.72, sz); cyl(g, 0.03, 0.03, 0.72, '#9aa7b8', sx, 0, sz); cyl(g, 0.18, 0.2, 0.03, '#9aa7b8', sx, 0, sz);
    }
    for (const x of [-0.6, 0.1, 0.8]) cyl(g, 0.1, 0.08, 0.08, '#f2a93b', x, 1.06, 0);   // fruit
  },
  diningtable(g, W, D, f) {
    box(g, W, 0.06, D, '#85603f', 0, 0.74);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(g, 0.08, 0.74, 0.08, '#5e3e28', x * (W / 2 - 0.12), 0, z * (D / 2 - 0.12));
    for (const s of f.seats) {
      const sx = s.x * S - (f.x + f.w / 2) * S, sz = s.y * S - (f.y + f.h / 2) * S, back = s.face === 'n' ? 1 : -1;
      box(g, 0.44, 0.06, 0.42, '#d7b48a', sx, 0.44, sz);
      for (const [lx, lz] of [[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.17], [0.18, 0.17]]) box(g, 0.04, 0.44, 0.04, '#5e3e28', sx + lx, 0, sz + lz);
      box(g, 0.44, 0.55, 0.05, '#d7b48a', sx, 0.5, sz + back * 0.2);
      // plates
      cyl(g, 0.13, 0.11, 0.015, '#ffffff', sx, 0.8, sz - back * 0.75 * (D / 2) / 1);
    }
    cyl(g, 0.07, 0.07, 0.25, '#c8e6ff', 0, 0.8, 0);
  },
  pingpong(g, W, D) {
    box(g, W, 0.05, D, '#1f5fa8', 0, 0.74);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(g, 0.06, 0.74, 0.06, '#2b2f3a', x * (W / 2 - 0.15), 0, z * (D / 2 - 0.15));
    box(g, 0.02, 0.16, D + 0.1, '#ffffff', 0, 0.79, 0);
    box(g, W, 0.006, 0.02, '#ffffff', 0, 0.791, 0);
  },
  bathtub(g, W, D) {
    box(g, W, 0.55, D, '#ffffff');
    const w = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.25, D - 0.25), mat('#9fd8f2', { transparent: true, opacity: 0.85 }));
    w.rotation.x = -Math.PI / 2; w.position.y = 0.56; g.add(w);
  },
};

let haloCache = null;
function haloTex() {
  haloCache ??= canvasTex(256, 160, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(120,160,255,0.9)'); g.addColorStop(1, 'rgba(120,160,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
  return haloCache;
}

// ---------- block character: Minecraft-style, your photo as the face ----------
const SKIN = '#e8b48a', PANTS = '#2c3a66';

function sampleColor(img, x, y, w, h) {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 8;
    const k = c.getContext('2d'); k.drawImage(img, x, y, w, h, 0, 0, 8, 8);
    const d = k.getImageData(0, 0, 8, 8).data; let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4; return `rgb(${r / n | 0},${g / n | 0},${b / n | 0})`;
  } catch { return null; }
}

class Character {
  constructor(scene) {
    this.root = new THREE.Group();
    this.body = new THREE.Group();               // this is what tips over when lying down
    this.root.add(this.body);
    this.buildBody();
    this.buildCommon(scene);
  }

  // blocky body
  buildBody() {
    this.shirt = new THREE.MeshStandardMaterial({ color: '#5b8def', roughness: 0.9 });
    const pants = mat(PANTS), skin = mat(SKIN), shoes = mat('#3b3b3b');
    const part = (w, h, d, m, x, y, z) => { const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); p.position.set(x, y, z); p.castShadow = true; return p; };
    // legs pivot at the hip
    this.legs = [-0.12, 0.12].map(x => {
      const piv = new THREE.Group(); piv.position.set(x, 0.72, 0);
      piv.add(part(0.23, 0.62, 0.25, pants, 0, -0.31, 0), part(0.24, 0.1, 0.27, shoes, 0, -0.67, 0.01));
      this.body.add(piv); return piv;
    });
    this.torso = part(0.5, 0.68, 0.27, this.shirt, 0, 1.06, 0); this.body.add(this.torso);
    this.arms = [-0.36, 0.36].map(x => {
      const piv = new THREE.Group(); piv.position.set(x, 1.36, 0);
      piv.add(part(0.2, 0.36, 0.23, this.shirt, 0, -0.16, 0), part(0.19, 0.32, 0.22, skin, 0, -0.5, 0));
      this.body.add(piv); return piv;
    });
    // head: six faces, the front one is the photo
    this.faceMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 });
    this.sideMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });
    this.hairMat = new THREE.MeshStandardMaterial({ color: '#4a3020', roughness: 0.9 });
    this.head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 0.48),
      [this.sideMat, this.sideMat, this.hairMat, skin, this.faceMat, this.hairMat]);
    this.head.position.y = 1.65; this.head.castShadow = true;
    this.body.add(this.head);
  }

  // shared by every character type: speaking ring, name tag, chat bubble
  buildCommon(scene) {
    // green ring while talking
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 32), new THREE.MeshBasicMaterial({ color: '#5cf2a0', transparent: true, opacity: 0.9 }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.02; this.ring.visible = false;
    this.root.add(this.ring);
    this.meRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.47, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6 }));
    this.meRing.rotation.x = -Math.PI / 2; this.meRing.position.y = 0.015; this.meRing.visible = false;
    this.root.add(this.meRing);
    // name tag above the head
    this.tagTex = canvasTex(512, 96);
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tagTex, depthTest: false, transparent: true }));
    this.tag.renderOrder = 10; this.tag.scale.set(2.0, 0.375, 1); this.tag.position.y = 2.25;
    this.root.add(this.tag);
    this.bubbleTex = canvasTex(512, 96);
    this.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.bubbleTex, depthTest: false, transparent: true }));
    this.bubble.renderOrder = 11; this.bubble.scale.set(2.4, 0.45, 1); this.bubble.position.y = 2.7; this.bubble.visible = false;
    this.root.add(this.bubble);
    // the dhikr reminder above every head (see deen.js), shown for a minute every 5 minutes
    this.dhikrTex = canvasTex(640, 96);
    this.dhikr = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dhikrTex, depthTest: false, transparent: true }));
    this.dhikr.renderOrder = 11; this.dhikr.scale.set(2.6, 0.39, 1); this.dhikr.visible = false;
    this.root.add(this.dhikr);
    this.floaters = [];
    this.angle = 0;
    scene.add(this.root);
  }

  setAvatar(img, mirror) {
    if (this.img === img) return;
    this.img = img;
    const apply = () => {
      const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace;
      t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
      this.photoTex?.dispose(); this.sideMat.map?.dispose();
      this.photoTex = t;
      if (!this.videoTex) { this.faceMat.map = t; this.faceMat.needsUpdate = true; }
      // hair colour from the top of the photo, skin from the middle, so the sides of the head match
      const hair = sampleColor(img, 0, 0, img.width, img.height * 0.15) || '#4a3020';
      const skin = sampleColor(img, img.width * 0.3, img.height * 0.45, img.width * 0.4, img.height * 0.3) || SKIN;
      this.hairMat.color.set(hair);
      const side = canvasTex(16, 16, c => { c.fillStyle = skin; c.fillRect(0, 0, 16, 16); c.fillStyle = hair; c.fillRect(0, 0, 16, 5); c.fillRect(0, 5, 3, 3); c.fillRect(13, 5, 3, 3); });
      side.magFilter = THREE.NearestFilter;
      this.sideMat.map = side; this.sideMat.needsUpdate = true;
    };
    img.complete && img.naturalWidth ? apply() : img.addEventListener('load', apply, { once: true });
  }

  setVideo(video, mirror) {
    if (this.video === video) return;
    this.video = video;
    this.videoTex?.dispose();
    if (video) {
      const t = new THREE.VideoTexture(video); t.colorSpace = THREE.SRGBColorSpace;
      // crop a centred square out of the video
      const fit = () => { const vw = video.videoWidth || 4, vh = video.videoHeight || 3, k = Math.min(vw, vh); t.repeat.set((k / vw) * (mirror ? -1 : 1), k / vh); t.offset.set(mirror ? 1 - (1 - k / vw) / 2 : (1 - k / vw) / 2, (1 - k / vh) / 2); };
      fit(); video.addEventListener('loadedmetadata', fit);
      this.videoTex = t; this.faceMat.map = t;
    } else { this.videoTex = null; this.faceMat.map = this.photoTex || null; }
    this.faceMat.needsUpdate = true;
  }

  drawTag(p, isMe) {
    const key = [p.name, p.tasksDone, p.tasksTotal, p.owner, p.speaking, p.micOn, p.hasMic, isMe, p.pose].join('|');
    if (key === this.tagKey) return; this.tagKey = key;
    const { ctx: c, canvas } = this.tagTex.userData;
    c.clearRect(0, 0, canvas.width, canvas.height);
    let label = (p.owner ? '👑 ' : '') + (p.name || '...');
    if (p.tasksTotal) label += `  ✅ ${p.tasksDone}/${p.tasksTotal}`;
    if (p.hasMic && !p.micOn) label += '  🔇';
    if (p.pose === 'lie') label += '  💤';
    c.font = '700 38px Cairo, sans-serif'; c.textAlign = 'center'; c.direction = 'rtl';
    const w = Math.min(500, c.measureText(label).width + 44);
    c.fillStyle = isMe ? 'rgba(91,141,239,0.95)' : 'rgba(18,20,32,0.82)';
    rr(c, 256 - w / 2, 14, w, 64, 32); c.fill();
    if (p.speaking) { c.strokeStyle = '#5cf2a0'; c.lineWidth = 6; rr(c, 256 - w / 2, 14, w, 64, 32); c.stroke(); }
    c.fillStyle = '#fff'; c.fillText(label, 256, 60, 456);
    this.tagTex.needsUpdate = true;
  }

  drawBubble(text) {
    if (text === this.bubbleText) return; this.bubbleText = text;
    const { ctx: c, canvas } = this.bubbleTex.userData;
    c.clearRect(0, 0, canvas.width, canvas.height);
    if (!text) return;
    c.font = '600 34px Cairo, sans-serif'; c.textAlign = 'center'; c.direction = /[\u0600-\u06FF]/.test(text) ? 'rtl' : 'ltr';
    const t = text.length > 34 ? text.slice(0, 34) + '…' : text;
    const w = Math.min(500, c.measureText(t).width + 40);
    c.fillStyle = '#fff'; rr(c, 256 - w / 2, 6, w, 66, 22); c.fill();
    c.beginPath(); c.moveTo(244, 72); c.lineTo(268, 72); c.lineTo(256, 90); c.fill();
    c.fillStyle = '#1d2030'; c.fillText(t, 256, 52);
    this.bubbleTex.needsUpdate = true;
  }

  drawDhikr(text) {
    if (text === this.dhikrText) return; this.dhikrText = text;
    const { ctx: c, canvas } = this.dhikrTex.userData;
    c.clearRect(0, 0, canvas.width, canvas.height);
    if (!text) return;
    c.font = '700 38px Cairo, sans-serif'; c.textAlign = 'center'; c.direction = 'rtl';
    const w = Math.min(628, c.measureText(text).width + 56);
    c.fillStyle = '#0a0c1e'; rr(c, 320 - w / 2, 14, w, 70, 35); c.fill();          // hard shadow
    c.fillStyle = '#1f8a5b'; rr(c, 320 - w / 2, 8, w, 70, 35); c.fill();
    c.strokeStyle = '#0a0c1e'; c.lineWidth = 4; rr(c, 320 - w / 2, 8, w, 70, 35); c.stroke();
    c.fillStyle = '#fff'; c.fillText(text, 320, 57, w - 40);
    this.dhikrTex.needsUpdate = true;
  }

  float(emoji, now) {
    const t = canvasTex(128, 128, (c) => { c.font = '96px sans-serif'; c.textAlign = 'center'; c.fillText(emoji, 64, 100); });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
    s.renderOrder = 12; s.scale.set(0.6, 0.6, 1); s.position.set((Math.random() - 0.5) * 0.4, 2.3, 0);
    this.root.add(s); this.floaters.push({ s, at: now });
  }

  tagHeight(p) { return p.pose === 'lie' ? 1.25 : p.pose === 'sit' ? 2.0 : 2.25; }

  // poses for the block character: walking / sitting / lying
  applyPose(p, dt, now) {
    this.shirt.color.set(p.color || '#5b8def');
    const sw = p.moving && !p.pose ? Math.sin(p.walkT * 11) * 0.7 : 0;
    if (p.pose === 'sit') {
      this.body.rotation.x = 0; this.body.position.set(0, -0.27, 0);
      this.legs.forEach(l => (l.rotation.x = -Math.PI / 2));
      const tap = p.act === 'type' || p.act === 'write';
      this.arms.forEach((a, i) => (a.rotation.x = (p.act === 'read' ? -1.4 : -0.9) + (tap && (p.act === 'type' || i === 1) ? Math.sin(now / 90 + i * 2) * 0.12 : 0)));
    } else if (p.pose === 'lie') {
      this.body.rotation.x = -Math.PI / 2; this.body.position.set(0, 0.78, 0);
      this.legs.forEach(l => (l.rotation.x = 0)); this.arms.forEach(a => (a.rotation.x = 0));
    } else {
      this.body.rotation.x = 0; this.body.position.set(0, p.moving ? Math.abs(Math.sin(p.walkT * 11)) * 0.04 : 0, 0);
      this.legs[0].rotation.x = sw; this.legs[1].rotation.x = -sw;
      this.arms[0].rotation.x = -sw; this.arms[1].rotation.x = sw;
    }
  }

  update(p, dt, now, isMe) {
    // jump: a simple arc (j goes 0 -> 1)
    const jumpY = p.jump > 0 && !p.pose ? Math.sin(Math.min(1, p.jump) * Math.PI) * 0.45 : 0;
    this.root.position.set(p.x * S, jumpY, p.y * S);
    // turn towards the heading smoothly, the short way round
    let diff = (p.angle ?? 0) - this.angle;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.angle += diff * Math.min(1, dt * 12);
    this.root.rotation.y = this.angle;
    this.meRing.visible = isMe && !p.pose && overviewOn;
    this.tag.visible = !isMe || overviewOn; // no name tag over my own head in third person
    this.ring.visible = !!p.speaking && !p.pose;
    this.applyPose(p, dt, now);
    const tagY = this.tagHeight(p);
    this.tag.position.y = tagY;
    this.bubble.position.y = tagY + 0.45;
    // sprites rotate with the root, so keep them upright
    this.drawTag(p, isMe);
    const showBubble = p.bubble && p.bubble.until > now;
    this.bubble.visible = !!showBubble;
    this.drawBubble(showBubble ? p.bubble.text : '');
    this.dhikr.visible = !!headDhikr;
    this.drawDhikr(headDhikr || '');
    // above the name tag and the chat bubble (my own tag is hidden, so mine sits lower)
    if (headDhikr) this.dhikr.position.y = tagY + (this.tag.visible ? 0.45 : 0) + (showBubble ? 0.5 : 0);
    if (p.emojis) { for (const e of p.emojis) if (!e.shown) { e.shown = true; this.float(e.e, now); } }
    this.floaters = this.floaters.filter(f => {
      const k = (now - f.at) / 2200;
      if (k >= 1) { this.root.remove(f.s); f.s.material.map.dispose(); f.s.material.dispose(); return false; }
      f.s.position.y = tagY + 0.3 + k * 1.2; f.s.material.opacity = 1 - k; return true;
    });
  }

  // free what this character owns. Geometry cloned from the shared human model and the
  // cached furniture materials are used by others, so those stay.
  dispose(scene) {
    scene.remove(this.root);
    this.mixer?.stopAllAction(); this.mixer?.uncacheRoot(this.model);
    const shared = new Set(matCache.values());
    const texs = new Set([this.photoTex, this.videoTex]);
    this.root.traverse(o => {
      if (o.geometry && !this.sharedGeo?.has(o.geometry)) o.geometry.dispose();
      for (const m of [].concat(o.material || [])) {
        if (shared.has(m)) continue;
        if (m.map) texs.add(m.map);
        m.dispose();
      }
    });
    for (const t of texs) t?.dispose();
  }
}

// ============================================================
//  Realistic character: a rigged mannequin with real animations and your photo as the face.
//  The model and its clips (idle / walk / run) come from one GLB and play through an
//  AnimationMixer. Sitting and lying are done by rotating bones by hand.
// ============================================================
let humanBase = null;
let faceMask = null;
function roundMask() {
  // white mask with rounded corners; alphaTest cuts the rest so the photo looks round
  faceMask ??= canvasTex(128, 128, (c) => { c.fillStyle = '#000'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#fff'; rr(c, 6, 6, 116, 116, 40); c.fill(); });
  return faceMask;
}

const _q = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _axis = new THREE.Vector3();
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0);

class HumanCharacter extends Character {
  constructor(scene, base) { super(scene, base); }
  buildBody() {}
  buildCommon(scene) {
    super.buildCommon(scene);
    const base = humanBase;
    const model = cloneSkinned(base.scene);
    this.bones = {};
    this.sharedGeo = new Set();
    this.surface = []; this.joints = [];
    model.traverse(o => {
      if (o.isBone) this.bones[o.name.replace(/^mixamorig:?/, '')] = o;
      if (o.isMesh) {
        this.sharedGeo.add(o.geometry);
        o.castShadow = true; o.frustumCulled = false;
        o.material = o.material.clone();
        // the grey joints vs the coloured body: told apart by material name (the mesh's own node has no name)
        (o.material.name.includes('Joints') || o.parent?.name.includes('Joints') ? this.joints : this.surface).push(o.material);
      }
    });
    this.joints.forEach(m => m.color.set('#2a2e40'));
    this.body.add(model);
    this.model = model;
    this.mixer = new THREE.AnimationMixer(model);
    const clip = n => base.animations.find(a => a.name === n);
    this.actions = { idle: this.mixer.clipAction(clip('idle')), walk: this.mixer.clipAction(clip('walk')), run: this.mixer.clipAction(clip('run')) };
    for (const a of Object.values(this.actions)) a.play();
    this.actions.walk.setEffectiveWeight(0); this.actions.run.setEffectiveWeight(0);
    this.walkW = 0; this.runW = 0;
    // face: a small rounded plate attached to the head bone, so it follows the walk cycle
    this.faceMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, alphaMap: roundMask(), alphaTest: 0.5 });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.25), this.faceMat);
    model.updateMatrixWorld(true);
    face.position.set(0, 1.68, 0.125);
    this.root.add(face); this.root.updateMatrixWorld(true);
    this.bones.Head.attach(face);
    this.face = face;
    // props for studying: an open book held in front of the chest, and a pen in the right hand
    this.book = new THREE.Group();
    const cover = new THREE.MeshStandardMaterial({ color: '#2f6fd6', roughness: 0.8 });
    const paper = new THREE.MeshStandardMaterial({ color: '#f4f1e8', roughness: 0.95 });
    for (const sx of [-1, 1]) {
      const half = new THREE.Group(); half.rotation.y = sx * 0.28;
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.21, 0.01), cover); c.position.x = sx * 0.075; half.add(c);
      const pg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.012), paper); pg.position.set(sx * 0.074, 0, 0.008); half.add(pg);
      this.book.add(half);
    }
    this.book.position.set(0, 0.86, 0.36); this.book.rotation.x = -0.95; this.book.visible = false;
    this.root.add(this.book);
    this.pen = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.14, 6), new THREE.MeshStandardMaterial({ color: '#1d2030' }));
    this.pen.position.set(0, 0.09, 0.03); this.pen.rotation.x = 0.5; this.pen.visible = false;
    this.bones.RightHand.add(this.pen);
  }
  setAvatar(img) {
    if (this.img === img) return;
    this.img = img;
    const apply = () => {
      const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4; t.needsUpdate = true; // stays sharp when you look at the face from the side
      this.photoTex?.dispose();
      this.photoTex = t;
      if (!this.videoTex) { this.faceMat.map = t; this.faceMat.needsUpdate = true; }
    };
    img.complete && img.naturalWidth ? apply() : img.addEventListener('load', apply, { once: true });
  }
  tagHeight(p) { return p.pose === 'lie' ? 1.2 : p.pose === 'sit' ? 1.75 : 2.15; }
  applyPose(p, dt, now) {
    const col = p.color || '#5b8def';
    this.surface.forEach(m => m.color.set(col));
    // blend between idle, walk and run (Shift)
    const moving = p.moving && !p.pose;
    const k = Math.min(1, dt * 8);
    this.walkW += ((moving && !p.running ? 1 : 0) - this.walkW) * k;
    this.runW += ((moving && p.running ? 1 : 0) - this.runW) * k;
    this.actions.walk.setEffectiveWeight(this.walkW);
    this.actions.run.setEffectiveWeight(this.runW);
    this.actions.idle.setEffectiveWeight(Math.max(0, 1 - this.walkW - this.runW));
    this.actions.walk.timeScale = 1.5;
    this.mixer.update(dt);
    const b = this.bones;
    if (p.pose === 'sit') {
      // bend the legs: thighs forward 90 degrees, knees down 90, and drop the body to seat height
      for (const side of ['Left', 'Right']) { b[side + 'UpLeg'].rotateX(-Math.PI / 2); b[side + 'Leg'].rotateX(Math.PI / 2); }
      this.body.rotation.x = 0; this.body.position.set(0, -0.56, -0.05);
      this.studyPose(p.act, now);
    } else if (p.pose === 'lie') {
      this.body.rotation.x = -Math.PI / 2; this.body.position.set(0, 0.74, 0);
    } else {
      this.body.rotation.x = 0; this.body.position.set(0, 0, 0);
    }
    if (p.pose !== 'sit') this.book.visible = this.pen.visible = false;
  }
  // What the hands do while seated at a desk.
  //   type  -> both hands on the keyboard, fingers tapping
  //   write -> head down, right hand moving a pen over the paper
  //   read  -> holding an open book in front of the chest
  // Bones are rotated after mixer.update(), so these add on top of the idle clip.
  // Rotate a bone around an axis given in the character's own space
  // (x = its right, y = up, z = forward). The rig's local bone axes are
  // awkward to reason about, so poses are written in body terms instead.
  // Negative angle around x swings a hanging arm forward.
  turn(name, axis, angle) {
    const bone = this.bones[name];
    bone.parent.getWorldQuaternion(_pq).invert();
    _axis.copy(axis).applyQuaternion(this.root.quaternion).applyQuaternion(_pq);
    bone.quaternion.premultiply(_q.setFromAxisAngle(_axis, angle));
    bone.updateMatrixWorld(true);
  }
  studyPose(act, now) {
    this.book.visible = act === 'read';
    this.pen.visible = act === 'write';
    if (!act) return;
    this.root.updateMatrixWorld(true);
    const t = now / 1000;
    if (act === 'read') {
      // both hands up in front of the chest, holding the book
      for (const side of ['Left', 'Right']) { this.turn(side + 'Arm', AX, -0.45); this.turn(side + 'ForeArm', AX, -1.6); }
      this.turn('Neck', AX, 0.3 + Math.sin(t * 0.7) * 0.03);
    } else if (act === 'type') {
      // forearms level over the keyboard, hands tapping
      this.turn('LeftArm', AX, -0.55); this.turn('RightArm', AX, -0.55);
      this.turn('LeftForeArm', AX, -1.0 + Math.sin(t * 11) * 0.05);
      this.turn('RightForeArm', AX, -1.0 + Math.sin(t * 11 + 1.7) * 0.05);
      this.bones.LeftHand.rotateX(Math.sin(t * 17) * 0.15);
      this.bones.RightHand.rotateX(Math.sin(t * 15 + 1) * 0.15);
      this.turn('Neck', AX, 0.1);
    } else {
      // writing: head down, the right hand draws small loops on the paper and pauses now and then
      const busy = Math.sin(t * 0.9) > -0.6 ? 1 : 0;
      this.turn('LeftArm', AX, -0.75); this.turn('LeftForeArm', AX, -0.75);
      this.turn('RightArm', AX, -0.8); this.turn('RightForeArm', AX, -0.7 + Math.cos(t * 7) * 0.05 * busy);
      this.turn('RightForeArm', AY, Math.sin(t * 7) * 0.08 * busy);
      this.turn('Neck', AX, 0.4);
    }
  }
}

// the study room's furniture and the animal characters live in their own files
const kit = { THREE, mat, box, cyl, canvasTex, rng, S, faceAngle, matCache };
Object.assign(BUILD, studyBuilders(kit));
const AnimalCharacter = makeAnimalClass(Character, kit);

// A portrait of an animal for the character pickers, rendered once per look and cached.
// One small offscreen renderer is shared by all portraits.
const portraits = new Map();
let portraitKit = null;
export function animalPortrait(species, acc = 'none', color = '#5b8def') {
  const key = `${species}|${acc}|${color}`;
  if (portraits.has(key)) return portraits.get(key);
  try {
    if (!portraitKit) {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 192;
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
      renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight('#fff4e6', '#6a5a70', 2.2));
      const sun = new THREE.DirectionalLight('#ffe2b8', 2.2); sun.position.set(1.5, 3, 3); scene.add(sun);
      const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
      camera.position.set(0.32, 1.42, 1.35); camera.lookAt(0, 1.24, 0);
      portraitKit = { canvas, renderer, scene, camera };
    }
    const { canvas, renderer, scene, camera } = portraitKit;
    const ch = new AnimalCharacter(scene, { species, acc });
    ch.tag.visible = false;
    ch.applyPose({ color }, 0, 0);
    ch.root.rotation.y = 0.25;
    renderer.render(scene, camera);
    const url = canvas.toDataURL('image/png');
    ch.dispose(scene);
    portraits.set(key, url);
    return url;
  } catch (err) {
    console.warn('portrait failed', err);
    return '';
  }
}

let overviewOn = false;
let headDhikr = null; // the dhikr shown above every head this frame (from deen.js), or null
const logoImg = new Image(); logoImg.src = 'assets/logo.png';

// The realistic human (assets/human.glb, ~0.9 MB) is only downloaded once someone in the
// apartment picks that look; most people are animals, so most visits never fetch it.
// Until it arrives that person shows up as blocks.
let humanLoading = null;
function loadHuman() {
  humanLoading ??= new GLTFLoader().loadAsync('assets/human.glb')
    .then(g => { humanBase = g; })
    .catch(err => console.warn('human model failed, using blocks', err));
}

// ============================================================
//  The scene
// ============================================================
export function createScene(canvas, { quality = 'high' } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality === 'high', powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = quality === 'high';
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1a1d2b');
  const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 200);

  // lighting: soft sky light + a warm late-afternoon sun that casts shadows
  const hemi = new THREE.HemisphereLight('#fff3e2', '#4a4560', 1.0);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#ffe9cc', 2.1);
  const cx = WORLD.w * S / 2, cz = WORLD.h * S / 2;
  sun.position.set(cx - 8, 22, cz + 10); sun.target.position.set(cx, 0, cz);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 17, bottom: -17, near: 1, far: 80 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  // soft reflections everywhere: an environment map made from a tiny warm "room"
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.MeshBasicMaterial({ color: '#3a2c24', side: THREE.BackSide })));
  for (const [x, y, z, c] of [[0, 4.9, 0, '#fff1d6'], [-4.9, 1, 0, '#4a5a90'], [4.9, 2, 1, '#ffc480']]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(4, 3), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
    panel.position.set(x, y, z); panel.lookAt(0, 0, 0); envScene.add(panel);
  }
  const envTex = pmrem.fromScene(envScene, 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.35;
  envScene.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  pmrem.dispose();

  const api = { tv: null, share: null, board: null, chairs: new Map() };
  const pickables = [];

  // ground under the apartment
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshStandardMaterial({ color: '#232738' }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(cx, -0.02, cz); ground.receiveShadow = true; scene.add(ground);

  for (const r of ROOMS) {
    const tex = canvasTex(r.w, r.h, (c) => drawFloor(c, r));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(r.w * S, r.h * S), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    m.rotation.x = -Math.PI / 2; m.position.set((r.x + r.w / 2) * S, 0, (r.y + r.h / 2) * S);
    m.receiveShadow = true; m.userData.floor = true;
    scene.add(m); pickables.push(m);
  }

  // walls: light sides, darker top
  const wallSide = new THREE.MeshStandardMaterial({ color: '#e7e1d6', roughness: 0.95 });
  const wallTop = new THREE.MeshStandardMaterial({ color: '#2a2e40' });
  const solidMats = [wallSide, wallSide, wallTop, wallTop, wallSide, wallSide];
  const walls = WALLS.map(wl => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(wl.w * S, WALL_H, wl.h * S), solidMats);
    m.position.set((wl.x + wl.w / 2) * S, WALL_H / 2, (wl.y + wl.h / 2) * S);
    m.castShadow = m.receiveShadow = true;
    m.geometry.computeBoundingBox(); m.userData.box = new THREE.Box3().setFromObject(m);
    scene.add(m); return m;
  });

  const furnitureGroups = new Map();
  for (const f of FURNITURE) {
    const g = new THREE.Group();
    g.position.set((f.x + f.w / 2) * S, 0, (f.y + f.h / 2) * S);
    BUILD[f.type]?.(g, f.w * S, f.h * S, f, api);
    const keep = new Set([...api.chairs.values()].map(c => c.g));
    if (api.share) keep.add(api.share.mesh).add(api.share.led);
    if (api.board) keep.add(api.board.mesh);
    mergeStatic(g, keep);
    for (const c of api.chairs.values()) if (!c.merged) { c.merged = true; mergeStatic(c.g); } // a chair turns as one piece
    g.traverse(o => { if (o.isMesh) { o.userData.furniture = f; pickables.push(o); } });
    scene.add(g); furnitureGroups.set(f, g);
  }
  // ---------- ceilings + one lamp per room ----------
  // ceilings don't cast shadows, otherwise the sun couldn't light the inside
  const ceilings = new THREE.Group(); scene.add(ceilings);
  const ceilMat = new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 1 });
  const lampMat = new THREE.MeshStandardMaterial({ color: '#fff6dd', emissive: '#fff1c4', emissiveIntensity: 1.2 });
  const roomLights = [];
  for (const r of ROOMS) {
    const c = new THREE.Mesh(new THREE.PlaneGeometry(r.w * S, r.h * S), ceilMat);
    c.rotation.x = Math.PI / 2; c.position.set((r.x + r.w / 2) * S, WALL_H, (r.y + r.h / 2) * S);
    ceilings.add(c);
    if (r.id === 'study') continue; // the study has warm lamps instead, see below
    const spots = r.id === 'hall' ? [0.2, 0.5, 0.8].map(k => [r.x + r.w * k, r.y + r.h / 2]) : [[r.x + r.w / 2, r.y + r.h / 2]];
    for (const [x, y] of spots) {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.05, 24), lampMat);
      disc.position.set(x * S, WALL_H - 0.03, y * S); ceilings.add(disc);
      const l = new THREE.PointLight('#fff1d6', 14, Math.max(r.w, r.h) * S * 0.9, 1.2);
      l.position.set(x * S, WALL_H - 0.4, y * S); scene.add(l); roomLights.push(l);
    }
  }

  mergeStatic(ceilings);

  // ---------- the study room: cozy evening light ----------
  // An invisible lid over the room keeps the sun out (it still casts a shadow),
  // so the room is lit by its lamps: warm, low and calm.
  const study = ROOMS.find(r => r.id === 'study');
  const lid = new THREE.Mesh(new THREE.BoxGeometry(study.w * S + 0.4, 0.05, study.h * S + 0.4), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  lid.position.set((study.x + study.w / 2) * S, WALL_H + 0.08, (study.y + study.h / 2) * S);
  lid.castShadow = true; lid.raycast = () => {}; scene.add(lid);
  for (const [x, y, h, i, d] of [[450, 330, 2.3, 12, 10], [120, 330, 1.7, 6, 8], [800, 330, 1.7, 6, 8], [854, 648, 1.7, 4, 6], [450, 90, 2.4, 2.5, 6]]) {
    const l = new THREE.PointLight(y === 90 ? '#b8c8ff' : '#ffb466', i, d, 1.6);
    l.position.set(x * S, h, y * S); scene.add(l); roomLights.push(l);
  }
  // a soft warm fill so the corners aren't black (stronger in low quality, where the lamps are off)
  const studyAmbient = new THREE.PointLight('#ffbf80', 2.5, 10, 1);
  studyAmbient.position.set(7.5, 2.6, 6); scene.add(studyAmbient);

  // ---------- graphics quality ----------
  // low is for phones and weak laptops. What costs the most there:
  //  - every light is worked out for every pixel of every object, even a light with
  //    intensity 0, so the lamps are taken out of the scene (visible = false), not dimmed
  //  - the sun's shadow map draws the whole house a second time each frame
  //  - the animals' soft fur (sheen) and the reflections from the environment map
  //  - pixels: a phone screen has 2 to 3 device pixels per CSS pixel
  const cheapen = (root, hi) => root.traverse(o => {
    for (const m of [].concat(o.material || [])) {
      if (m.isMeshPhysicalMaterial) { m.userData.sheen ??= m.sheen; m.sheen = hi ? m.userData.sheen : 0; }
      m.needsUpdate = true;
    }
  });
  function applyQuality() {
    const hi = quality === 'high';
    renderer.shadowMap.enabled = hi;
    roomLights.forEach(l => (l.visible = hi));
    hemi.intensity = hi ? 1.0 : 1.6;
    studyAmbient.intensity = hi ? 2.5 : 6;
    scene.environment = hi ? envTex : null;
    cheapen(scene, hi);
    resize();
  }

  // marker for where you are walking + outline around the nearby object
  const target = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.26, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 }));
  target.rotation.x = -Math.PI / 2; target.visible = false; scene.add(target);
  const hl = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color('#5cf2a0')); hl.visible = false; scene.add(hl);

  // ---------- camera: third person, behind the player ----------
  // The camera orbits your head. If a wall gets between the two, it moves in
  // in front of the wall instead of clipping through it.
  const cam = { yaw: Math.PI, pitch: 0.28, dist: 3.4, cur: 3.4, overview: false, tx: cx, ty: 1.5, tz: cz };
  const camGoal = { yaw: Math.PI, pitch: 0.28, dist: 3.4 };
  const camRay = new THREE.Ray(), hitP = new THREE.Vector3(), tgt = new THREE.Vector3(), dir = new THREE.Vector3();
  const camBoxes = walls.map(w => w.userData.box.clone().expandByScalar(0.18));
  // study view: the camera stands in front of you, a bit above, and looks back at you,
  // so you see your own face and the room behind you. face = the way you face (the
  // camera goes there), turn = how far you turned it with Q/R or the buttons.
  const studyCam = { on: false, k: 0, face: 0, turn: 0, dist: 5 };
  const studyPos = new THREE.Vector3(), studyLook = new THREE.Vector3();
  const wallT = 16 * S + 0.35;                    // keep the camera inside the walls
  const studyIn = { x0: study.x * S + wallT, x1: (study.x + study.w) * S - wallT, z0: study.y * S + wallT, z1: (study.y + study.h) * S - wallT };
  const clampTo = (v, a, b) => Math.max(a, Math.min(b, v));

  // Camera spot and aim for the study view. a = the side it stands on (an angle, like the
  // way a character faces), d = distance. mix 0 = look a little past you into the room,
  // mix 1 = look between you and the room screen, so both are in the picture.
  const scr = new THREE.Vector3(), _look = new THREE.Vector3();
  function placeStudy(px, pz, a, d, mix, pos, look) {
    const sx = Math.sin(a), sz = Math.cos(a);
    pos.set(clampTo(px + sx * d * 0.78, studyIn.x0, studyIn.x1), 0.95 + d * 0.5, clampTo(pz + sz * d * 0.78, studyIn.z0, studyIn.z1));
    look.set(px - sx * 1.1, 0.75, pz - sz * 1.1);                       // a little past you
    if (mix > 0 && api.share) {
      api.share.mesh.getWorldPosition(scr);
      _look.set(px, 0.9, pz).lerp(scr, 0.42);                          // between you and the screen
      look.lerp(_look, mix);
    }
  }
  // Where to stand so you and the room screen are both in the picture: on your side of the
  // room, away from the screen (so it is behind you in the shot), turned up to 55 degrees
  // towards the way you face, so your face shows too. If the picture is too tight, step back.
  const probe = new THREE.PerspectiveCamera(60, 1, 0.05, 200), _p = new THREE.Vector3(), _q = new THREE.Vector3();
  let frameKey = '', frameAns = null;
  function frameWithScreen(px, pz) {
    if (!api.share) return null;
    const key = `${Math.round(px * 5)},${Math.round(pz * 5)},${studyCam.face.toFixed(2)},${studyCam.dist.toFixed(2)},${camera.aspect.toFixed(2)}`;
    if (key === frameKey) return frameAns;
    frameKey = key;
    api.share.mesh.getWorldPosition(scr);
    const away = Math.atan2(px - scr.x, pz - scr.z);            // from the screen towards you
    const toFace = Math.atan2(Math.sin(studyCam.face - away), Math.cos(studyCam.face - away));
    const a = away + clampTo(toFace, -0.96, 0.96);
    probe.aspect = camera.aspect; probe.updateProjectionMatrix();
    // what has to be in the picture: your head and feet, and most of the screen
    const pts = [[px, 1.3, pz], [px, 0.2, pz], [scr.x, scr.y, scr.z]];
    for (const cx of [-1, 1]) for (const cy of [-1, 1]) {
      _p.set(cx * SCREEN_W * 0.35, cy * SCREEN_H * 0.35, 0); api.share.mesh.localToWorld(_p); pts.push([_p.x, _p.y, _p.z]);
    }
    let d = studyCam.dist;
    for (const k of [1, 1.15, 1.3, 1.45]) {
      d = studyCam.dist * k;
      placeStudy(px, pz, a, d, 1, probe.position, _look);
      probe.lookAt(_look); probe.updateMatrixWorld(true);
      // you: away from the edges (panels and the bottom bar cover them); the screen: anywhere
      if (pts.every(([x, y, z], i) => { _q.set(x, y, z).project(probe); return _q.z < 1 && (i < 2 ? Math.abs(_q.x) < 0.6 && _q.y > -0.45 : Math.abs(_q.x) < 0.95 && Math.abs(_q.y) < 0.95); })) break;
    }
    frameAns = { a, d };
    return frameAns;
  }
  function updateCamera(dt, focus) {
    const ov = cam.overview;
    const k = Math.min(1, dt * 10);
    cam.yaw += (camGoal.yaw - cam.yaw) * k;
    cam.pitch += ((ov ? 1.2 : camGoal.pitch) - cam.pitch) * k;
    const headY = focus.pose === 'lie' ? 1.0 : focus.pose === 'sit' ? 1.15 : 1.55;
    const fx = ov ? cx : focus.x * S, fz = ov ? cz : focus.y * S, fy = ov ? 0 : headY;
    const f = Math.min(1, dt * 12);
    cam.tx += (fx - cam.tx) * f; cam.ty += (fy - cam.ty) * f; cam.tz += (fz - cam.tz) * f;
    tgt.set(cam.tx, cam.ty, cam.tz);
    const want = ov ? 40 : camGoal.dist;
    const cp = Math.cos(cam.pitch);
    dir.set(Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp).normalize();
    let allowed = want;
    if (!ov) {
      camRay.set(tgt, dir);
      for (const bx of camBoxes) { const h = camRay.intersectBox(bx, hitP); if (h) allowed = Math.min(allowed, tgt.distanceTo(hitP) - 0.1); }
      if (dir.y > 0) allowed = Math.min(allowed, (WALL_H - 0.15 - tgt.y) / dir.y);   // don't go through the ceiling
      allowed = Math.max(0.35, allowed);
    }
    // pull in fast when blocked, ease back out slowly
    cam.cur += (allowed - cam.cur) * Math.min(1, dt * (allowed < cam.cur ? 25 : 4));
    camera.position.copy(tgt).addScaledVector(dir, cam.cur);
    // study view: in front of you and above, looking back at you and the room behind you.
    // It blends in and out smoothly from the normal camera.
    studyCam.k += ((studyCam.on && !ov ? 1 : 0) - studyCam.k) * Math.min(1, dt * 3);
    const e = studyCam.k * studyCam.k * (3 - 2 * studyCam.k);
    if (e > 0.001) {
      // where to stand: in front of you if the room screen fits in the picture from there,
      // otherwise the closest angle (and then a step further back) from which you both fit
      const want = studyCam.turn ? null : frameWithScreen(cam.tx, cam.tz);
      const goalA = want ? want.a : studyCam.face + studyCam.turn, goalD = want ? want.d : studyCam.dist;
      if (studyCam.aim == null || e < 0.05) { studyCam.aim = goalA; studyCam.d = goalD; }
      const f = Math.min(1, dt * 4);
      studyCam.aim += Math.atan2(Math.sin(goalA - studyCam.aim), Math.cos(goalA - studyCam.aim)) * f;
      studyCam.d += (goalD - studyCam.d) * f;
      studyCam.mix = (studyCam.mix ?? 0) + ((want ? 1 : 0) - (studyCam.mix ?? 0)) * f;
      placeStudy(cam.tx, cam.tz, studyCam.aim, studyCam.d, studyCam.mix, studyPos, studyLook);
      camera.position.lerp(studyPos, e);
      tgt.lerp(studyLook, e);
    }
    camera.lookAt(tgt);
    ceilings.visible = !ov && e < 0.5;
  }

  // ---------- live screens ----------
  let tvKey = '', lastScreens = 0;
  function updateScreens(now, live) {
    if (api.share) updateShareScreen(api.share, live);
    if (api.board) updateBoard(api.board, live.board);
    if (now - lastScreens < 70) return; lastScreens = now;
    if (api.tv) {
      const key = live.musicOn ? 'on' : 'off:' + (live.musicTitle || '');
      if (live.musicOn || key !== tvKey) {
        tvKey = key;
        const { ctx: c, canvas: cv } = api.tv.userData, w = cv.width, h = cv.height;
        if (live.musicOn) {
          const hue = (now / 40) % 360, g = c.createLinearGradient(0, 0, w, h);
          g.addColorStop(0, `hsl(${hue},70%,35%)`); g.addColorStop(1, `hsl(${(hue + 90) % 360},70%,22%)`);
          c.fillStyle = g; c.fillRect(0, 0, w, h);
          c.fillStyle = 'rgba(255,255,255,0.85)';
          for (let i = 0; i < 32; i++) { const bh = 20 + Math.abs(Math.sin(now / 200 + i * 0.7) * Math.cos(now / 330 + i)) * 160; c.fillRect(20 + i * 19, h - 40 - bh, 13, bh); }
          c.font = '700 34px Cairo, sans-serif'; c.textAlign = 'center'; c.direction = 'rtl';
          c.fillText('▶ ' + (live.musicTitle || 'شغال دلوقتي').slice(0, 30), w / 2, 60);
        } else {
          c.fillStyle = '#0d0f14'; c.fillRect(0, 0, w, h);
          c.fillStyle = 'rgba(255,255,255,0.35)'; c.font = '700 40px Cairo, sans-serif'; c.textAlign = 'center'; c.direction = 'rtl';
          c.fillText('📺 اقعد على الكنبة وشغّل فيديو', w / 2, h / 2 + 14);
        }
        api.tv.needsUpdate = true;
      }
    }
  }

  // the weekly leaderboard on the study wall: redrawn only when the top 3 change
  // (or a face picture / the fonts finish loading)
  const faceImgs = new Map();
  const faceImg = url => {
    let im = faceImgs.get(url);
    if (!im) {
      if (faceImgs.size > 40) faceImgs.clear();
      im = new Image(); im.onload = () => { if (api.board) api.board.key = null; }; im.src = url; faceImgs.set(url, im);
    }
    return im.complete && im.naturalWidth ? im : null;
  };
  document.fonts?.ready.then(() => { if (api.board) api.board.key = null; });
  function updateBoard(b, data) {
    const key = data?.key ?? '';
    if (key === b.key) return;
    b.key = key;
    const { ctx, canvas } = b.tex.userData;
    drawLeaderboard(ctx, canvas.width, canvas.height, data, faceImg);
    b.tex.needsUpdate = true;
  }

  // the wall screen: live video while you watch (or present), otherwise a picture
  function updateShareScreen(sh, live) {
    // a prayer step or a dhikr covers the screen (even a live share) and the share comes back after
    const v = live.deen ? null : live.shareVideo || null;
    if (v !== sh.video) {
      sh.video = v;
      sh.videoTex?.dispose(); sh.videoTex = null;
      if (v) { sh.videoTex = new THREE.VideoTexture(v); sh.videoTex.colorSpace = THREE.SRGBColorSpace; }
      sh.mat.map = sh.videoTex || sh.tex; sh.mat.needsUpdate = true;
      sh.key = null;
    }
    // keep the picture's shape: shrink the screen instead of stretching a tall window
    const vw = v?.videoWidth, vh = v?.videoHeight, A = SCREEN_W / SCREEN_H;
    if (vw && vh) { const a = vw / vh; sh.mesh.scale.set(a > A ? 1 : a / A, a > A ? A / a : 1, 1); }
    else sh.mesh.scale.set(1, 1, 1);
    sh.led.material.color.set(live.shareBy ? '#e85d4a' : '#3a3f55');
    drawTimerStrip(sh, live);
    if (v) return;
    const logoReady = logoImg.complete && logoImg.naturalWidth > 0;
    const key = live.deen ? `deen|${live.deen.key}|${logoReady}`
      : `${live.shareBy}|${live.shareWhat}|${live.shareShotN}|${live.shareBy ? '' : `${live.timerTime}${live.timerPhase}${live.timerPaused}${live.timerRound}`}|${logoReady}`;
    if (key === sh.key) return;
    sh.key = key;
    if (live.deen) { drawDeen(sh, live.deen, logoReady); return; }
    if (!logoReady) logoImg.addEventListener('load', () => (sh.key = null), { once: true });
    const { ctx: c, canvas: cv } = sh.tex.userData, w = cv.width, h = cv.height;
    c.fillStyle = '#0d0f14'; c.fillRect(0, 0, w, h);
    c.textAlign = 'center';
    if (!live.shareBy) {
      // nobody is sharing: the logo, and the shared timer big in the middle
      const g = c.createRadialGradient(w / 2, h * 0.45, 40, w / 2, h / 2, w * 0.7);
      g.addColorStop(0, '#1d2650'); g.addColorStop(1, '#090b12');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      const running = live.timerPhase === 'focus' || live.timerPhase === 'break';
      c.direction = 'ltr';
      if (running) {
        if (logoReady) c.drawImage(logoImg, 40, 34, 84, 84);
        c.fillStyle = '#ffffff'; c.font = '800 40px Cairo, sans-serif'; c.textAlign = 'left';
        c.fillText('7EdTech Lab', 140, 92);
        c.textAlign = 'center';
        const col = live.timerPhase === 'focus' ? '#ff8a6b' : '#5fd69a';
        c.fillStyle = col; c.font = '800 230px Cairo, sans-serif';
        c.fillText(live.timerTime || '', w / 2, h / 2 + 110, w - 80);
        c.direction = 'rtl'; c.font = '700 44px Cairo, sans-serif'; c.fillStyle = 'rgba(255,255,255,0.75)';
        c.fillText(`${live.timerPhase === 'focus' ? 'وقت المذاكرة' : 'وقت البريك'} · جولة ${live.timerRound}${live.timerPaused ? ' · متوقف' : ''}`, w / 2, h - 50, w - 80);
      } else {
        if (logoReady) c.drawImage(logoImg, w / 2 - 110, 60, 220, 220);
        c.fillStyle = '#ffffff'; c.font = '800 96px Cairo, sans-serif';
        c.fillText('7EdTech Lab', w / 2, 390, w - 80);
        c.direction = 'rtl'; c.fillStyle = 'rgba(255,255,255,0.6)'; c.font = '600 36px Cairo, sans-serif';
        c.fillText('شغّل التايمر وهيظهر هنا للكل · أو اعرض شاشتك أو الكاميرا', w / 2, 470, w - 80);
      }
    } else {
      const img = live.shareShot;
      if (img?.naturalWidth) {
        const k = Math.min(w / img.naturalWidth, h / img.naturalHeight), iw = img.naturalWidth * k, ih = img.naturalHeight * k;
        c.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
      }
      const g = c.createLinearGradient(0, h - 150, 0, h); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.85)');
      c.fillStyle = g; c.fillRect(0, h - 150, w, 150);
      c.fillStyle = '#e85d4a'; rr(c, w - 170, 26, 144, 52, 26); c.fill();
      c.fillStyle = '#fff'; c.font = '800 28px Cairo, sans-serif'; c.direction = 'ltr'; c.fillText('LIVE', w - 98, 62);
      c.direction = 'rtl'; c.font = '700 40px Cairo, sans-serif';
      c.fillText(`${live.shareBy.slice(0, 24)} بيعرض ${live.shareWhat || 'شاشته'} · دوس «اتفرج»`, w / 2, h - 44, w - 60);
    }
    sh.tex.needsUpdate = true;
  }

  // the wall screen during a dhikr reminder or a prayer step
  function drawDeen(sh, d, logoReady) {
    const { ctx: c, canvas: cv } = sh.tex.userData, w = cv.width, h = cv.height;
    c.fillStyle = d.dhikr ? '#10261f' : '#0f1b2e'; c.fillRect(0, 0, w, h);
    c.strokeStyle = d.dhikr ? '#2fbf71' : '#ffc531'; c.lineWidth = 10; c.strokeRect(24, 24, w - 48, h - 48);
    if (logoReady) c.drawImage(logoImg, w - 110, 44, 56, 56);
    c.textAlign = 'center'; c.direction = 'rtl';
    c.fillStyle = d.dhikr ? '#5fd69a' : '#ffc531'; c.font = '800 50px Cairo, sans-serif';
    c.fillText(d.kicker, w / 2, 110, w - 200);
    if (d.time) {
      c.direction = 'ltr'; c.fillStyle = '#fff'; c.font = '800 210px Cairo, sans-serif';
      c.fillText(d.time, w / 2, h / 2 + 90, w - 120);
      c.direction = 'rtl';
    } else {
      // wrap the main text into as few lines as fit, shrinking the font for long texts
      let size = 64, lines;
      for (;; size -= 4) {
        c.font = `700 ${size}px Cairo, sans-serif`;
        lines = wrapText(c, d.text, w - 140);
        if (lines.length * size * 1.55 <= h - 290 || size <= 30) break;
      }
      c.fillStyle = '#fff';
      const lh = size * 1.55, y0 = h / 2 + 10 - (lines.length - 1) * lh / 2 + size / 3;
      lines.forEach((l, i) => c.fillText(l, w / 2, y0 + i * lh, w - 120));
    }
    if (d.sub) {
      c.fillStyle = 'rgba(255,255,255,0.72)'; c.font = `600 ${d.time ? 40 : 30}px Cairo, sans-serif`;
      c.fillText(d.sub, w / 2, h - 62, w - 120);
    }
    sh.tex.needsUpdate = true;
  }

  // the strip under the screen: timer and phase, readable even while a share is on
  function drawTimerStrip(sh, live) {
    const running = live.timerPhase === 'focus' || live.timerPhase === 'break';
    const key = live.deen ? 'deen' + live.deen.strip : running ? live.timerTime + live.timerPhase + live.timerPaused : 'idle';
    if (key === sh.stripKey) return; sh.stripKey = key;
    const { ctx: c, canvas: cv } = sh.strip.userData, w = cv.width, h = cv.height;
    c.fillStyle = '#121318'; c.fillRect(0, 0, w, h);
    c.textAlign = 'center'; c.direction = 'rtl';
    c.font = '700 30px Cairo, sans-serif';
    if (live.deen) { c.fillStyle = '#5fd69a'; c.fillText(live.deen.strip, w / 2, 35, w - 20); sh.strip.needsUpdate = true; return; }
    c.fillStyle = !running ? 'rgba(255,255,255,0.45)' : live.timerPhase === 'focus' ? '#ff8a6b' : '#5fd69a';
    c.fillText(running ? `${live.timerPhase === 'focus' ? 'مذاكرة' : 'بريك'}${live.timerPaused ? ' (متوقف)' : ''}  ${live.timerTime}` : '7EdTech Lab', w / 2, 35, w - 20);
    sh.strip.needsUpdate = true;
  }

  // chairs swivel with whoever sits on them (e.g. to face the wall screen), and turn back when empty
  const chairTurn = new Map();
  function updateChairs(players, dt) {
    chairTurn.clear();
    for (const p of players.values()) {
      const c = p.seat && api.chairs.get(p.seat), ch = c && chars.get(p.id);
      if (ch) chairTurn.set(p.seat, c.abs ? ch.angle : ch.angle - c.base);
    }
    // abs chairs store their real angle (rest = base); the older ones store a turn on top of their model (rest = 0)
    for (const [id, c] of api.chairs) {
      const want = chairTurn.get(id);
      if (want !== undefined) { c.g.rotation.y = Math.atan2(Math.sin(want), Math.cos(want)); continue; }
      const rest = c.abs ? c.base : 0;
      const diff = Math.atan2(Math.sin(rest - c.g.rotation.y), Math.cos(rest - c.g.rotation.y));
      if (diff) c.g.rotation.y = Math.abs(diff) < 0.01 ? rest : c.g.rotation.y + diff * Math.min(1, dt * 6);
    }
  }

  // ---------- clicking in the scene ----------
  const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
  // x, y: the point on the canvas in CSS pixels, from its top left corner
  function pick(x, y) {
    ndc.set((x / Math.max(1, canvas.clientWidth)) * 2 - 1, -(y / Math.max(1, canvas.clientHeight)) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(pickables, false);
    for (const h of hits) {
      const f = h.object.userData.furniture;
      if (f && (f.seats || f.hotspot)) return { type: 'furniture', f, x: h.point.x / S, y: h.point.z / S };
      if (h.object.userData.floor || f) return { type: 'floor', x: h.point.x / S, y: h.point.z / S };
    }
    return null;
  }

  function resize() {
    // the canvas's own size (clientWidth), not its box on screen: on a phone the page can be turned sideways
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1));
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
  }

  if (quality !== 'high') applyQuality();

  const chars = new Map();
  let hlFor = null;
  return {
    resize,
    pick,
    // the direction the camera looks from, for walking with WASD relative to the screen
    get yaw() { return studyCam.on ? studyCam.aim ?? studyCam.face + studyCam.turn : cam.yaw; },
    // turning by hand in the study view starts from where the camera is now, and then stays yours
    rotate(d) {
      if (!studyCam.on) { camGoal.yaw += d; return; }
      if (!studyCam.turn) studyCam.turn = (studyCam.aim ?? studyCam.face) - studyCam.face || 1e-6;
      studyCam.turn += d * 0.5;
    },
    // put the camera behind the character (e.g. after sitting, so you see the desk)
    behind(angle) { let d = angle + Math.PI - camGoal.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); camGoal.yaw += d; },
    tilt(d) { camGoal.pitch = Math.max(-0.25, Math.min(1.25, camGoal.pitch + d)); },
    zoom(f) { if (studyCam.on) studyCam.dist = clampTo(studyCam.dist * f, 2.8, 9); else camGoal.dist = Math.max(1.4, Math.min(10, camGoal.dist * f)); },
    // the study view: the camera in front of you (face = the angle you face), looking back at you
    setStudyView(on, face = 0) { studyCam.on = !!on; if (on) { studyCam.face = face; studyCam.turn = 0; studyCam.aim = null; cam.overview = false; } return studyCam.on; },
    get studyView() { return studyCam.on; },
    toggleOverview() { cam.overview = !cam.overview; if (cam.overview) studyCam.on = false; return cam.overview; },
    get overview() { return cam.overview; },
    setQuality(q) { if (q !== quality) { quality = q; applyQuality(); } },
    get quality() { return quality; },
    frame({ players, meId, live, dt, now, focus, hint, pathEnd }) {
      overviewOn = cam.overview;
      headDhikr = live?.headDhikr || null;
      for (const [id, ch] of chars) if (!players.has(id)) { ch.dispose(scene); chars.delete(id); }
      for (const p of players.values()) {
        let ch = chars.get(p.id);
        if (p.style === 'human' && !humanBase) loadHuman();
        const kind = p.style === 'animal' ? `animal:${p.animal}:${p.acc}` : p.style === 'block' || !humanBase ? 'block' : 'human';
        if (ch && ch.kind !== kind) { ch.dispose(scene); ch = null; }
        if (!ch) {
          ch = kind === 'human' ? new HumanCharacter(scene, humanBase)
            : kind === 'block' ? new Character(scene)
            : new AnimalCharacter(scene, { species: p.animal, acc: p.acc });
          ch.kind = kind; chars.set(p.id, ch);
          if (quality !== 'high') cheapen(ch.root, false);
        }
        if (p.img) ch.setAvatar(p.img);
        ch.setVideo(p.video || null, p.id === meId);
        ch.update(p, dt, now, p.id === meId);
      }
      if (pathEnd) { target.visible = true; target.position.set(pathEnd.x * S, 0.02, pathEnd.y * S); target.scale.setScalar(1 + Math.sin(now / 150) * 0.15); }
      else target.visible = false;
      // the outline box only changes when the nearby object does (furniture doesn't move)
      if (hint !== hlFor) { hlFor = hint; if (hint) hl.box.setFromObject(furnitureGroups.get(hint)); }
      hl.visible = !!hint;
      updateChairs(players, dt);
      updateScreens(now, live);
      updateCamera(dt, focus);
      renderer.render(scene, camera);
    },
  };
}

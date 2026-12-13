// ============================================================
//  study3d.js: the cozy study room (desks, chairs, lamps, shelves,
//  fairy lights, night windows). Builders follow the same contract as
//  BUILD in scene3d.js: build(group, W, D, furniture, api), the group is
//  centred on the furniture's footprint and W/D are its size in meters.
//  scene3d.js passes its small helper kit in, so there is no circular import.
// ============================================================

export function studyBuilders(kit) {
  const { THREE, mat, box, cyl, canvasTex, rng, S, faceAngle } = kit;

  // ---------- shared textures and materials (made once) ----------
  const woodTex = canvasTex(512, 512, (c, w, h) => {
    const R = rng(7);
    c.fillStyle = '#8a5a36'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {            // long grain lines
      const y = R() * h, a = 0.04 + R() * 0.08;
      c.strokeStyle = R() > 0.5 ? `rgba(60,30,12,${a})` : `rgba(255,210,160,${a * 0.6})`;
      c.lineWidth = 1 + R() * 3; c.beginPath(); c.moveTo(0, y);
      for (let x = 0; x <= w; x += 32) c.lineTo(x, y + Math.sin(x / 60 + i) * 3);
      c.stroke();
    }
  });
  woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
  const wood = new THREE.MeshStandardMaterial({ map: woodTex, color: '#c08a5c', roughness: 0.55, metalness: 0 });
  const darkWood = new THREE.MeshStandardMaterial({ map: woodTex, color: '#6e4a30', roughness: 0.6 });
  const fabric = c => mat(c, { roughness: 0.95 });

  // soft round glow for lamps and fairy lights (drawn on top, adds light)
  const glowTex = canvasTex(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,230,180,1)'); g.addColorStop(0.25, 'rgba(255,200,120,0.55)'); g.addColorStop(1, 'rgba(255,170,80,0)');
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  });
  const glowMats = new Map();
  function glow(parent, x, y, z, size, opacity = 0.8) {
    if (!glowMats.has(opacity)) glowMats.set(opacity, new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity, toneMapped: false }));
    const s = new THREE.Sprite(glowMats.get(opacity));
    s.position.set(x, y, z); s.scale.set(size, size, 1); s.raycast = () => {};
    parent.add(s); return s;
  }
  // warm pool of light on a surface (a flat additive disc), much cheaper than a real light
  const poolMat = new THREE.MeshBasicMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.35, toneMapped: false });
  function pool(parent, x, y, z, size) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), poolMat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.raycast = () => {};
    parent.add(m); return m;
  }
  const pointGlow = new THREE.PointsMaterial({ map: glowTex, size: 0.32, sizeAttenuation: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.6, toneMapped: false });
  const lampShade = new THREE.MeshStandardMaterial({ color: '#f6dcae', emissive: '#ffb860', emissiveIntensity: 1.6, roughness: 0.9, side: THREE.DoubleSide });
  const bulb = new THREE.MeshBasicMaterial({ color: '#fff1cf', toneMapped: false });

  const laptopTex = canvasTex(256, 160, (c, w, h) => {
    c.fillStyle = '#1a1f2e'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#262c40'; c.fillRect(0, 0, w, 14); c.fillRect(0, 14, 46, h);
    const R = rng(3), cols = ['#c792ea', '#82aaff', '#c3e88d', '#f78c6c', '#89ddff'];
    for (let i = 0; i < 10; i++) {
      let x = 54 + (i % 3) * 8;
      for (let k = 0; k < 3; k++) { const len = 12 + R() * 40; c.fillStyle = cols[(R() * cols.length) | 0]; c.fillRect(x, 22 + i * 13, len, 5); x += len + 6; }
    }
  });
  const laptopScreen = new THREE.MeshBasicMaterial({ map: laptopTex, toneMapped: false, color: '#d8d8e8' });

  // ---------- small props ----------
  function laptop(p) {
    const lid = new THREE.Group();
    box(p, 0.34, 0.016, 0.23, mat('#b9c0cc', { metalness: 0.5, roughness: 0.35 }));
    lid.position.set(0, 0.016, -0.115); lid.rotation.x = -0.28; p.add(lid);
    box(lid, 0.34, 0.22, 0.012, mat('#aab2bf', { metalness: 0.5, roughness: 0.35 }), 0, 0, -0.006);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.31, 0.19), laptopScreen);
    scr.position.set(0, 0.11, 0.002); lid.add(scr);
  }
  function mug(p, x, z, color) {
    cyl(p, 0.04, 0.036, 0.09, color, x, 0, z);
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.008, 8, 16), mat(color));
    h.position.set(x + 0.045, 0.05, z); h.rotation.y = Math.PI / 2; p.add(h);
    const tea = new THREE.Mesh(new THREE.CircleGeometry(0.034, 16), mat('#6b3e1f', { roughness: 0.2 }));
    tea.rotation.x = -Math.PI / 2; tea.position.set(x, 0.082, z); p.add(tea);
  }
  function notebook(p) {
    box(p, 0.22, 0.012, 0.29, mat('#f4efe2'), -0.05, 0, 0.02).rotation.y = 0.12;
    box(p, 0.22, 0.004, 0.29, mat('#3c6e8f'), -0.05, -0.002, 0.02).rotation.y = 0.12;
    const pen = cyl(p, 0.005, 0.005, 0.14, '#1d2030', 0.12, 0.015, 0.05, 6); pen.rotation.z = Math.PI / 2; pen.rotation.y = 0.6;
  }
  function books(p, x, z, R) {
    const cols = ['#b5523b', '#3c6e8f', '#d9a441', '#5d7d4a', '#7b4f8f', '#2f4858'];
    let y = 0;
    for (let i = 0; i < 3; i++) { const t = 0.03 + R() * 0.02; box(p, 0.2 + R() * 0.04, t, 0.15 + R() * 0.03, mat(cols[(R() * cols.length) | 0]), x, y, z).rotation.y = (R() - 0.5) * 0.4; y += t; }
  }
  function openBook(p) {
    for (const sx of [-1, 1]) {
      const pg = box(p, 0.15, 0.012, 0.21, mat('#f6f1e4'), sx * 0.077, 0, 0);
      pg.rotation.z = -sx * 0.08;
    }
  }
  function deskLamp(p, x, z, toward) {
    cyl(p, 0.07, 0.08, 0.02, '#2b2f3a', x, 0, z);
    const arm = cyl(p, 0.01, 0.01, 0.36, '#2b2f3a', x, 0.02, z); arm.rotation.z = toward * 0.25;
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.11, 0.12, 20, 1, true), lampShade);
    sh.position.set(x + toward * 0.09, 0.4, z); p.add(sh);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), bulb); b.position.set(x + toward * 0.09, 0.36, z); p.add(b);
    glow(p, x + toward * 0.09, 0.36, z, 0.9, 0.55);
    pool(p, x + toward * 0.09, 0.004, z, 0.9);
  }
  function plantPot(p, x, z, y = 0) {
    cyl(p, 0.06, 0.05, 0.1, '#c9744a', x, y, z);
    const l = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 1), mat('#4f9a5a', { flatShading: true }));
    l.position.set(x, y + 0.17, z); l.castShadow = true; p.add(l);
  }

  // A chair that swivels: outer group turns with whoever sits on it, inner group holds the base angle.
  function chair(parent, seat, cx, cz, api, color) {
    const outer = new THREE.Group(); outer.position.set((seat.x - cx) * S, 0, (seat.y - cz) * S); parent.add(outer);
    const c = new THREE.Group(); outer.add(c);
    const base = faceAngle(seat.face); outer.rotation.y = base;
    for (const [x, z] of [[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.17], [0.18, 0.17]]) box(c, 0.04, 0.42, 0.04, darkWood, x, 0, z);
    box(c, 0.44, 0.04, 0.42, darkWood, 0, 0.42, 0);
    box(c, 0.4, 0.06, 0.38, fabric(color), 0, 0.46, 0.01);
    for (const x of [-0.18, 0.18]) box(c, 0.04, 0.5, 0.04, darkWood, x, 0.46, -0.19);
    box(c, 0.4, 0.26, 0.04, fabric(color), 0, 0.64, -0.2);
    box(c, 0.44, 0.04, 0.05, darkWood, 0, 0.94, -0.19);
    api.chairs.set(seat.id, { g: outer, base, abs: true });
  }

  const CHAIR_COLORS = ['#a6483a', '#3f6f69', '#c58a3a', '#55618f', '#8b5a7b'];

  return {
    // desk with 1 to 3 chairs on one side (f.side); each seat gets its own laptop/notebook/book
    studydesk(g, W, D, f, api) {
      const along = f.side === 'n' || f.side === 's';
      const L = along ? W : D, Dp = along ? D : W;
      const th = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[f.side];
      const inner = new THREE.Group(); inner.rotation.y = th; g.add(inner);
      box(inner, L, 0.045, Dp, wood, 0, 0.72);
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(inner, 0.05, 0.72, 0.05, darkWood, x * (L / 2 - 0.06), 0, z * (Dp / 2 - 0.06));
      box(inner, L - 0.12, 0.08, 0.02, darkWood, 0, 0.62, -Dp / 2 + 0.06);   // apron at the back
      if (f.seats.length === 1) box(inner, 0.36, 0.5, Dp - 0.1, darkWood, L / 2 - 0.22, 0.12, 0); // drawers
      const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
      const R = rng(f.x * 3 + f.y);
      const surf = new THREE.Group(); surf.position.y = 0.765; inner.add(surf);
      f.seats.forEach((s, i) => {
        // seat offset in the desk's own frame (undo the group's rotation)
        const wx = (s.x - cx) * S, wz = (s.y - cy) * S;
        const lx = wx * Math.cos(th) - wz * Math.sin(th);
        const spot = new THREE.Group(); spot.position.set(lx, 0, Dp / 2 - 0.27); surf.add(spot);
        if (s.act === 'type') { laptop(spot); mug(spot, 0.26, 0.02, ['#e9e4d8', '#d36b4e', '#4f7fa8'][i % 3]); }
        else if (s.act === 'write') { notebook(spot); books(spot, 0.3, -0.1, R); }
        else { openBook(spot); mug(spot, 0.22, 0.04, '#7a9a6a'); }
        chair(g, s, cx, cy, api, CHAIR_COLORS[(i + Math.round(f.x / 7)) % CHAIR_COLORS.length]);
      });
      // a lamp on every desk; shared tables get one at each end
      const lamps = f.seats.length === 1 ? [-L / 2 + 0.16] : [-L / 2 + 0.16, L / 2 - 0.16];
      lamps.forEach((x, i) => deskLamp(surf, x, -Dp / 2 + 0.16, i ? -1 : 1));
      if (f.seats.length > 1) plantPot(surf, 0, -Dp / 2 + 0.14);
      else books(surf, -L / 2 + 0.2, 0.05, R);
    },

    // tall shelf full of books, a few plants and frames. Books are one InstancedMesh per shelf.
    bookshelf(g, W, D, f) {
      const H = 2.3, shelves = 5, R = rng(Math.round(f.x * 11 + 5));
      box(g, W, 0.04, D, darkWood, 0, H - 0.04);
      for (const x of [-W / 2 + 0.02, W / 2 - 0.02]) box(g, 0.04, H, D, darkWood, x, 0, 0);
      box(g, W, H, 0.02, mat('#4a3122'), 0, 0, -D / 2 + 0.01);
      const gap = (H - 0.1) / shelves;
      const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
      const inst = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), 260);
      inst.castShadow = inst.receiveShadow = true;
      const cols = ['#9c3d2e', '#2f5d7c', '#c8913a', '#4e6e3f', '#6c4a7d', '#2c3e50', '#b86b4b', '#d8c7a0', '#7a2f3a'];
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
      let n = 0;
      for (let s = 0; s < shelves; s++) {
        const y = 0.06 + s * gap;
        box(g, W - 0.06, 0.03, D - 0.02, wood, 0, y - 0.03, 0.01);
        let x = -W / 2 + 0.06;
        while (x < W / 2 - 0.1 && n < 260) {
          if (R() < 0.08) {           // a little decoration instead of books
            if (R() < 0.5) plantPot(g, x + 0.08, 0); else box(g, 0.14, 0.18, 0.02, mat('#e9dcc4'), x + 0.08, y, 0.05);
            x += 0.2; continue;
          }
          const bw = 0.03 + R() * 0.04, bh = gap * (0.55 + R() * 0.3), lean = R() < 0.06 ? 0.25 : 0;
          pos.set(x + bw / 2, y, 0.02); q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -lean); sc.set(bw - 0.004, bh, D * 0.75);
          inst.setMatrixAt(n, m4.compose(pos, q, sc));
          inst.setColorAt(n, col.set(cols[(R() * cols.length) | 0]).multiplyScalar(0.8 + R() * 0.3));
          n++; x += bw + (lean ? 0.06 : 0);
        }
      }
      inst.count = n; g.add(inst);
    },

    // the weekly leaderboard: a wood-framed board on the north wall with a small brass
    // picture light above it. The picture is a canvas (leaderboard3d.js) redrawn on change.
    leaderboard(g, W, D, f, api) {
      const wall = -D / 2, BW = W - 0.16, BH = BW * 0.75, y0 = 1.0;
      box(g, BW + 0.16, BH + 0.16, 0.05, wood, 0, y0 - 0.08, wall + 0.025);            // frame
      box(g, BW + 0.04, BH + 0.04, 0.02, mat('#0a0c1e'), 0, y0 - 0.02, wall + 0.055);  // dark lip around the picture
      const tex = canvasTex(1024, 768);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(BW, BH), new THREE.MeshBasicMaterial({ map: tex, color: '#ececec' }));
      mesh.position.set(0, y0 + BH / 2, wall + 0.067); g.add(mesh);
      // picture light: a brass arm and a glowing bar
      const brass = mat('#b8893a', { roughness: 0.35, metalness: 0.7 });
      box(g, 0.03, 0.03, 0.16, brass, 0, y0 + BH + 0.1, wall + 0.08);
      box(g, 0.7, 0.05, 0.07, brass, 0, y0 + BH + 0.12, wall + 0.17);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.012, 0.05), bulb);
      glow.position.set(0, y0 + BH + 0.115, wall + 0.17); glow.raycast = () => {}; g.add(glow);
      api.board = { tex, mesh, key: null };
    },

    // fairy lights hanging in a gentle curve under the ceiling
    stringlights(g, W) {
      const pts = [], N = 24;
      for (let i = 0; i <= N; i++) { const t = i / N, x = -W / 2 + t * W; pts.push(new THREE.Vector3(x, 2.85 - Math.sin(t * Math.PI) * 0.28 - Math.sin(t * Math.PI * 3) * 0.04, 0.08)); }
      const curve = new THREE.CatmullRomCurve3(pts);
      const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, 0.004, 4), mat('#2b2a28'));
      wire.raycast = () => {}; g.add(wire);
      const n = Math.round(W / 0.28);
      const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.022, 8, 6), bulb, n);
      const m4 = new THREE.Matrix4(), halo = [];
      for (let i = 0; i < n; i++) {
        const p = curve.getPointAt((i + 0.5) / n);
        balls.setMatrixAt(i, m4.makeTranslation(p.x, p.y - 0.03, p.z));
        halo.push(p.x, p.y - 0.03, p.z + 0.02);
      }
      balls.raycast = () => {}; g.add(balls);
      // the glow around every bulb: one Points object (one draw call) instead of a sprite each
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(halo, 3));
      const glows = new THREE.Points(geo, pointGlow);
      glows.raycast = () => {}; g.add(glows);
    },

    // a window to a night sky with a city skyline, on the west wall (faces east)
    window(g, W, D) {
      const ww = D, wh = 1.35, y0 = 1.0;
      const inner = new THREE.Group(); inner.rotation.y = Math.PI / 2; inner.position.x = W / 2; g.add(inner);
      const sky = canvasTex(512, 384, (c, w, h) => {
        const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0b1230'); gr.addColorStop(0.7, '#25305c'); gr.addColorStop(1, '#4a3d68');
        c.fillStyle = gr; c.fillRect(0, 0, w, h);
        const R = rng(Math.round(D * 100));
        for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(255,255,255,${0.3 + R() * 0.6})`; c.fillRect(R() * w, R() * h * 0.6, 1.5, 1.5); }
        c.fillStyle = '#fff6d8'; c.beginPath(); c.arc(w * 0.75, h * 0.2, 22, 0, 7); c.fill();
        for (let x = 0; x < w;) {               // buildings with lit windows
          const bw = 30 + R() * 50, bh = 60 + R() * 140;
          c.fillStyle = '#121528'; c.fillRect(x, h - bh, bw, bh);
          for (let yy = h - bh + 8; yy < h - 6; yy += 12) for (let xx = x + 5; xx < x + bw - 6; xx += 10) if (R() < 0.35) { c.fillStyle = R() < 0.7 ? '#ffcf7a' : '#9fd2ff'; c.fillRect(xx, yy, 5, 6); }
          x += bw + 2;
        }
      });
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(ww - 0.12, wh - 0.12), new THREE.MeshBasicMaterial({ map: sky, color: '#b8b8c8' }));
      glass.position.set(0, y0 + wh / 2, 0.01); inner.add(glass);
      const fr = mat('#efe6d6', { roughness: 0.6 });
      box(inner, ww, 0.06, 0.08, fr, 0, y0 - 0.03, 0.02); box(inner, ww, 0.06, 0.08, fr, 0, y0 + wh - 0.03, 0.02);
      for (const x of [-ww / 2, 0, ww / 2]) box(inner, 0.06, wh, 0.08, fr, x, y0, 0.02);
      box(inner, ww * 0.98, 0.03, 0.06, fr, 0, y0 + wh * 0.55, 0.02);
      box(inner, ww + 0.2, 0.04, 0.18, fr, 0, y0 - 0.06, 0.08);                         // sill
      plantPot(inner, ww / 2 - 0.15, 0.1, y0 - 0.02);                                  // on the sill
      for (const sx of [-1, 1]) {                                                       // curtains
        box(inner, 0.22, wh + 0.5, 0.06, fabric('#8c4a3c'), sx * (ww / 2 + 0.12), y0 - 0.25, 0.1);
      }
      box(inner, ww + 0.7, 0.03, 0.03, darkWood, 0, y0 + wh + 0.28, 0.12);             // curtain rod
    },

    // wainscoting and warm wallpaper on the inside of the study's walls, with gaps for the doors
    wallpaper(g, W, D, f) {
      const paper = canvasTex(256, 256, (c, w, h) => {
        c.fillStyle = '#7a4c36'; c.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x += 32) { c.fillStyle = 'rgba(255,214,170,0.07)'; c.fillRect(x, 0, 14, h); }
        c.fillStyle = 'rgba(255,214,170,0.12)';
        for (let y = 16; y < h; y += 64) for (let x = 7; x < w; x += 64) { c.beginPath(); c.arc(x + (y % 128 ? 32 : 0), y, 4, 0, 7); c.fill(); }
      });
      paper.wrapS = paper.wrapT = THREE.RepeatWrapping;
      const paperMat = new THREE.MeshStandardMaterial({ map: paper, roughness: 0.95 });
      const panel = new THREE.MeshStandardMaterial({ map: woodTex, color: '#5a3a26', roughness: 0.6 });
      const HW = 0.95, TOP = 3.0;
      const x0 = f.x, y0 = f.y, x1 = f.x + f.w, y1 = f.y + f.h, cx = f.x + f.w / 2, cy = f.y + f.h / 2;
      // one wall side: from a to b (px along the wall), minus door gaps
      const side = (from, to, doors, place) => {
        let at = from;
        for (const [a, b] of [...(doors || []), [to, to]]) {
          if (a > at) place(at, a);
          at = Math.max(at, b);
        }
      };
      const strip = (len, h, y, m, uvx, uvy) => {
        const geo = new THREE.PlaneGeometry(len, h);
        const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uvx, uv.getY(i) * uvy);
        const mesh = new THREE.Mesh(geo, m); mesh.position.y = y; mesh.receiveShadow = true; mesh.raycast = () => {};
        return mesh;
      };
      const piece = (len, px, pz, rot) => {
        const grp = new THREE.Group(); grp.position.set(px, 0, pz); grp.rotation.y = rot; g.add(grp);
        grp.add(strip(len, HW, HW / 2, panel, len / 1.2, 1));
        grp.add(strip(len, TOP - HW, HW + (TOP - HW) / 2, paperMat, len / 1.1, (TOP - HW) / 1.1));
        const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.03), panel);
        rail.position.set(0, HW, 0.015); rail.raycast = () => {}; grp.add(rail);
      };
      const off = 0.006;
      side(x0, x1, f.doors?.n, (a, b) => piece((b - a) * S, ((a + b) / 2 - cx) * S, (y0 - cy) * S + off, 0));
      side(x0, x1, f.doors?.s, (a, b) => piece((b - a) * S, ((a + b) / 2 - cx) * S, (y1 - cy) * S - off, Math.PI));
      side(y0, y1, f.doors?.w, (a, b) => piece((b - a) * S, (x0 - cx) * S + off, ((a + b) / 2 - cy) * S, Math.PI / 2));
      side(y0, y1, f.doors?.e, (a, b) => piece((b - a) * S, (x1 - cx) * S - off, ((a + b) / 2 - cy) * S, -Math.PI / 2));
    },

    rug3(g, W, D) {
      const t = canvasTex(400, 420, (c, w, h) => {
        c.fillStyle = '#7a3b2e'; c.fillRect(0, 0, w, h);
        c.strokeStyle = '#d9a75e'; c.lineWidth = 10; c.strokeRect(18, 18, w - 36, h - 36);
        c.strokeStyle = '#2f4b5c'; c.lineWidth = 6; c.strokeRect(40, 40, w - 80, h - 80);
        c.fillStyle = 'rgba(217,167,94,0.5)';
        for (let i = 0; i < 6; i++) { c.save(); c.translate(w / 2, h / 2); c.rotate(i * Math.PI / 3); c.fillRect(-8, -120, 16, 90); c.restore(); }
        const R = rng(9); for (let i = 0; i < 3000; i++) { c.fillStyle = R() > 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.04)'; c.fillRect(R() * w, R() * h, 2, 2); }
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: t, roughness: 1 }));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.012; m.receiveShadow = true; g.add(m);
    },

    floorlamp(g) {
      cyl(g, 0.16, 0.18, 0.03, '#2b2f3a'); cyl(g, 0.015, 0.015, 1.5, '#3a3530', 0, 0.03);
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.32, 24, 1, true), lampShade);
      sh.position.y = 1.62; g.add(sh);
      glow(g, 0, 1.55, 0, 1.6, 0.6);
      pool(g, 0, 0.006, 0, 2.2);
    },
  };
}

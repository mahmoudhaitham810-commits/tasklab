// ============================================================
//  animal3d.js: cute animal characters in hoodies (bear, fox, raccoon...)
//  Built from simple shapes in code: no model files to download, so they are
//  free, light, and every part can be animated by hand.
//
//  Each body part hangs from a pivot group, so a pose is just rotations:
//  legs swing from the hip, knees bend, arms swing from the shoulder.
//  The character faces +z, like the other characters in scene3d.js.
// ============================================================

// fur = main colour, light = muzzle/belly, dark = nose/eyes area/accents
export const FUR = {
  bear:    { fur: '#9a6a45', light: '#e3c39d', dark: '#4a2f22' },
  fox:     { fur: '#e2763a', light: '#fbf1e4', dark: '#3b2a26' },
  raccoon: { fur: '#8f9097', light: '#ecebe6', dark: '#35353d' },
  cat:     { fur: '#efa95a', light: '#fff3e0', dark: '#a8642e' },
  bunny:   { fur: '#efe8e0', light: '#ffffff', dark: '#e59fae' },
  panda:   { fur: '#f4f3ee', light: '#ffffff', dark: '#26262c' },
  koala:   { fur: '#a2a9b3', light: '#e8eaee', dark: '#3b3f47' },
  frog:    { fur: '#7cbf62', light: '#e6f3c2', dark: '#2f5a28' },
};

export function makeAnimalClass(Character, kit) {
  const { THREE, matCache } = kit;

  // geometry is shared by every animal, materials are cached by colour.
  const GEO = new Map(), SHARED_GEO = new Set();
  const geo = (key, make) => { if (!GEO.has(key)) { const g = make(); GEO.set(key, g); SHARED_GEO.add(g); } return GEO.get(key); };
  const sphere = r => geo('s' + r, () => new THREE.SphereGeometry(r, 28, 20));
  const capsule = (r, l) => geo(`c${r}:${l}`, () => new THREE.CapsuleGeometry(r, l, 8, 20));
  const cone = (r, h) => geo(`k${r}:${h}`, () => new THREE.ConeGeometry(r, h, 20));
  const torus = (r, t, arc = Math.PI * 2) => geo(`t${r}:${t}:${arc}`, () => new THREE.TorusGeometry(r, t, 10, 28, arc));
  const cylG = (r, h) => geo(`y${r}:${h}`, () => new THREE.CylinderGeometry(r, r, h, 16));
  const furMat = (color, extra = {}) => {
    const key = 'fur' + color + JSON.stringify(extra);
    if (!matCache.has(key)) matCache.set(key, new THREE.MeshPhysicalMaterial({ color, roughness: 0.9, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35), ...extra }));
    return matCache.get(key);
  };
  const plain = (color, extra = {}) => {
    const key = 'pl' + color + JSON.stringify(extra);
    if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra }));
    return matCache.get(key);
  };
  function part(parent, g, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz);
    o.castShadow = true; parent.add(o); return o;
  }
  const pivot = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

  const HIP = 0.46;

  return class AnimalCharacter extends Character {
    constructor(scene, opts) {
      super(scene);
      this.species = FUR[opts.species] ? opts.species : 'bear';
      this.acc = opts.acc || 'none';
      this.sharedGeo = SHARED_GEO;
      this.buildAnimal();
      this.blinkAt = -1e9; this.seed = Math.random() * 10;
    }
    buildBody() {}                    // the animal is built after the base constructor, see buildAnimal
    setAvatar(img) { this.img = img; } // animals have their own face
    setVideo() {}

    buildAnimal() {
      const sp = this.species, C = FUR[sp];
      const fur = furMat(C.fur), light = furMat(C.light), dark = furMat(C.dark);
      this.hoodie = new THREE.MeshPhysicalMaterial({ color: '#5b8def', roughness: 0.95, sheen: 0.8, sheenRoughness: 0.8, sheenColor: new THREE.Color('#ffffff') });
      this.hoodieDark = new THREE.MeshStandardMaterial({ color: '#4070c0', roughness: 0.95 });
      const pants = plain('#384260', { roughness: 0.9 });
      const b = this.body;
      // legs: thigh from the hip, shin from the knee
      this.legs = [-0.1, 0.1].map(x => {
        const hip = pivot(b, x, HIP, 0);
        part(hip, capsule(0.08, 0.12), pants, 0, -0.1, 0);
        const knee = pivot(hip, 0, -0.2, 0);
        part(knee, capsule(0.072, 0.1), pants, 0, -0.08, 0);
        part(knee, sphere(0.08), sp === 'panda' ? dark : fur, 0, -0.2, 0.035, 1.05, 0.7, 1.35); // foot
        return { hip, knee };
      });
      // body in a hoodie, with a pocket, hood and strings
      this.torso = pivot(b, 0, 0.72, 0);
      part(this.torso, capsule(0.2, 0.18), this.hoodie, 0, 0, 0, 1.05, 1, 0.85);
      part(this.torso, sphere(0.1), this.hoodieDark, 0, -0.1, 0.13, 1.5, 0.6, 0.35);       // front pocket
      part(this.torso, torus(0.13, 0.055), this.hoodie, 0, 0.26, -0.1, 1, 1, 1).rotation.x = -1.2; // hood
      for (const x of [-0.05, 0.05]) part(this.torso, cylG(0.008, 0.14), plain('#f4f1ea'), x, 0.12, 0.165);
      if (sp === 'fox' || sp === 'cat' || sp === 'raccoon') part(this.torso, sphere(0.1), light, 0, 0.24, 0.1, 1.2, 0.6, 0.6); // fluffy chest
      // arms: sleeve + paw
      this.arms = [-0.25, 0.25].map((x, i) => {
        const sh = pivot(b, x, 0.93, 0);
        const sleeve = part(sh, capsule(0.068, 0.2), this.hoodie, 0, -0.14, 0);
        sleeve.rotation.z = (i ? 1 : -1) * 0.12;   // arms[0] is the right arm (-x), arms[1] the left
        const paw = part(sh, sphere(0.068), sp === 'panda' || sp === 'koala' ? dark : fur, (i ? 1 : -1) * 0.025, -0.31, 0);
        return { sh, paw };
      });
      // head
      const head = this.head = pivot(b, 0, 1.27, 0);
      part(head, sphere(0.29), fur, 0, 0, 0, 1.08, 0.96, 1);
      this.eyes = pivot(head, 0, 0.03, 0);
      const eyeY = sp === 'frog' ? 0.2 : 0, eyeZ = sp === 'frog' ? 0.2 : 0.255, eyeX = sp === 'frog' ? 0.13 : 0.11;
      if (sp === 'frog') for (const s of [-1, 1]) part(head, sphere(0.1), fur, s * eyeX, eyeY + 0.03, 0.12);
      for (const s of [-1, 1]) {
        if (sp === 'raccoon' || sp === 'panda') {
          const patch = part(head, sphere(0.075), dark, s * 0.11, 0.02, 0.215, 1.15, 0.85, 0.5);
          patch.rotation.z = s * (sp === 'panda' ? -0.5 : 0.2);
        }
        part(this.eyes, sphere(0.042), plain('#15151a', { roughness: 0.15 }), s * eyeX, eyeY, eyeZ, 1, 1.1, 0.7);
        part(this.eyes, sphere(0.012), plain('#ffffff', { roughness: 0.1, emissive: '#ffffff', emissiveIntensity: 0.4 }), s * eyeX + 0.014, eyeY + 0.018, eyeZ + 0.03);
        part(head, sphere(0.045), plain('#f29b9b', { transparent: true, opacity: 0.55, roughness: 1 }), s * 0.18, -0.08, 0.2, 1, 0.6, 0.4); // cheeks
      }
      if (sp === 'raccoon') part(head, torus(0.17, 0.035, Math.PI), dark, 0, 0.04, 0.17, 1, 0.5, 1).rotation.x = 0.2;
      // muzzle and nose
      if (sp === 'frog') {
        part(head, torus(0.09, 0.012, Math.PI), plain('#2f5a28'), 0, -0.06, 0.26, 1, 1, 1).rotation.z = Math.PI; // smile
      } else {
        const long = sp === 'fox' ? 1.45 : sp === 'cat' ? 0.9 : 1.1;
        part(head, sphere(0.12), light, 0, -0.08, 0.2 + (long - 1) * 0.06, 1.2, 0.8, long);
        const nose = sp === 'koala' ? part(head, sphere(0.06), dark, 0, -0.02, 0.29, 0.85, 1.15, 0.7)
          : part(head, sphere(0.035), plain(sp === 'bunny' ? '#e07a8f' : '#2a1f1c', { roughness: 0.25 }), 0, -0.05, 0.31 + (long - 1) * 0.1, 1.2, 0.85, 1);
        nose.castShadow = false;
      }
      if (sp === 'cat') for (const s of [-1, 1]) for (const k of [-1, 0, 1]) {
        const w = part(head, cylG(0.003, 0.18), plain('#ffffff'), s * 0.16, -0.08 + k * 0.022, 0.25);
        w.rotation.z = Math.PI / 2 + k * 0.15 * s;
      }
      // ears
      this.ears = [];
      for (const s of [-1, 1]) {
        let ear;
        if (sp === 'bear' || sp === 'panda') {
          ear = pivot(head, s * 0.2, 0.21, -0.02);
          part(ear, sphere(0.09), sp === 'panda' ? dark : fur, 0, 0, 0, 1, 1, 0.6);
          if (sp === 'bear') part(ear, sphere(0.05), light, 0, 0, 0.035, 1, 1, 0.4);
        } else if (sp === 'koala') {
          ear = pivot(head, s * 0.26, 0.14, -0.02);
          part(ear, sphere(0.13), fur, 0, 0, 0, 1, 1, 0.5);
          part(ear, sphere(0.085), light, 0, 0, 0.04, 1, 1, 0.35);
        } else if (sp === 'bunny') {
          ear = pivot(head, s * 0.1, 0.22, -0.02);
          part(ear, capsule(0.055, 0.28), fur, 0, 0.2, 0, 1, 1, 0.55);
          part(ear, capsule(0.03, 0.22), plain('#f2b3c0', { roughness: 0.9 }), 0, 0.2, 0.03, 1, 1, 0.3);
          ear.rotation.z = -s * 0.12;
        } else if (sp === 'fox' || sp === 'cat' || sp === 'raccoon') {
          const r = sp === 'fox' ? 0.095 : 0.08, h = sp === 'fox' ? 0.2 : 0.15;
          ear = pivot(head, s * 0.17, 0.22, 0);
          part(ear, cone(r, h), fur, 0, h / 2, 0, 1, 1, 0.55);
          part(ear, cone(r * 0.55, h * 0.6), sp === 'raccoon' ? light : plain('#3b2a26', { roughness: 0.9 }), 0, h * 0.42, 0.025, 1, 1, 0.4);
          ear.rotation.z = -s * 0.3;
        }
        if (ear) this.ears.push(ear);
      }
      // tail
      this.tail = pivot(b, 0, 0.5, -0.17);
      if (sp === 'fox') {
        part(this.tail, sphere(0.12), fur, 0, 0.1, -0.12, 0.9, 0.9, 1.9).rotation.x = -0.6;
        part(this.tail, sphere(0.07), light, 0, 0.24, -0.3, 1, 1, 1.2);
      } else if (sp === 'raccoon') {
        for (let i = 0; i < 4; i++) part(this.tail, sphere(0.08), i % 2 ? dark : fur, 0, 0.04 + i * 0.05, -0.08 - i * 0.07, 1, 1, 0.8);
      } else if (sp === 'cat') {
        const curve = new THREE.CatmullRomCurve3([[0, 0, 0], [0, 0.1, -0.15], [0, 0.35, -0.2], [0, 0.5, -0.12]].map(p => new THREE.Vector3(...p)));
        part(this.tail, geo('cattail', () => new THREE.TubeGeometry(curve, 20, 0.032, 8)), fur);
      } else if (sp === 'bunny' || sp === 'panda' || sp === 'bear') {
        part(this.tail, sphere(0.07), sp === 'bunny' ? light : sp === 'panda' ? dark : fur);
      }
      this.buildAccessory(head);
      this.buildProps();
      this.root.traverse(o => { if (o.isMesh) o.raycast = () => {}; });
    }

    buildAccessory(head) {
      const a = this.acc;
      if (a === 'glasses') {
        const m = plain('#3a2a20', { roughness: 0.4 });
        for (const s of [-1, 1]) part(head, torus(0.058, 0.009), m, s * 0.11, 0.03, 0.29);
        part(head, cylG(0.007, 0.06), m, 0, 0.04, 0.3).rotation.z = Math.PI / 2;
        const lens = plain('#cfe8ff', { transparent: true, opacity: 0.18, roughness: 0.05 });
        for (const s of [-1, 1]) { const l = part(head, geo('lens', () => new THREE.CircleGeometry(0.055, 20)), lens, s * 0.11, 0.03, 0.292); l.castShadow = false; }
      } else if (a === 'beanie') {
        const m = furMat('#c0453a');
        part(head, geo('beanie', () => new THREE.SphereGeometry(0.305, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2)), m, 0, 0.04, -0.01, 1.08, 1.05, 1.02);
        part(head, torus(0.3, 0.04), furMat('#d9584c'), 0, 0.06, -0.01, 1.08, 1.02, 1).rotation.x = Math.PI / 2;
        part(head, sphere(0.07), furMat('#f2efe8'), 0, 0.36, -0.01);
      } else if (a === 'headphones') {
        const m = plain('#24262e', { roughness: 0.4 });
        part(head, torus(0.3, 0.02, Math.PI), m, 0, 0.02, 0, 1.06, 1.02, 1);
        for (const s of [-1, 1]) {
          const cup = part(head, cylG(0.08, 0.06), m, s * 0.31, 0.0, 0);
          cup.rotation.z = Math.PI / 2;
          part(head, cylG(0.065, 0.02), plain('#5b8def'), s * 0.345, 0.0, 0).rotation.z = Math.PI / 2;
        }
      }
    }

    // props for studying: an open book held up, and a pen in the right paw
    buildProps() {
      this.book = new THREE.Group();
      const cover = plain('#2f6fd6', { roughness: 0.8 }), paper = plain('#f4f1e8', { roughness: 0.95 });
      for (const sx of [-1, 1]) {
        const half = new THREE.Group(); half.rotation.y = sx * 0.28;
        part(half, geo('bc', () => new THREE.BoxGeometry(0.15, 0.21, 0.01)), cover, sx * 0.075, 0, 0);
        part(half, geo('bp', () => new THREE.BoxGeometry(0.14, 0.2, 0.012)), paper, sx * 0.074, 0, 0.008);
        this.book.add(half);
      }
      this.book.visible = false; this.body.add(this.book);
      this.pen = part(this.arms[0].paw, cylG(0.007, 0.13), plain('#1d2030'), 0, -0.02, 0.05);
      this.pen.rotation.x = 1.1; this.pen.visible = false;
    }

    tagHeight(p) {
      const tall = this.species === 'bunny' ? 0.22 : this.acc === 'beanie' ? 0.08 : 0;
      return (p.pose === 'lie' ? 1.25 : p.pose === 'sit' ? 2.0 : 1.95) + (p.pose === 'lie' ? 0 : tall);
    }

    applyPose(p, dt, now) {
      this.hoodie.color.set(p.color || '#5b8def');
      this.hoodieDark.color.copy(this.hoodie.color).multiplyScalar(0.8);
      const t = now / 1000 + this.seed;
      const L = this.legs, A = this.arms;
      // reset every pivot, then apply this frame's pose on top
      for (const l of L) { l.hip.rotation.set(0, 0, 0); l.knee.rotation.set(0, 0, 0); }
      for (const a of A) a.sh.rotation.set(0, 0, 0);
      this.head.rotation.set(0, 0, 0); this.body.rotation.set(0, 0, 0); this.torso.scale.set(1, 1, 1);
      this.book.visible = false; this.pen.visible = false;
      // blink every few seconds
      if (now > this.blinkAt + 160) { if (Math.random() < dt * 0.35) this.blinkAt = now; }
      this.eyes.scale.y = now - this.blinkAt < 140 ? 0.15 : 1;
      this.ears.forEach((e, i) => { e.rotation.x = Math.max(0, Math.sin(t * 0.7 + i * 2) - 0.92) * 3; });
      const breathe = Math.sin(t * 2.2) * 0.012;
      this.torso.scale.set(1 + breathe * 0.5, 1 + breathe, 1 + breathe * 0.5);
      this.tail.rotation.y = Math.sin(t * (p.moving ? 9 : 2)) * (p.moving ? 0.35 : 0.18);

      this.tail.visible = p.pose !== 'sit'; // sitting, the tail would poke through the chair's back
      if (p.pose === 'sit') {
        this.body.position.set(0, 0.06, -0.08);
        for (const l of L) { l.hip.rotation.x = -Math.PI / 2; l.knee.rotation.x = Math.PI / 2 - 0.15; }
        this.studyPose(p.act, t);
      } else if (p.pose === 'lie') {
        this.body.rotation.x = -Math.PI / 2; this.body.position.set(0, 0.76, 0);
        A[0].sh.rotation.z = -0.15; A[1].sh.rotation.z = 0.15;
      } else {
        const moving = p.moving;
        const sw = moving ? Math.sin(p.walkT * (p.running ? 14 : 11)) * (p.running ? 0.8 : 0.55) : 0;
        const bob = moving ? Math.abs(Math.sin(p.walkT * (p.running ? 14 : 11))) * 0.05 : 0;
        this.body.position.set(0, bob, 0);
        this.body.rotation.z = moving ? Math.sin(p.walkT * 11) * 0.04 : Math.sin(t * 1.1) * 0.012;
        L[0].hip.rotation.x = sw; L[1].hip.rotation.x = -sw;
        L[0].knee.rotation.x = Math.max(0, -sw) * 1.1; L[1].knee.rotation.x = Math.max(0, sw) * 1.1;
        A[0].sh.rotation.x = -sw * 0.9; A[1].sh.rotation.x = sw * 0.9;
        A[0].sh.rotation.z = -0.08; A[1].sh.rotation.z = 0.08;   // negative z swings the right arm outwards
        if (p.seat === 'present') {   // presenting: point at the screen now and then
          const k = Math.max(0, Math.sin(t * 0.8));
          A[0].sh.rotation.x = -1.3 * k; A[0].sh.rotation.z = -0.5 * k - 0.08;
          this.head.rotation.y = -0.4 * k;
        }
      }
      if (p.speaking) this.head.rotation.x += Math.sin(t * 9) * 0.04;
    }

    // what the paws do at a desk: type on the laptop, write in a notebook, or hold a book
    studyPose(act, t) {
      const A = this.arms;
      if (act === 'type') {
        A[0].sh.rotation.x = -1.15 + Math.sin(t * 13) * 0.06;
        A[1].sh.rotation.x = -1.15 + Math.sin(t * 13 + 1.8) * 0.06;
        A[0].sh.rotation.z = 0.25; A[1].sh.rotation.z = -0.25;
        this.head.rotation.x = 0.12;
      } else if (act === 'write') {
        const busy = Math.sin(t * 0.9) > -0.6 ? 1 : 0;
        A[1].sh.rotation.x = -1.0; A[1].sh.rotation.z = -0.3;
        A[0].sh.rotation.x = -1.05 + Math.cos(t * 7) * 0.05 * busy; A[0].sh.rotation.z = 0.2 + Math.sin(t * 7) * 0.06 * busy;
        this.pen.visible = true;
        this.head.rotation.x = 0.32;
      } else if (act === 'read') {
        A[0].sh.rotation.x = -1.45; A[1].sh.rotation.x = -1.45;
        A[0].sh.rotation.z = 0.38; A[1].sh.rotation.z = -0.38;
        this.book.visible = true; this.book.position.set(0, 0.98, 0.3); this.book.rotation.set(-0.5, 0, 0);
        this.head.rotation.x = 0.22 + Math.sin(t * 0.7) * 0.03;
      } else {
        A[0].sh.rotation.x = A[1].sh.rotation.x = -0.5;
      }
    }
  };
}

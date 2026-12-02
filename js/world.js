// Monde du skatepark : champ de hauteur (physique) + maillages (rendu) + lignes de grind.
import * as THREE from 'three';

export const PARK_HALF = 60; // le park fait 120 x 120 m

// ---------------------------------------------------------------------------
// Formes du champ de hauteur
// ---------------------------------------------------------------------------

// Quarter pipe : origine = pied de la courbe, angle phi.
// n = direction de montée, t = direction de la largeur.
class QuarterPipe {
  constructor({ x, z, phi, width, radius, deck = 2.5 }) {
    this.o = { x, z };
    this.phi = phi;
    this.n = { x: Math.cos(phi), z: -Math.sin(phi) };
    this.t = { x: Math.sin(phi), z: Math.cos(phi) };
    this.W = width;
    this.R = radius;
    this.D = deck;
    this.lipU = radius * 0.985;
  }
  local(x, z) {
    const dx = x - this.o.x, dz = z - this.o.z;
    return { u: dx * this.n.x + dz * this.n.z, w: dx * this.t.x + dz * this.t.z };
  }
  height(x, z) {
    const { u, w } = this.local(x, z);
    if (Math.abs(w) > this.W / 2 || u < 0 || u > this.R + this.D) return 0;
    if (u >= this.R) return this.R;
    const uc = Math.min(u, this.R * 0.999);
    return this.R - Math.sqrt(this.R * this.R - uc * uc);
  }
}

// Boîte avec éventuels plans inclinés aux extrémités (funbox, ledge, kicker).
// Repère local : axe u (longueur) = (cos a, -sin a), axe w = (sin a, cos a)
class Box {
  constructor({ x, z, a = 0, len, wid, h, slope = 0, slopeStart = true, slopeEnd = true }) {
    this.c = { x, z };
    this.a = a;
    this.u = { x: Math.cos(a), z: -Math.sin(a) };
    this.w = { x: Math.sin(a), z: Math.cos(a) };
    this.len = len; // longueur du plateau
    this.wid = wid;
    this.h = h;
    this.slope = slope; // longueur des plans inclinés
    this.slopeStart = slopeStart;
    this.slopeEnd = slopeEnd;
  }
  height(x, z) {
    const dx = x - this.c.x, dz = z - this.c.z;
    const u = dx * this.u.x + dz * this.u.z;
    const w = dx * this.w.x + dz * this.w.z;
    if (Math.abs(w) > this.wid / 2) return 0;
    const hl = this.len / 2;
    if (Math.abs(u) <= hl) return this.h;
    if (this.slope <= 0) return 0;
    if (u > hl && !this.slopeEnd) return 0;
    if (u < -hl && !this.slopeStart) return 0;
    const d = Math.abs(u) - hl;
    if (d > this.slope) return 0;
    return this.h * (1 - d / this.slope);
  }
}

// ---------------------------------------------------------------------------
// Construction du monde
// ---------------------------------------------------------------------------

export class World {
  constructor(scene) {
    this.scene = scene;
    this.shapes = [];
    this.rails = []; // { a: Vector3, b: Vector3, kind: 'rail'|'ledge'|'coping' }
    this.quarters = [];

    this.buildGround();
    this.buildPark();
  }

  // Hauteur du sol au point (x, z)
  height(x, z) {
    let h = 0;
    for (const s of this.shapes) {
      const v = s.height(x, z);
      if (v > h) h = v;
    }
    return h;
  }

  // Gradient (dh/dx, dh/dz) par différences finies, pente bornée
  gradient(x, z) {
    const e = 0.02;
    let gx = (this.height(x + e, z) - this.height(x - e, z)) / (2 * e);
    let gz = (this.height(x, z + e) - this.height(x, z - e)) / (2 * e);
    const m = Math.hypot(gx, gz);
    const MAX = 14;
    if (m > MAX) { gx *= MAX / m; gz *= MAX / m; }
    return { x: gx, z: gz };
  }

  // Quarter pipe dont on est sur la courbe près du coping
  quarterAtLip(x, z) {
    for (const q of this.quarters) {
      const { u, w } = q.local(x, z);
      if (Math.abs(w) <= q.W / 2 && u >= q.lipU && u < q.R) return q;
    }
    return null;
  }

  quarterNearCoping(x, z) {
    let best = null, bd = 1;
    for (const q of this.quarters) {
      const { u, w } = q.local(x, z);
      const d = Math.abs(u - q.R);
      if (Math.abs(w) <= q.W / 2 + 0.2 && d < bd) { bd = d; best = q; }
    }
    return best;
  }

  // ------------------------------------------------------------------ sol
  buildGround() {
    const size = 1024;
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#9aa0a6';
    ctx.fillRect(0, 0, size, size);
    // grain du béton
    for (let i = 0; i < 9000; i++) {
      const g = 130 + Math.random() * 60;
      ctx.fillStyle = `rgba(${g},${g},${g + 4},0.35)`;
      ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
    }
    // joints des dalles
    ctx.strokeStyle = 'rgba(60,64,70,0.55)';
    ctx.lineWidth = 3;
    const step = size / 4;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath(); ctx.moveTo(i * step, 0); ctx.lineTo(i * step, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * step); ctx.lineTo(size, i * step); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(PARK_HALF / 8, PARK_HALF / 8);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(PARK_HALF * 2, PARK_HALF * 2),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // herbe autour
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(600, 600),
      new THREE.MeshStandardMaterial({ color: 0x4f7a3a, roughness: 1 })
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.02;
    grass.receiveShadow = true;
    this.scene.add(grass);

    // muret d'enceinte
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x6b5b4b, roughness: 0.9 });
    const L = PARK_HALF * 2 + 1;
    const walls = [
      [0, -PARK_HALF - 0.5, L, 1],
      [0, PARK_HALF + 0.5, L, 1],
      [-PARK_HALF - 0.5, 0, 1, L],
      [PARK_HALF + 0.5, 0, 1, L],
    ];
    for (const [x, z, w, d] of walls) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, d), wallMat);
      m.position.set(x, 0.6, z);
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
    }

    // quelques arbres hors du park
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6b2a, roughness: 1 });
    for (let i = 0; i < 40; i++) {
      const ang = Math.random() * Math.PI * 2;
      const r = PARK_HALF + 6 + Math.random() * 30;
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 3, 6), trunkMat);
      trunk.position.y = 1.5;
      const s = 2 + Math.random() * 1.6;
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), leafMat);
      leaf.position.y = 3 + s * 0.6;
      trunk.castShadow = leaf.castShadow = true;
      g.add(trunk, leaf);
      g.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
      this.scene.add(g);
    }
  }

  // ------------------------------------------------------------------ modules
  buildPark() {
    const rampMat = new THREE.MeshStandardMaterial({ color: 0xd9c7a3, roughness: 0.7, side: THREE.DoubleSide });
    const rampMat2 = new THREE.MeshStandardMaterial({ color: 0x7fb0d6, roughness: 0.7, side: THREE.DoubleSide });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0xb8b8b0, roughness: 0.85 });
    this.rampMat = rampMat;

    // Half-pipe au nord : deux quarters face à face, fond plat de 6 m
    const hpZ = -38, hpW = 14, R = 3.6, flat = 6;
    const startQ = this.addQuarter({ x: flat / 2, z: hpZ, phi: 0, width: hpW, radius: R }, rampMat);
    // point de départ : sur la plateforme, juste derrière le coping, face à la rampe
    this.spawn = {
      x: startQ.o.x + startQ.n.x * (startQ.R + 0.6),
      z: startQ.o.z + startQ.n.z * (startQ.R + 0.6),
      yaw: Math.atan2(-startQ.n.x, -startQ.n.z),
    };
    this.addQuarter({ x: -flat / 2, z: hpZ, phi: Math.PI, width: hpW, radius: R }, rampMat);

    // Mini-rampe à l'est (orientée nord-sud)
    const mrX = 38, mrR = 2.2, mrFlat = 4;
    this.addQuarter({ x: mrX, z: mrFlat / 2, phi: -Math.PI / 2, width: 10, radius: mrR, deck: 2 }, rampMat2);
    this.addQuarter({ x: mrX, z: -mrFlat / 2, phi: Math.PI / 2, width: 10, radius: mrR, deck: 2 }, rampMat2);

    // Quarters isolés en bord de park
    this.addQuarter({ x: -30, z: 45, phi: -Math.PI / 2, width: 12, radius: 2.6 }, rampMat2);
    this.addQuarter({ x: -45, z: 5, phi: Math.PI, width: 16, radius: 3 }, rampMat);

    // Funbox au centre avec rail au sommet
    this.addBox({ x: 0, z: 6, a: Math.PI / 2, len: 6, wid: 5, h: 0.8, slope: 3.5 }, concreteMat);
    this.addRail(new THREE.Vector3(1.2, 1.25, 8.6), new THREE.Vector3(1.2, 1.25, 3.4), 'rail');

    // Ledges
    this.addLedge({ x: -14, z: -12, a: 0, len: 10, wid: 0.8, h: 0.45 }, concreteMat);
    this.addLedge({ x: 16, z: 22, a: Math.PI / 2, len: 9, wid: 0.8, h: 0.55 }, concreteMat);
    this.addLedge({ x: -18, z: 24, a: Math.PI / 4, len: 8, wid: 1, h: 0.4 }, concreteMat);

    // Rails plats
    this.addRail(new THREE.Vector3(12, 0.45, -8), new THREE.Vector3(24, 0.45, -8), 'rail', true);
    this.addRail(new THREE.Vector3(-30, 0.5, -20), new THREE.Vector3(-30, 0.5, -6), 'rail', true);

    // Kickers (tremplins)
    this.addBox({ x: 10, z: 36, a: Math.PI / 2, len: 0.3, wid: 3, h: 0.7, slope: 2.6, slopeStart: false }, rampMat2);
    this.addBox({ x: -6, z: -16, a: Math.PI, len: 0.3, wid: 3, h: 0.6, slope: 2.2, slopeStart: false }, rampMat2);

    // Pyramide : boîte avec plans inclinés + rail descendant (hubba)
    this.addBox({ x: 25, z: 5, a: 0, len: 3, wid: 6, h: 1, slope: 3.5 }, concreteMat);
    this.addRail(new THREE.Vector3(26.5, 1.45, 7.6), new THREE.Vector3(30, 0.45, 7.6), 'rail', true);
  }

  addQuarter(opts, mat) {
    const q = new QuarterPipe(opts);
    this.shapes.push(q);
    this.quarters.push(q);

    // profil (u, h) puis extrusion sur la largeur
    const shape = new THREE.Shape();
    const N = 24;
    shape.moveTo(0, 0);
    for (let i = 1; i <= N; i++) {
      const u = (q.R * i) / N;
      shape.lineTo(u, q.R - Math.sqrt(Math.max(q.R * q.R - u * u, 0)));
    }
    shape.lineTo(q.R + q.D, q.R);
    shape.lineTo(q.R + q.D, 0);
    shape.lineTo(0, 0);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: q.W, bevelEnabled: false, curveSegments: 1 });
    geo.translate(0, 0, -q.W / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.y = q.phi;
    mesh.position.set(q.o.x, 0, q.o.z);
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);

    // traits sur la courbe pour lire la pente vue du dessus
    const lineMat = new THREE.LineBasicMaterial({ color: 0x8a7a5a, transparent: true, opacity: 0.6 });
    for (let i = 1; i < 6; i++) {
      const u = (q.R * 0.985 * i) / 6;
      const h = q.R - Math.sqrt(q.R * q.R - u * u) + 0.01;
      const g = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(u, h, -q.W / 2), new THREE.Vector3(u, h, q.W / 2),
      ]);
      const l = new THREE.Line(g, lineMat);
      l.rotation.y = q.phi;
      l.position.set(q.o.x, 0, q.o.z);
      this.scene.add(l);
    }

    // coping (tube métallique) : grindable
    const a = new THREE.Vector3(q.o.x + q.n.x * q.R - q.t.x * q.W / 2, q.R, q.o.z + q.n.z * q.R - q.t.z * q.W / 2);
    const b = new THREE.Vector3(q.o.x + q.n.x * q.R + q.t.x * q.W / 2, q.R, q.o.z + q.n.z * q.R + q.t.z * q.W / 2);
    this.addRail(a, b, 'coping');
    return q;
  }

  addBox(opts, mat) {
    const b = new Box(opts);
    this.shapes.push(b);
    const hl = b.len / 2;
    const shape = new THREE.Shape();
    const s0 = b.slope > 0 && b.slopeStart ? b.slope : 0;
    const s1 = b.slope > 0 && b.slopeEnd ? b.slope : 0;
    shape.moveTo(-hl - s0, 0);
    shape.lineTo(-hl, b.h);
    shape.lineTo(hl, b.h);
    shape.lineTo(hl + s1, 0);
    shape.lineTo(-hl - s0, 0);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: b.wid, bevelEnabled: false });
    geo.translate(0, 0, -b.wid / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.y = b.a;
    mesh.position.set(b.c.x, 0, b.c.z);
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    return b;
  }

  addLedge(opts, mat) {
    const b = this.addBox({ ...opts, slope: 0 }, mat);
    // les deux arêtes supérieures sont grindables
    for (const side of [-1, 1]) {
      const off = side * (b.wid / 2);
      const a = new THREE.Vector3(
        b.c.x - b.u.x * b.len / 2 + b.w.x * off, b.h, b.c.z - b.u.z * b.len / 2 + b.w.z * off);
      const c = new THREE.Vector3(
        b.c.x + b.u.x * b.len / 2 + b.w.x * off, b.h, b.c.z + b.u.z * b.len / 2 + b.w.z * off);
      this.addRail(a, c, 'ledge');
    }
    // cornière métallique visuelle
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0x555a60, metalness: 0.6, roughness: 0.4 });
    const edge = new THREE.Mesh(new THREE.BoxGeometry(b.len, 0.04, b.wid + 0.04), edgeMat);
    edge.rotation.y = b.a;
    edge.position.set(b.c.x, b.h + 0.01, b.c.z);
    this.scene.add(edge);
  }

  addRail(a, b, kind, withPosts = false) {
    this.rails.push({ a, b, kind });
    if (kind === 'ledge') return;
    const mat = new THREE.MeshStandardMaterial({
      color: kind === 'coping' ? 0xcfd4da : 0xe0472f, metalness: 0.7, roughness: 0.3,
    });
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const r = kind === 'coping' ? 0.06 : 0.045;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat);
    tube.position.copy(a).addScaledVector(dir, 0.5);
    tube.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    tube.castShadow = true;
    this.scene.add(tube);

    if (withPosts) {
      const postMat = new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.5, roughness: 0.5 });
      const n = Math.max(2, Math.round(len / 3) + 1);
      for (let i = 0; i < n; i++) {
        const p = a.clone().lerp(b, n === 1 ? 0.5 : (i / (n - 1)) * 0.9 + 0.05);
        const base = this.height(p.x, p.z);
        const h = p.y - base;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, h, 6), postMat);
        post.position.set(p.x, base + h / 2, p.z);
        post.castShadow = true;
        this.scene.add(post);
      }
    }
  }
}

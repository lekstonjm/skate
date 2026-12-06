// Parcours généré à l'infini devant la planche : kickers, funbox, cônes, barres.
// Coordonnées : x = latéral (droite +), d = distance parcourue. En 3D : z = -d.
import * as THREE from 'three';

const AHEAD = 30;   // on génère jusqu'à 30 m devant
const BEHIND = 6;   // on supprime ce qui est 6 m derrière

const mats = {
  wood: new THREE.MeshStandardMaterial({ color: 0xd9b77e, roughness: 0.7 }),
  wood2: new THREE.MeshStandardMaterial({ color: 0x7fb0d6, roughness: 0.7 }),
  concrete: new THREE.MeshStandardMaterial({ color: 0xc4c4bc, roughness: 0.85 }),
  metal: new THREE.MeshStandardMaterial({ color: 0xcfd4da, metalness: 0.7, roughness: 0.3 }),
  orange: new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.6 }),
  white: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }),
  red: new THREE.MeshStandardMaterial({ color: 0xe0302a, roughness: 0.5 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.6 }),
  line: new THREE.MeshStandardMaterial({ color: 0x000000, transparent: true, opacity: 0.25 }),
};

// profil (d, h) extrudé sur la largeur -> mesh posé dans le monde
function profileMesh(points, width, mat) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (const [a, b] of points.slice(1)) shape.lineTo(a, b);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geo.translate(0, 0, -width / 2);
  // flancs plus sombres que la surface roulable pour bien lire le volume
  const side = mat.clone();
  side.color.multiplyScalar(0.6);
  const m = new THREE.Mesh(geo, [side, mat]);
  // lattes sur les pentes
  for (let i = 0; i < points.length - 1; i++) {
    const [a0, b0] = points[i], [a1, b1] = points[i + 1];
    if (b1 === b0 || a1 === a0) continue;
    const ang = Math.atan2(b1 - b0, a1 - a0);
    for (let k = 1; k < 4; k++) {
      const t = k / 4;
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, width * 0.98), mats.line);
      slat.position.set(a0 + (a1 - a0) * t, b0 + (b1 - b0) * t + 0.004, 0);
      slat.rotation.z = ang;
      m.add(slat);
    }
  }
  // axe x du profil -> -z du monde (vers l'avant), axe z extrudé -> x du monde
  m.rotation.y = Math.PI / 2;
  m.castShadow = m.receiveShadow = true;
  return m;
}

export class Course {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.nextD = 14; // premier module après quelques mètres
  }

  reset() {
    for (const it of this.items) this.scene.remove(it.mesh);
    this.items = [];
    this.nextD = 14;
  }

  // retire les modules autour d'une position (après une chute)
  clearNear(d, r) {
    this.items = this.items.filter((it) => {
      if (it.d + (it.len || 0) > d - r && it.d < d + r) { this.scene.remove(it.mesh); return false; }
      return true;
    });
  }

  // Hauteur du sol roulable en (x, d)
  height(x, d) {
    let h = 0;
    for (const it of this.items) {
      if (!it.h) continue;
      const v = it.h(x - it.x, d - it.d);
      if (v > h) h = v;
    }
    return h;
  }

  update(boardX, boardD) {
    while (this.nextD < boardD + AHEAD) {
      this.spawn(this.nextD, boardX);
    }
    this.items = this.items.filter((it) => {
      if (it.d + (it.len || 0) < boardD - BEHIND) {
        this.scene.remove(it.mesh);
        it.mesh.traverse((o) => o.geometry && o.geometry.dispose());
        return false;
      }
      return true;
    });
  }

  spawn(d, aroundX) {
    const x = aroundX + (Math.random() - 0.5) * 2.4;
    const r = Math.random();
    let it;
    if (r < 0.3) it = this.kicker(x, d);
    else if (r < 0.5) it = this.funbox(x, d);
    else if (r < 0.75) it = this.cones(x, d);
    else it = this.bar(x, d);
    this.items.push(it);
    this.scene.add(it.mesh);
    this.nextD = d + (it.len || 0) + 7 + Math.random() * 7;
  }

  // ------------------------------------------------------------------ modules roulables
  kicker(x, d) {
    const w = 1.4, L = 1.6, H = 0.42;
    const mesh = profileMesh([[0, 0], [L, H], [L, 0], [0, 0]], w, Math.random() < 0.5 ? mats.wood : mats.wood2);
    // lèvre métallique en haut
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, w), mats.metal);
    lip.position.set(L - 0.025, H, 0);
    mesh.add(lip);
    mesh.position.set(x, 0, -d);
    return {
      kind: 'kicker', x, d, len: L, mesh,
      h: (dx, dd) => (Math.abs(dx) <= w / 2 && dd >= 0 && dd <= L ? (H * dd) / L : 0),
    };
  }

  funbox(x, d) {
    const w = 1.6, L = 1.3, F = 2.2, H = 0.38;
    const mesh = profileMesh([[0, 0], [L, H], [L + F, H], [2 * L + F, 0], [0, 0]], w, mats.concrete);
    mesh.position.set(x, 0, -d);
    // cornière métallique sur les bords du plateau
    for (const s of [-1, 1]) {
      // repère local du profil : x = avancée, y = hauteur, z = latéral
      const edge = new THREE.Mesh(new THREE.BoxGeometry(F, 0.03, 0.04), mats.metal);
      edge.position.set(L + F / 2, H + 0.01, s * (w / 2 - 0.02));
      mesh.add(edge);
    }
    const len = 2 * L + F;
    return {
      kind: 'funbox', x, d, len, mesh,
      h: (dx, dd) => {
        if (Math.abs(dx) > w / 2 || dd < 0 || dd > len) return 0;
        if (dd < L) return (H * dd) / L;
        if (dd <= L + F) return H;
        return (H * (len - dd)) / L;
      },
    };
  }

  // ------------------------------------------------------------------ obstacles à sauter
  cones(x, d) {
    const g = new THREE.Group();
    const n = 1 + Math.floor(Math.random() * 3);
    const gap = 0.45;
    const parts = [];
    for (let i = 0; i < n; i++) {
      const cx = (i - (n - 1) / 2) * gap;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.36, 16), mats.orange);
      cone.position.set(cx, 0.18, 0);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.06, 16), mats.white);
      band.position.set(cx, 0.2, 0);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.025, 0.3), mats.orange);
      base.position.set(cx, 0.012, 0);
      cone.castShadow = base.castShadow = true;
      g.add(cone, band, base);
      parts.push(cx);
    }
    g.position.set(x, 0, -d);
    const hw = ((n - 1) * gap) / 2 + 0.15;
    return {
      kind: 'cone', name: n > 1 ? `${n} cônes` : 'Cône', bonus: 80 * n,
      x, d, len: 0.15, mesh: g,
      solid: { hw: hw - 0.05, hd: 0.1, H: 0.26 },
    };
  }

  bar(x, d) {
    const g = new THREE.Group();
    const w = 1.6, H = 0.3;
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, w, 10), mats.red);
    rail.rotation.z = Math.PI / 2;
    rail.position.y = H;
    // bandes blanches
    for (let i = -2; i <= 2; i += 2) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.16, 10), mats.white);
      s.rotation.z = Math.PI / 2;
      s.position.set(i * 0.3, H, 0);
      g.add(s);
    }
    g.add(rail);
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, H, 8), mats.dark);
      post.position.set((s * w) / 2, H / 2, 0);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.3), mats.dark);
      foot.position.set((s * w) / 2, 0.01, 0);
      g.add(post, foot);
    }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    g.position.set(x, 0, -d);
    return {
      kind: 'bar', name: 'Barre', bonus: 150,
      x, d, len: 0.05, mesh: g,
      solid: { hw: w / 2, hd: 0.04, H },
    };
  }
}

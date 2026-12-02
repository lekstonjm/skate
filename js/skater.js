// Skateur : modèle 3D + physique (sol / air / grind / chute) + tricks.
import * as THREE from 'three';
import { PARK_HALF } from './world.js';
import { resolveTrick, spinName } from './tricks.js';

const G = 9.8;
const POP = 4.6;          // impulsion verticale d'un ollie (m/s)
const PUSH = 2.4;         // gain de vitesse par poussée
const PUSH_MAX = 9;       // vitesse max atteignable en poussant
const PUMP = 1.1;         // gain par pompage dans une courbe
const MAX_SPEED = 17;
const SPIN_RATE = 6.5;    // rad/s en l'air
const STEP = 1 / 240;     // pas de physique
const BOARD_SCALE = 1.8;
const BOARD_Y = 0.07 * BOARD_SCALE;

const UP = new THREE.Vector3(0, 1, 0);

export class Skater {
  constructor(scene, world, score) {
    this.world = world;
    this.score = score;
    this.p = new THREE.Vector3();
    this.v = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.buildModel(scene);
    this.spawn();
  }

  // ------------------------------------------------------------------ modèle
  buildModel(scene) {
    this.root = new THREE.Group();
    scene.add(this.root);

    // planche (pivot pour les flips)
    this.board = new THREE.Group();
    this.board.position.y = BOARD_Y;
    // planche agrandie pour rester lisible avec la caméra haute
    this.board.scale.setScalar(BOARD_SCALE);
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.03, 0.82),
      new THREE.MeshStandardMaterial({ color: 0xf2a33a, roughness: 0.6 })
    );
    const grip = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.005, 0.74),
      new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 1 })
    );
    grip.position.y = 0.018;
    // nose / tail relevés
    const kickMat = new THREE.MeshStandardMaterial({ color: 0xf2a33a, roughness: 0.6 });
    // nose en blanc pour voir de quel côté on roule
    const noseMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
    for (const s of [-1, 1]) {
      const kick = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.03, 0.16), s > 0 ? noseMat : kickMat);
      kick.position.set(0, 0.035, s * 0.47);
      kick.rotation.x = s * -0.35;
      this.board.add(kick);
    }
    // graphique sous la planche (visible pendant les flips)
    const graphic = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.005, 0.6),
      new THREE.MeshStandardMaterial({ color: 0x2a7bd4 })
    );
    graphic.position.y = -0.018;
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0xf5f0e6, roughness: 0.5 });
    const truckMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.8, roughness: 0.3 });
    for (const z of [-0.28, 0.28]) {
      const truck = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.05), truckMat);
      truck.position.set(0, -0.04, z);
      this.board.add(truck);
      for (const x of [-0.1, 0.1]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.035, 10), wheelMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(x, -0.065, z);
        this.board.add(w);
      }
    }
    this.board.add(deck, grip, graphic);
    this.board.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.root.add(this.board);

    // rider : de profil sur la planche (épaules alignées avec la planche)
    this.rider = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: 0xe0b48c });
    const shirt = new THREE.MeshStandardMaterial({ color: 0xd8343a });
    const pants = new THREE.MeshStandardMaterial({ color: 0x2c3e66 });
    const helmet = new THREE.MeshStandardMaterial({ color: 0x24c08a, roughness: 0.4 });

    this.legs = [];
    for (const z of [-0.17, 0.17]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.6, 4, 8), pants);
      leg.position.set(0, 0.5, z);
      this.rider.add(leg);
      this.legs.push(leg);
    }
    this.torso = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.55, 0.42), shirt);
    this.torso.position.y = 1.1;
    this.rider.add(this.torso);
    this.arms = [];
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.5, 4, 8), shirt);
      arm.position.set(0, 1.15, s * 0.42);
      arm.rotation.x = s * 1.1;
      this.rider.add(arm);
      this.arms.push(arm);
    }
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), skin);
    head.position.y = 1.55;
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), helmet);
    lid.position.y = 1.58;
    // visière pour voir où regarde le rider (vers l'avant de la planche)
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.1), helmet);
    nose.position.set(0, 1.6, 0.16);
    this.rider.add(head, lid, nose);
    this.rider.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.rider.visible = false; // vue épurée : seulement la planche
    this.root.add(this.rider);

    // ombre "blob" pour lire la hauteur vue du dessus
    this.blob = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false })
    );
    this.blob.rotation.x = -Math.PI / 2;
    scene.add(this.blob);

    // étincelles de grind
    const sparkGeo = new THREE.BufferGeometry();
    this.sparkPos = new Float32Array(60 * 3);
    this.sparkVel = new Float32Array(60 * 3);
    this.sparkLife = new Float32Array(60);
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    this.sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: 0xffd34d, size: 0.08 }));
    this.sparks.frustumCulled = false;
    scene.add(this.sparks);
    this.sparkIdx = 0;
  }

  // ------------------------------------------------------------------ état
  reset(x, z, yaw) {
    this.p.set(x, this.world.height(x, z), z);
    this.v.set(0, 0, 0);
    this.yaw = yaw;
    this.s = 0;
    this.vyPrev = 0;
    this.state = 'ground';
    this.trick = null;
    this.flipAngle = 0;
    this.shoveAngle = 0;
    this.airSpin = 0;
    this.airTime = 0;
    this.crouch = 0;
    this.pushAnim = 0;
    this.bailTimer = 0;
    this.groundTime = 1;
    this.up.set(0, 1, 0);
  }

  // départ en haut de la rampe principale, face à la courbe
  spawn() {
    const sp = this.world.spawn;
    this.reset(sp.x, sp.z, sp.yaw);
  }

  fwd() { return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }; }

  // ------------------------------------------------------------------ boucle
  update(dt, input, events) {
    for (const e of events) this.handleEvent(e, input);

    let t = dt;
    while (t > 1e-6) {
      const h = Math.min(STEP, t);
      t -= h;
      switch (this.state) {
        case 'ground': this.stepGround(h, input); break;
        case 'air': this.stepAir(h, input); break;
        case 'grind': this.stepGrind(h, input); break;
        case 'bail': this.stepBail(h); break;
      }
    }

    if (this.trick) {
      this.trick.t += dt;
    }
    this.crouch = Math.max(0, this.crouch - dt * 3);
    this.pushAnim = Math.max(0, this.pushAnim - dt * 2.5);
    this.updateSparks(dt);
    this.updateModel(dt);

    const speed = this.state === 'air' ? Math.hypot(this.v.x, this.v.z)
      : this.state === 'grind' ? Math.abs(this.gs) : Math.abs(this.s);
    this.score.setSpeed(speed);
    this.score.setBalance(this.state === 'grind' ? this.balance : null);
    this.score.tick(dt, this.state === 'ground');
  }

  handleEvent(e, input) {
    if (this.state === 'bail') return;
    if (e.type === 'push') {
      if (this.state !== 'ground') return;
      const g = this.world.gradient(this.p.x, this.p.z);
      const slope = Math.hypot(g.x, g.z);
      if (slope > 0.12) {
        // pompage dans une courbe : efficace quand on redescend
        const f = this.fwd();
        const downhill = (g.x * f.x + g.z * f.z) * this.s < 0;
        if (downhill) this.s += Math.sign(this.s || 1) * PUMP * e.strength;
        this.crouch = 1;
      } else if (input.feetCount <= 1 || input.keyboardMode) {
        if (Math.abs(this.s) < PUSH_MAX) {
          const dir = this.s < -0.3 ? -1 : 1;
          this.s += dir * PUSH * e.strength;
          this.s = Math.max(-PUSH_MAX, Math.min(PUSH_MAX, this.s));
        }
        this.pushAnim = 1;
      }
    } else if (e.type === 'pop') {
      if (this.state === 'ground' || this.state === 'grind') {
        this.ollie(e);
      } else if (this.state === 'air' && (!this.trick || this.trick.t >= this.trick.dur)) {
        const tr = resolveTrick(e.first, e.flicks, true);
        if (tr) this.startTrick(tr);
      }
    }
  }

  startTrick(tr) {
    // on garde l'orientation déjà atteinte de la planche
    this.flipBase = this.flipAngle;
    this.shoveBase = this.shoveAngle;
    this.trick = tr;
    this.score.addTrick(tr.name, tr.points);
  }

  ollie(e) {
    const tr = resolveTrick(e.first, e.flicks, false);
    if (this.state === 'grind') {
      this.score.endGrind();
      const d = this.grindDir;
      this.v.set(d.x * this.gs, d.y * this.gs + POP * 0.9, d.z * this.gs);
      if (this.grindRail.kind === 'coping') {
        // retomber dans la rampe
        const q = this.grindQuarter;
        if (q) { this.v.x -= q.n.x * 1.2; this.v.z -= q.n.z * 1.2; }
      }
    } else {
      const g = this.world.gradient(this.p.x, this.p.z);
      const f = this.fwd();
      const m = g.x * f.x + g.z * f.z;
      const c = 1 / Math.sqrt(1 + m * m);
      const n = new THREE.Vector3(-g.x, 1, -g.z).normalize();
      this.v.set(f.x * this.s * c, m * c * this.s, f.z * this.s * c).addScaledVector(n, POP);
    }
    this.p.y += 0.02;
    this.enterAir();
    this.crouch = 1;
    if (tr.name !== 'Ollie' && tr.name !== 'Nollie') this.startTrick(tr);
    else { this.trick = null; this.score.addTrick(tr.name, tr.points); }
  }

  enterAir() {
    this.state = 'air';
    this.airSpin = 0;
    this.airTime = 0;
  }

  // ------------------------------------------------------------------ sol
  stepGround(dt, input) {
    const w = this.world;
    const g = w.gradient(this.p.x, this.p.z);
    const f = this.fwd();
    const m = g.x * f.x + g.z * f.z;
    const cosT = 1 / Math.sqrt(1 + m * m);
    const sinT = m * cosT;

    // gravité le long de la pente
    this.s += -G * sinT * dt;

    // frottements (+ freinage si aucun pied sur la planche)
    let fr = 0.22 + 0.006 * this.s * this.s;
    if (input.feetCount === 0) fr += 5;
    const ds = fr * dt;
    if (Math.abs(this.s) <= ds) this.s = 0; else this.s -= Math.sign(this.s) * ds;
    this.s = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, this.s));

    // direction : inclinaison des pieds (carving)
    const as = Math.abs(this.s);
    const dirSign = this.s < -0.3 ? -1 : 1;
    let yawRate = -input.steer * (0.9 + 0.35 * Math.min(as, 8)) * dirSign;
    // la pente latérale fait tourner la planche vers le bas
    if (as > 0.6) {
      const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      const l = g.x * rx + g.z * rz;
      const norm = Math.sqrt(1 + g.x * g.x + g.z * g.z);
      let lat = (G * -l / norm) / this.s;
      lat = Math.max(-2.5, Math.min(2.5, lat));
      yawRate += lat;
    }
    this.yaw += yawRate * dt;

    // déplacement horizontal
    const nf = this.fwd();
    let nx = this.p.x + nf.x * this.s * cosT * dt;
    let nz = this.p.z + nf.z * this.s * cosT * dt;

    // murs d'enceinte
    const lim = PARK_HALF - 0.5;
    if (Math.abs(nx) > lim || Math.abs(nz) > lim) {
      if (as > 5) return this.bail('Le mur !');
      this.s = -this.s * 0.3;
      return;
    }

    const nh = w.height(nx, nz);
    // marche trop haute : collision
    if (nh - this.p.y > 0.18) {
      if (as > 4.5) return this.bail('Collision');
      this.s = -this.s * 0.3;
      return;
    }

    // arrivée au coping d'un quarter : envol vertical
    const q = w.quarterAtLip(nx, nz);
    if (q && this.s * (nf.x * q.n.x + nf.z * q.n.z) > 0) {
      const v = new THREE.Vector3(nf.x * this.s * cosT, this.s * sinT, nf.z * this.s * cosT);
      const vn = v.x * q.n.x + v.z * q.n.z;
      v.x -= q.n.x * vn; v.z -= q.n.z * vn;
      v.y = Math.sqrt(v.y * v.y + vn * vn);
      // léger retour vers la rampe pour retomber dedans
      v.x -= q.n.x * 0.35; v.z -= q.n.z * 0.35;
      this.v.copy(v);
      this.p.set(nx, nh, nz);
      this.enterAir();
      this.vertQuarter = q;
      return;
    }

    // le sol se dérobe plus vite que la gravité : décollage (kicker, bord de box...)
    const vy = (nh - this.p.y) / dt;
    if (this.groundTime > 0.05 && this.vyPrev - vy > 0.6 && vy < this.vyPrev - G * dt * 1.5) {
      this.v.set(nf.x * this.s * cosT, this.vyPrev, nf.z * this.s * cosT);
      this.p.x = nx; this.p.z = nz;
      this.enterAir();
      return;
    }

    this.vyPrev = vy;
    this.p.set(nx, nh, nz);
    this.groundTime += dt;

    // orientation visuelle selon la normale
    this.targetUp = new THREE.Vector3(-g.x, 1, -g.z).normalize();
  }

  // ------------------------------------------------------------------ air
  stepAir(dt, input) {
    const w = this.world;
    const prev = this.p.clone();
    this.v.y -= G * dt;
    this.p.addScaledVector(this.v, dt);
    this.airTime += dt;

    // rotation en l'air (180, 360...) avec l'inclinaison des doigts
    const spin = -input.steer * SPIN_RATE * dt;
    this.yaw += spin;
    this.airSpin += spin;

    const lim = PARK_HALF - 0.5;
    if (Math.abs(this.p.x) > lim) { this.p.x = Math.sign(this.p.x) * lim; this.v.x *= -0.3; }
    if (Math.abs(this.p.z) > lim) { this.p.z = Math.sign(this.p.z) * lim; this.v.z *= -0.3; }

    // accroche d'un rail / ledge / coping
    if (this.v.y < 0.5 && input.feetCount >= 1 && this.airTime > 0.08) {
      if (this.tryGrind(prev)) return;
    }

    const h = w.height(this.p.x, this.p.z);
    if (this.p.y <= h) {
      if (h - prev.y > 0.3) {
        // on a heurté un côté : on glisse le long
        this.p.x = prev.x; this.p.z = prev.z;
        this.v.x *= -0.2; this.v.z *= -0.2;
        if (this.p.y < w.height(this.p.x, this.p.z)) this.p.y = w.height(this.p.x, this.p.z);
        return;
      }
      this.p.y = h;
      this.land(input);
    }
    this.targetUp = UP;
  }

  land(input) {
    const g = this.world.gradient(this.p.x, this.p.z);
    const n = new THREE.Vector3(-g.x, 1, -g.z).normalize();
    const f = this.fwd();
    const f3 = new THREE.Vector3(f.x, g.x * f.x + g.z * f.z, f.z).normalize();
    const vn = this.v.dot(n);
    const vt = this.v.clone().addScaledVector(n, -vn);
    const spd = vt.length();
    const along = vt.dot(f3);

    const trickDone = !this.trick || this.trick.t >= this.trick.dur * 0.85;
    if (!trickDone) return this.bail('Trick pas fini');
    if (input.feetCount === 0) return this.bail('Pieds hors planche');
    if (spd > 1.8 && Math.abs(along) / spd < 0.72) return this.bail('Réception de travers');
    if (vn < -12.5) return this.bail('Trop haut !');

    // rotation en l'air
    const deg = Math.abs(this.airSpin) * 180 / Math.PI;
    const sp = spinName(deg, Math.sign(this.airSpin));
    if (sp) this.score.addTrick(sp.name, sp.points);
    // air en rampe
    if (this.vertQuarter && this.airTime > 0.5) {
      this.score.addTrick('Air', Math.round(this.airTime * 200));
    }
    this.vertQuarter = null;

    this.state = 'ground';
    this.s = along;
    this.vyPrev = along * f3.y;
    this.groundTime = 0;
    this.crouch = Math.min(1, 0.4 + this.airTime);
    // remise à plat de la planche après le trick
    this.trick = null;
    this.flipAngle = 0;
    this.shoveAngle = this.shoveAngle % (Math.PI * 2);
    this.score.land(input.feetCount >= 2);
  }

  // ------------------------------------------------------------------ grind
  tryGrind(prev) {
    for (const r of this.world.rails) {
      const ax = r.a.x, az = r.a.z;
      const dx = r.b.x - ax, dz = r.b.z - az;
      const L2 = dx * dx + dz * dz;
      let t = ((this.p.x - ax) * dx + (this.p.z - az) * dz) / L2;
      if (t < 0 || t > 1) continue;
      const qx = ax + dx * t, qz = az + dz * t;
      const qy = r.a.y + (r.b.y - r.a.y) * t;
      const dist = Math.hypot(this.p.x - qx, this.p.z - qz);
      if (dist > 0.38) continue;
      const dy = this.p.y - qy;
      if (dy < -0.28 || dy > 0.2 || prev.y < qy - 0.3) continue;

      const dir = new THREE.Vector3().subVectors(r.b, r.a).normalize();
      const sr = this.v.dot(dir);
      const minSpeed = r.kind === 'coping' ? 2.2 : 1.0;
      if (Math.abs(sr) < minSpeed) continue;

      // type de grind selon l'angle de la planche
      const hx = dx / Math.sqrt(L2), hz = dz / Math.sqrt(L2);
      const f = this.fwd();
      const c = f.x * hx + f.z * hz;
      let name;
      if (Math.abs(c) > 0.6) {
        this.yaw = Math.atan2(hx * Math.sign(c), hz * Math.sign(c));
        name = r.kind === 'ledge' ? '5-0 Grind' : '50-50';
      } else {
        const side = (f.x * hz - f.z * hx) >= 0 ? 1 : -1;
        this.yaw = Math.atan2(hz * side, -hx * side);
        name = r.kind === 'ledge' ? 'Noseslide' : 'Boardslide';
      }
      if (r.kind === 'coping') name = name === '50-50' ? 'Coping 50-50' : "Rock'n'Roll";

      this.state = 'grind';
      this.grindRail = r;
      this.grindDir = dir;
      this.grindT = t;
      this.grindLen = r.a.distanceTo(r.b);
      this.gs = sr;
      this.balance = 0;
      this.balDrift = (Math.random() - 0.5) * 1.2;
      this.grindQuarter = r.kind === 'coping' ? this.world.quarterNearCoping(qx, qz) : null;
      // le trick en cours doit être fini
      if (this.trick && this.trick.t < this.trick.dur * 0.85) {
        this.bail('Trick pas fini');
        return true;
      }
      this.trick = null;
      this.flipAngle = 0;
      const deg = Math.abs(this.airSpin) * 180 / Math.PI;
      const sp = spinName(deg, Math.sign(this.airSpin));
      if (sp) this.score.addTrick(sp.name, sp.points);
      this.score.startGrind(name);
      this.p.set(qx, qy, qz);
      this.targetUp = UP;
      return true;
    }
    return false;
  }

  stepGrind(dt, input) {
    const r = this.grindRail;
    const d = this.grindDir;
    // gravité le long du rail et frottement du métal
    this.gs += -G * d.y * dt;
    const fr = 1.3 * dt;
    this.gs = Math.abs(this.gs) <= fr ? 0 : this.gs - Math.sign(this.gs) * fr;
    this.grindT += (this.gs * dt) / this.grindLen;

    // équilibre : dérive aléatoire, corrigée par l'inclinaison des doigts
    if (Math.random() < dt * 1.5) this.balDrift = (Math.random() - 0.5) * 1.6;
    this.balance += (this.balance * 1.4 + this.balDrift) * dt;
    this.balance += input.steer * 2.6 * dt;
    if (Math.abs(this.balance) > 1) return this.bail('Déséquilibre');
    if (input.feetCount === 0) return this.bail('Pieds hors planche');

    this.score.grindTick(dt);
    this.emitSpark();

    if (this.grindT < 0 || this.grindT > 1 || Math.abs(this.gs) < 0.4) {
      // sortie du rail
      this.score.endGrind();
      this.v.set(d.x * this.gs, d.y * this.gs + 0.4, d.z * this.gs);
      if (r.kind === 'coping' && this.grindQuarter) {
        const q = this.grindQuarter;
        this.v.x -= q.n.x * 1.5; this.v.z -= q.n.z * 1.5;
      } else if (Math.abs(this.gs) < 0.4) {
        // on tombe à côté
        const f = this.fwd();
        this.v.x += f.x * 0.8; this.v.z += f.z * 0.8;
      }
      this.grindT = Math.max(0, Math.min(1, this.grindT));
      this.enterAir();
      this.airTime = 0.1;
      return;
    }
    this.p.lerpVectors(r.a, r.b, this.grindT);
    this.p.y += 0.02;
  }

  // ------------------------------------------------------------------ chute
  bail(reason) {
    this.state = 'bail';
    this.bailTimer = 1.6;
    this.trick = null;
    this.score.endGrind();
    this.score.bail(reason);
    if (navigator.vibrate) navigator.vibrate(120);
  }

  stepBail(dt) {
    this.bailTimer -= dt;
    // le corps glisse un peu au sol
    const h = this.world.height(this.p.x, this.p.z);
    if (this.p.y > h) this.p.y = Math.max(h, this.p.y - 6 * dt);
    if (this.bailTimer <= 0) this.respawn();
  }

  respawn() {
    // redescendre jusqu'à un endroit plat
    let x = this.p.x, z = this.p.z;
    for (let i = 0; i < 80; i++) {
      const g = this.world.gradient(x, z);
      const m = Math.hypot(g.x, g.z);
      const h = this.world.height(x, z);
      if (m < 0.05 && this.world.height(x + 0.6, z) === h && this.world.height(x - 0.6, z) === h &&
          this.world.height(x, z + 0.6) === h && this.world.height(x, z - 0.6) === h) break;
      if (m > 0.01) { x -= (g.x / m) * 0.3; z -= (g.z / m) * 0.3; } else { x += 0.3; }
    }
    const yaw = this.yaw;
    this.reset(x, z, yaw);
    this.rider.rotation.set(0, 0, 0);
  }

  // ------------------------------------------------------------------ étincelles
  emitSpark() {
    if (Math.random() > 0.5) return;
    const i = this.sparkIdx = (this.sparkIdx + 1) % 60;
    this.sparkPos[i * 3] = this.p.x;
    this.sparkPos[i * 3 + 1] = this.p.y + 0.02;
    this.sparkPos[i * 3 + 2] = this.p.z;
    this.sparkVel[i * 3] = (Math.random() - 0.5) * 3 - this.grindDir.x * this.gs * 0.3;
    this.sparkVel[i * 3 + 1] = Math.random() * 2.5;
    this.sparkVel[i * 3 + 2] = (Math.random() - 0.5) * 3 - this.grindDir.z * this.gs * 0.3;
    this.sparkLife[i] = 0.4;
  }

  updateSparks(dt) {
    for (let i = 0; i < 60; i++) {
      if (this.sparkLife[i] <= 0) { this.sparkPos[i * 3 + 1] = -100; continue; }
      this.sparkLife[i] -= dt;
      this.sparkVel[i * 3 + 1] -= G * dt;
      this.sparkPos[i * 3] += this.sparkVel[i * 3] * dt;
      this.sparkPos[i * 3 + 1] += this.sparkVel[i * 3 + 1] * dt;
      this.sparkPos[i * 3 + 2] += this.sparkVel[i * 3 + 2] * dt;
    }
    this.sparks.geometry.attributes.position.needsUpdate = true;
  }

  // ------------------------------------------------------------------ rendu
  updateModel(dt) {
    // orientation : "up" lissé vers la normale du sol
    const target = this.targetUp || UP;
    const k = this.state === 'air' ? 3 : 14;
    this.up.lerp(target, Math.min(1, k * dt)).normalize();
    const f = this.fwd();
    const fw = new THREE.Vector3(f.x, 0, f.z);
    fw.addScaledVector(this.up, -fw.dot(this.up)).normalize();
    const right = new THREE.Vector3().crossVectors(this.up, fw).normalize();
    const mtx = new THREE.Matrix4().makeBasis(right, this.up, fw);
    this.root.quaternion.setFromRotationMatrix(mtx);
    this.root.position.copy(this.p);

    // flips / shove-its
    if (this.trick) {
      const tr = this.trick;
      const k2 = Math.min(1, tr.t / tr.dur);
      const e = 1 - Math.pow(1 - k2, 2);
      this.flipAngle = (this.flipBase || 0) + tr.flips * Math.PI * 2 * e;
      this.shoveAngle = (this.shoveBase || 0) + tr.shove * Math.PI * e;
    }
    this.board.rotation.set(0, this.shoveAngle, 0);
    this.board.rotateZ(this.flipAngle);

    // en l'air, la planche monte vers les pieds
    const inAir = this.state === 'air';
    const lift = inAir ? Math.min(0.25, this.airTime * 1.5) * (this.trick ? 1 : 0.6) : 0;
    this.board.position.y = BOARD_Y + lift;

    // posture
    const c = this.crouch * 0.25 + (inAir ? 0.15 : 0) + (this.state === 'grind' ? 0.12 : 0);
    this.rider.position.y = lift * 0.8 - c * 0.5;
    this.legs.forEach((l) => { l.scale.y = 1 - c; l.position.y = 0.5 - c * 0.15 + 0.1; });
    // jambe de poussée
    const back = this.legs[0];
    back.position.x = Math.sin(this.pushAnim * Math.PI) * 0.35;
    // bras pour l'équilibre
    const b = this.state === 'grind' ? this.balance : 0;
    this.arms[0].rotation.z = b * 0.8;
    this.arms[1].rotation.z = -b * 0.8;

    if (this.state === 'bail') {
      this.rider.rotation.z = Math.min(Math.PI / 2, this.rider.rotation.z + dt * 6);
      this.rider.position.y = -0.3;
    } else {
      this.rider.rotation.z = (this.state === 'grind' ? this.balance * 0.3 : 0);
    }

    // ombre
    const gh = this.world.height(this.p.x, this.p.z);
    this.blob.position.set(this.p.x, gh + 0.03, this.p.z);
    const hgt = this.p.y - gh;
    this.blob.scale.setScalar(1 + hgt * 0.15);
    this.blob.material.opacity = Math.max(0.1, 0.35 - hgt * 0.05);
  }
}

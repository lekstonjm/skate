// La planche : la caméra la suit, le sol et les modules défilent dessous.
// Physique : avancée + petits virages, pentes des modules, sauts, tricks.
import * as THREE from 'three';
import { resolveTrick, spinName } from './tricks.js';

const G = 9.8;
const POP = 4.6;          // impulsion verticale d'un ollie (m/s)
const G_AIR = 13;         // gravité en l'air un peu forte : sauts plus vifs, même hauteur
const BUFFER = 0.4;       // s pendant lesquelles un ollie fait juste avant la réception est gardé
const CRUISE = 3.5;       // vitesse de croisière (m/s)
const PUSH = 2.2;
const MAX_SPEED = 10;
const SPIN_RATE = 4.5;    // rad/s en l'air
const MAX_TURN = 0.6;     // angle de virage max (rad)
const LAND_GRACE = 0.35;  // s pour reposer les doigts après la réception
const STEP = 1 / 240;

export const BOARD_LENGTH = 0.98; // longueur totale nose -> tail (m)

export class Board {
  constructor(scene, score, course) {
    this.score = score;
    this.course = course;
    this.build(scene);
    this.reset();
  }

  build(scene) {
    this.root = new THREE.Group();
    scene.add(this.root);
    this.board = new THREE.Group();
    this.root.add(this.board);

    const deckMat = new THREE.MeshStandardMaterial({ color: 0xf2a33a, roughness: 0.6 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 1 });
    const noseMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });

    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.66), deckMat);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.005, 0.64), gripMat);
    grip.position.y = 0.018;
    this.board.add(deck, grip);
    // nose (blanc) et tail, arrondis
    for (const s of [-1, 1]) {
      const end = new THREE.Mesh(
        new THREE.CylinderGeometry(0.13, 0.13, 0.03, 24, 1, false, s > 0 ? -Math.PI / 2 : Math.PI / 2, Math.PI),
        s > 0 ? noseMat : deckMat
      );
      end.position.set(0, 0, s * 0.33);
      this.board.add(end);
    }
    // vis des trucks (repères pour les doigts)
    const boltMat = new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.7, roughness: 0.3 });
    for (const z of [-0.22, 0.22]) {
      for (const x of [-0.04, 0.04]) for (const dz of [-0.03, 0.03]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.01, 8), boltMat);
        bolt.position.set(x, 0.023, z + dz);
        this.board.add(bolt);
      }
    }
    // dessous : graphique bleu (visible pendant les flips), trucks, roues
    const graphic = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.005, 0.6),
      new THREE.MeshStandardMaterial({ color: 0x2a7bd4 })
    );
    graphic.position.y = -0.018;
    this.board.add(graphic);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0xf5f0e6, roughness: 0.5 });
    const truckMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.8, roughness: 0.3 });
    for (const z of [-0.22, 0.22]) {
      const truck = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.05), truckMat);
      truck.position.set(0, -0.04, z);
      this.board.add(truck);
      for (const x of [-0.11, 0.11]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.04, 12), wheelMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(x, -0.065, z);
        this.board.add(w);
      }
    }

    // ombre portée, décalée selon la hauteur
    const sh = new THREE.Shape();
    const hw = 0.13, hl = BOARD_LENGTH / 2 - 0.13;
    sh.moveTo(-hw, -hl);
    sh.lineTo(-hw, hl);
    sh.absarc(0, hl, hw, Math.PI, 0, true);
    sh.lineTo(hw, -hl);
    sh.absarc(0, -hl, hw, 0, Math.PI, true);
    this.shadow = new THREE.Mesh(
      new THREE.ShapeGeometry(sh, 16),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false })
    );
    this.shadow.rotation.x = -Math.PI / 2;
    scene.add(this.shadow);
  }

  reset() {
    this.x = 0;
    this.d = 0;
    this.s = CRUISE;
    this.landGrace = 0;
    this.popBuffer = null;
    this.y = 0;
    this.vy = 0;
    this.vyPrev = 0;
    this.vx = 0;
    this.yawBase = 0;      // 0 = nose vers l'avant, PI = fakie
    this.turn = 0;         // petit angle de virage
    this.yaw = 0;
    this.state = 'ground';
    this.trick = null;
    this.flipAngle = 0;
    this.shoveAngle = 0;
    this.airSpin = 0;
    this.airTime = 0;
    this.bailTimer = 0;
    this.tumble = 0;
  }

  get groundY() { return this.course.height(this.x, this.d); }

  update(dt, input, events) {
    for (const e of events) this.handleEvent(e, input);
    let t = dt;
    while (t > 1e-6) {
      const h = Math.min(STEP, t);
      t -= h;
      if (this.state === 'ground') this.stepGround(h, input);
      else if (this.state === 'air') this.stepAir(h, input);
      else this.stepBail(h);
    }
    if (this.trick) this.trick.t += dt;
    if (this.popBuffer && (this.popBuffer.t -= dt) <= 0) this.popBuffer = null;
    this.score.setSpeed(this.s);
    this.score.tick(dt, this.state === 'ground');
    this.updateModel();
  }

  stepGround(dt, input) {
    const c = this.course;
    if (this.landGrace > 0) {
      if (input.feetCount >= 2) this.finishLanding(input);
      else {
        this.landGrace -= dt;
        if (this.landGrace <= 0) {
          if (input.feetCount === 0) return this.bail('Pieds hors planche');
          this.finishLanding(input); // un seul pied : réception "sketchy"
        }
      }
    }
    // pente le long de l'avancée
    const slope = (c.height(this.x, this.d + 0.02) - c.height(this.x, this.d - 0.02)) / 0.04;
    this.s -= (G * slope / Math.sqrt(1 + slope * slope)) * dt;
    // retour vers la vitesse de croisière ; sans pied, on ralentit
    const target = input.feetCount === 0 && !(this.landGrace > 0) ? 0 : CRUISE;
    this.s += (target - this.s) * Math.min(1, (this.s > target ? 0.25 : 0.8) * dt);
    this.s = Math.max(0, Math.min(MAX_SPEED, this.s));

    // petits virages : l'inclinaison des doigts donne directement l'angle
    const want = -input.steer * MAX_TURN;
    this.turn += (want - this.turn) * Math.min(1, 12 * dt);
    this.yaw = this.yawBase + this.turn;
    // un peu plus de déplacement latéral que la géométrie pure : virages plus nerveux
    this.vx = -Math.max(this.s, 1.5) * Math.sin(this.turn) * 1.3;
    const vd = this.s * Math.cos(this.turn) / Math.sqrt(1 + slope * slope);

    let nx = this.x + this.vx * dt;
    const nd = this.d + vd * dt;
    let nh = c.height(nx, nd);
    if (nh - this.y > 0.12) {
      // choc contre le flanc d'un module : on glisse le long au lieu de tomber
      if (c.height(this.x, nd) - this.y <= 0.12) { nx = this.x; nh = c.height(nx, nd); this.turn *= 0.5; }
      else return this.bail('Collision');
    }
    const vy = (nh - this.y) / dt;
    this.x = nx; this.d = nd;
    if (this.vyPrev - vy > 0.5) {
      // le sol se dérobe (fin de kicker, bord de box) : on décolle
      this.vy = this.vyPrev;
      this.enterAir(this.vy > 0.5);
      return;
    }
    this.vyPrev = vy;
    this.y = nh;
    this.checkSolids();
  }

  stepAir(dt, input) {
    const prevY = this.y;
    this.airTime += dt;
    this.vy -= G_AIR * dt;
    this.y += this.vy * dt;
    this.x += this.vx * dt;
    this.d += this.s * Math.cos(this.turn) * dt;
    // rotation volontaire seulement si on tourne franchement les doigts
    const st = Math.abs(input.steer) > 0.3 ? input.steer : 0;
    const spin = -st * SPIN_RATE * dt;
    this.yaw += spin;
    this.airSpin += spin;
    // aide : près du sol, la planche se remet dans l'axe toute seule
    if (!st && this.vy < 0 && this.y - this.groundY < 0.4) {
      const a = this.yaw + this.shoveAngle;
      const base = Math.round(a / Math.PI) * Math.PI;
      const err = a - base;
      if (Math.abs(err) < 1.2) this.yaw -= err * Math.min(1, 8 * dt);
    }
    this.checkSolids();
    if (this.state !== 'air') return;
    const h = this.groundY;
    if (this.y <= h) {
      // on retombe sur le bord d'un module un peu plus haut : on monte dessus
      if (h - prevY > 0.45) return this.bail('Collision');
      this.y = h;
      this.land(input);
    }
  }

  stepBail(dt) {
    this.bailTimer -= dt;
    this.s *= Math.exp(-2.5 * dt);
    this.d += this.s * dt;
    this.tumble += dt * 8;
    this.vy -= G * dt;
    this.y = Math.max(this.groundY, this.y + this.vy * dt);
    if (this.bailTimer <= 0) {
      // on repart au même endroit, en dégageant ce qui gêne
      this.course.clearNear(this.d, 3);
      const { x, d } = this;
      this.reset();
      this.x = x; this.d = d; this.s = 0;
    }
  }

  // cônes, barres : il faut passer au-dessus
  checkSolids() {
    for (const it of this.course.items) {
      const so = it.solid;
      if (!so || it.done) continue;
      const dx = this.x - it.x, dd = this.d - it.d;
      if (Math.abs(dx) < so.hw + 0.04 && Math.abs(dd) < so.hd + 0.22) {
        if (this.y < so.H) { it.done = true; return this.bail('Obstacle !'); }
        it.over = true;
      } else if (dd > so.hd + 0.22) {
        it.done = true;
        if (it.over) this.score.addTrick(`Saut ${it.name}`, it.bonus);
      }
    }
  }

  enterAir(fromRamp = false) {
    this.fromRamp = fromRamp;
    this.state = 'air';
    this.airTime = 0;
    this.airSpin = 0;
  }

  handleEvent(e, input) {
    if (this.state === 'bail') return;
    if (e.type === 'push') {
      if (this.state === 'ground' && (input.feetCount <= 1 || input.keyboardMode)) {
        this.s = Math.min(MAX_SPEED, Math.max(this.s, 1) + PUSH * e.strength);
      }
    } else if (e.type === 'pop') {
      if (this.state === 'ground') {
        this.landGrace = 0;
        const tr = resolveTrick(e.first, e.flicks, false);
        this.vy = POP + Math.max(0, this.vyPrev);
        this.y += 0.01;
        this.enterAir(this.vyPrev > 0.5);
        this.trick = null;
        if (tr.name === 'Ollie' || tr.name === 'Nollie') this.score.addTrick(tr.name, tr.points);
        else this.startTrick(tr);
      } else if (this.state === 'air') {
        // temps restant avant de toucher le sol
        const h = this.y - this.groundY;
        const ttg = (this.vy + Math.sqrt(Math.max(0, this.vy * this.vy + 2 * G_AIR * h))) / G_AIR;
        const busy = this.trick && this.trick.t < this.trick.dur;
        const tr = busy ? null : resolveTrick(e.first, e.flicks, true);
        if (tr && ttg > 0.35) this.startTrick(tr);
        // trop près du sol (ou simple ollie) : on garde le geste pour sauter dès la réception
        else this.popBuffer = { e, t: BUFFER };
      }
    }
  }

  startTrick(tr) {
    this.flipBase = this.flipAngle;
    this.shoveBase = this.shoveAngle;
    this.trick = tr;
    this.score.addTrick(tr.name, tr.points);
  }

  land(input) {
    if (this.trick && this.trick.t < this.trick.dur * 0.55) return this.bail('Trick pas fini');
    // trick presque fini : on le termine à la réception
    if (this.trick) this.shoveAngle = (this.shoveBase || 0) + this.trick.shove * Math.PI;
    // la planche doit être dans l'axe (avant ou fakie), à un petit virage près
    const a = this.yaw + this.shoveAngle;
    const base = Math.round(a / Math.PI) * Math.PI;
    if (Math.abs(a - base) > 0.95) return this.bail('Réception de travers');

    const deg = Math.abs(this.airSpin) * 180 / Math.PI;
    const sp = spinName(deg, Math.sign(this.airSpin));
    if (sp) this.score.addTrick(sp.name, sp.points);
    if (this.fromRamp && this.airTime > 0.25) this.score.addTrick('Air', Math.round(this.airTime * 250));

    this.yawBase = base;
    this.turn = Math.max(-MAX_TURN, Math.min(MAX_TURN, a - base));
    this.yaw = a;
    this.shoveAngle = 0;
    this.flipAngle = 0;
    this.trick = null;
    this.state = 'ground';
    this.vyPrev = 0;
    // les doigts peuvent être reposés juste après la réception
    this.landGrace = LAND_GRACE;
    this.landFeet = input.feetCount;
    if (this.popBuffer) {
      // ollie demandé juste avant la réception : on enchaîne aussitôt
      const e = this.popBuffer.e;
      this.popBuffer = null;
      this.handleEvent(e, input);
      return;
    }
    if (input.feetCount >= 2 || input.keyboardMode) this.finishLanding(input);
  }

  finishLanding(input) {
    this.landGrace = 0;
    this.score.land(input.feetCount >= 2 || input.keyboardMode);
  }

  bail(reason) {
    this.state = 'bail';
    this.bailTimer = 1.3;
    this.vy = 2;
    this.trick = null;
    this.score.bail(reason);
    if (navigator.vibrate) navigator.vibrate(120);
  }

  updateModel() {
    if (this.trick) {
      const tr = this.trick;
      const k = Math.min(1, tr.t / tr.dur);
      const e = 1 - Math.pow(1 - k, 2);
      this.flipAngle = (this.flipBase || 0) + tr.flips * Math.PI * 2 * e;
      this.shoveAngle = (this.shoveBase || 0) + tr.shove * Math.PI * e;
    }
    // inclinaison sur les pentes des modules
    let pitch = 0;
    if (this.state === 'ground') {
      const c = this.course;
      pitch = Math.atan((c.height(this.x, this.d + 0.3) - c.height(this.x, this.d - 0.3)) / 0.6);
    }
    this.root.rotation.set(0, 0, 0);
    this.root.rotateX(pitch);
    this.root.rotateY(Math.PI + this.yaw);
    this.board.rotation.set(0, this.shoveAngle, 0);
    this.board.rotateZ(this.flipAngle);
    if (this.state === 'bail') this.board.rotateX(this.tumble);
    this.root.position.set(this.x, 0.1 + this.y, -this.d);

    const gy = this.groundY;
    const hgt = this.y - gy;
    this.shadow.position.set(this.x + hgt * 0.35, gy + 0.012, -this.d + hgt * 0.25);
    this.shadow.rotation.z = this.yaw + this.shoveAngle;
    const sw = Math.abs(Math.cos(this.flipAngle));
    this.shadow.scale.set(Math.max(0.15, sw), 1, 1);
    this.shadow.material.opacity = Math.max(0.12, 0.38 - hgt * 0.18);
  }
}

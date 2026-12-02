// La planche : fixe au centre de l'écran, le sol défile dessous.
// Physique réduite à l'essentiel : vitesse d'avancée, hauteur, tricks.
import * as THREE from 'three';
import { resolveTrick, spinName } from './tricks.js';

const G = 9.8;
const POP = 4.2;          // impulsion verticale d'un ollie (m/s)
const CRUISE = 3.5;       // vitesse de croisière (m/s)
const PUSH = 2.2;
const MAX_SPEED = 10;
const SPIN_RATE = 4.5;    // rad/s en l'air

export const BOARD_LENGTH = 0.98; // longueur totale nose -> tail (m)

export class Board {
  constructor(scene, score) {
    this.score = score;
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
    this.dist = 0;
    this.s = CRUISE;
    this.y = 0;
    this.vy = 0;
    this.yaw = 0;          // orientation de la planche (0 = nose vers le haut de l'écran)
    this.state = 'ground';
    this.trick = null;
    this.flipAngle = 0;
    this.shoveAngle = 0;
    this.airSpin = 0;
    this.airTime = 0;
    this.bailTimer = 0;
    this.tumble = 0;
  }

  update(dt, input, events) {
    for (const e of events) this.handleEvent(e, input);

    if (this.state === 'ground') {
      // retour progressif vers la vitesse de croisière ; sans pied, on ralentit
      const target = input.feetCount === 0 ? 0 : CRUISE;
      this.s += (target - this.s) * Math.min(1, (this.s > target ? 0.25 : 0.8) * dt);
    } else if (this.state === 'air') {
      this.airTime += dt;
      this.vy -= G * dt;
      this.y += this.vy * dt;
      const spin = -input.steer * SPIN_RATE * dt;
      this.yaw += spin;
      this.airSpin += spin;
      if (this.y <= 0) { this.y = 0; this.land(input); }
    } else if (this.state === 'bail') {
      this.bailTimer -= dt;
      this.s *= Math.exp(-2 * dt);
      this.tumble += dt * 8;
      this.y = Math.max(0, this.y + this.vy * dt);
      this.vy -= G * dt;
      if (this.bailTimer <= 0) { this.reset(); this.s = 0; }
    }
    this.dist += this.s * dt;
    if (this.trick) this.trick.t += dt;

    this.score.setSpeed(this.s);
    this.score.tick(dt, this.state === 'ground');
    this.updateModel();
  }

  handleEvent(e, input) {
    if (this.state === 'bail') return;
    if (e.type === 'push') {
      if (this.state === 'ground' && (input.feetCount <= 1 || input.keyboardMode)) {
        this.s = Math.min(MAX_SPEED, Math.max(this.s, 1) + PUSH * e.strength);
      }
    } else if (e.type === 'pop') {
      if (this.state === 'ground') {
        const tr = resolveTrick(e.first, e.flicks, false);
        this.state = 'air';
        this.vy = POP;
        this.airTime = 0;
        this.airSpin = 0;
        this.trick = null;
        if (tr.name === 'Ollie' || tr.name === 'Nollie') this.score.addTrick(tr.name, tr.points);
        else this.startTrick(tr);
      } else if (this.state === 'air' && (!this.trick || this.trick.t >= this.trick.dur)) {
        const tr = resolveTrick(e.first, e.flicks, true);
        if (tr) this.startTrick(tr);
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
    if (this.trick && this.trick.t < this.trick.dur * 0.85) return this.bail('Trick pas fini');
    if (input.feetCount === 0) return this.bail('Pieds hors planche');
    // la planche doit être dans l'axe (avant ou fakie)
    const a = this.yaw + this.shoveAngle;
    const off = Math.abs(Math.atan2(Math.sin(a * 2), Math.cos(a * 2))) / 2; // écart à 0 ou 180°
    if (off > 0.6) return this.bail('Réception de travers');

    const deg = Math.abs(this.airSpin) * 180 / Math.PI;
    const sp = spinName(deg, Math.sign(this.airSpin));
    if (sp) this.score.addTrick(sp.name, sp.points);

    // on remet la planche exactement dans l'axe
    this.yaw = Math.round(a / Math.PI) * Math.PI;
    this.shoveAngle = 0;
    this.flipAngle = 0;
    this.trick = null;
    this.state = 'ground';
    this.score.land(input.feetCount >= 2);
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
    // vue de dessus : l'avant de la planche vers le haut de l'écran (-z)
    this.root.rotation.set(0, Math.PI + this.yaw, 0);
    this.board.rotation.set(0, this.shoveAngle, 0);
    this.board.rotateZ(this.flipAngle);
    if (this.state === 'bail') this.board.rotateX(this.tumble);
    // la planche grossit quand elle monte (caméra orthographique)
    this.root.position.set(0, 0.1 + this.y, 0);
    this.root.scale.setScalar(1 + this.y * 0.4);

    this.shadow.position.set(this.y * 0.35, 0.01, this.y * 0.25);
    this.shadow.rotation.z = -(this.yaw + this.shoveAngle);
    const sw = Math.abs(Math.cos(this.flipAngle));
    this.shadow.scale.set(Math.max(0.15, sw), 1, 1);
    this.shadow.material.opacity = Math.max(0.12, 0.38 - this.y * 0.18);
  }
}

// Entrées tactiles : deux doigts = deux pieds sur la planche (zone #pad),
// un doigt hors de la planche qui glisse vers le bas = pousser / pomper.
// Clavier en secours pour tester sur ordinateur.

const POP_WINDOW = 800;     // ms max entre le lever du 1er et du 2e pied pour un ollie
const FLICK_MIN = 330;      // px/s pour qu'un mouvement de doigt compte comme "flick"
const PUSH_DIST = 30;       // px vers le bas pour une poussée

export class Input {
  constructor(padEl) {
    this.pad = padEl;
    this.feet = { front: null, back: null }; // { id, x, y, hist: [{x,y,t}] }
    this.others = new Map();                   // doigts hors planche
    this.pendingLift = null;
    this.events = [];
    this.steer = 0;
    this.keys = new Set();
    this.keyboardMode = false;
    this.markers = {
      front: padEl.querySelector('.foot.front'),
      back: padEl.querySelector('.foot.back'),
    };

    const opts = { passive: false };
    window.addEventListener('touchstart', (e) => this.onStart(e), opts);
    window.addEventListener('touchmove', (e) => this.onMove(e), opts);
    window.addEventListener('touchend', (e) => this.onEnd(e), opts);
    window.addEventListener('touchcancel', (e) => this.onEnd(e), opts);
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
  }

  get feetCount() {
    if (this.keyboardMode) return 2;
    return (this.feet.front ? 1 : 0) + (this.feet.back ? 1 : 0);
  }
  footOn(which) {
    return this.keyboardMode || !!this.feet[which];
  }

  padRect() { return this.pad.getBoundingClientRect(); }

  onStart(e) {
    if (e.target.closest && e.target.closest('.ui-btn, .overlay')) return;
    e.preventDefault();
    this.keyboardMode = false;
    const r = this.padRect();
    const now = performance.now();
    for (const t of e.changedTouches) {
      const inPad = t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom;
      if (inPad) {
        let slot = t.clientY < r.top + r.height / 2 ? 'front' : 'back';
        if (this.feet[slot]) slot = slot === 'front' ? 'back' : 'front';
        if (this.feet[slot]) continue;
        this.feet[slot] = { id: t.identifier, x: t.clientX, y: t.clientY, hist: [{ x: t.clientX, y: t.clientY, t: now }] };
        if (this.feet.front && this.feet.back) this.pendingLift = null;
        this.events.push({ type: 'footDown', foot: slot });
      } else {
        this.others.set(t.identifier, { sx: t.clientX, sy: t.clientY, st: now, x: t.clientX, y: t.clientY });
      }
    }
    this.updateMarkers();
  }

  findFoot(id) {
    if (this.feet.front && this.feet.front.id === id) return 'front';
    if (this.feet.back && this.feet.back.id === id) return 'back';
    return null;
  }

  onMove(e) {
    e.preventDefault();
    const now = performance.now();
    for (const t of e.changedTouches) {
      const slot = this.findFoot(t.identifier);
      if (slot) {
        const f = this.feet[slot];
        f.x = t.clientX; f.y = t.clientY;
        f.hist.push({ x: f.x, y: f.y, t: now });
        while (f.hist.length > 8 || (f.hist.length > 2 && now - f.hist[0].t > 120)) f.hist.shift();
        continue;
      }
      const o = this.others.get(t.identifier);
      if (o) {
        o.x = t.clientX; o.y = t.clientY;
        const dy = o.y - o.sy;
        if (dy > PUSH_DIST && now - o.st < 600) {
          this.events.push({ type: 'push', strength: Math.min(1.5, dy / PUSH_DIST / 1.5 + 0.5) });
          o.sx = o.x; o.sy = o.y; o.st = now;
        } else if (now - o.st > 600 || dy < -10) {
          o.sx = o.x; o.sy = o.y; o.st = now;
        }
      }
    }
    this.updateMarkers();
  }

  flickOf(f, now) {
    const h = f.hist;
    let i = 0;
    while (i < h.length - 1 && now - h[i].t > 120) i++;
    const a = h[i];
    const dt = Math.max(16, now - a.t) / 1000;
    const vx = (f.x - a.x) / dt, vy = (f.y - a.y) / dt;
    return { x: Math.abs(vx) > FLICK_MIN ? vx : 0, y: Math.abs(vy) > FLICK_MIN ? vy : 0 };
  }

  onEnd(e) {
    const now = performance.now();
    for (const t of e.changedTouches) {
      const slot = this.findFoot(t.identifier);
      if (slot) {
        const f = this.feet[slot];
        const flick = this.flickOf(f, now);
        this.feet[slot] = null;
        const other = slot === 'front' ? 'back' : 'front';
        if (this.feet[other]) {
          // premier pied levé : on attend le second
          this.pendingLift = { foot: slot, time: now, flick };
          this.events.push({ type: 'footUp', foot: slot });
        } else if (this.pendingLift && this.pendingLift.foot === other && now - this.pendingLift.time < POP_WINDOW) {
          const flicks = { [other]: this.pendingLift.flick, [slot]: flick };
          this.events.push({ type: 'pop', first: other, flicks });
          this.pendingLift = null;
        } else {
          this.pendingLift = null;
          this.events.push({ type: 'allOff' });
        }
      } else {
        this.others.delete(t.identifier);
      }
    }
    this.updateMarkers();
  }

  onKey(e, down) {
    const k = e.code;
    if (down) {
      if (this.keys.has(k)) return;
      this.keys.add(k);
      this.keyboardMode = true;
      const none = { x: 0, y: 0 };
      const pop = (front, back) => this.events.push({ type: 'pop', first: 'back', flicks: { front, back } });
      if (k === 'Space') pop(none, none);
      if (k === 'KeyQ') pop({ x: -900, y: 0 }, none);          // kickflip
      if (k === 'KeyE') pop({ x: 900, y: 0 }, none);           // heelflip
      if (k === 'KeyW') pop(none, { x: -900, y: 0 });          // shove-it
      if (k === 'KeyR') pop({ x: -900, y: 0 }, { x: -1900, y: 0 }); // 360 flip
      if (k === 'ArrowUp') this.events.push({ type: 'push', strength: 1 });
      if (k === 'ArrowDown') this.events.push({ type: 'allOff' });
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
    } else {
      this.keys.delete(k);
    }
  }

  // À appeler à chaque frame : calcule la direction et vide la file d'évènements
  update() {
    const f = this.feet.front, b = this.feet.back;
    let steer = 0;
    if (this.keyboardMode) {
      if (this.keys.has('ArrowLeft')) steer -= 1;
      if (this.keys.has('ArrowRight')) steer += 1;
    } else {
      const r = this.padRect();
      const cx = r.left + r.width / 2;
      if (f && b) {
        // rotation de l'axe des deux doigts + inclinaison latérale
        const twist = Math.atan2(f.x - b.x, b.y - f.y);
        const lean = ((f.x + b.x) / 2 - cx) / (r.width / 2);
        steer = twist / 0.5 + lean * 1.1;
      } else if (this.pendingLift && performance.now() - this.pendingLift.time < POP_WINDOW) {
        steer = 0; // pendant un ollie, le flick du doigt ne doit pas faire tourner
      } else if (f || b) {
        const p = f || b;
        steer = ((p.x - cx) / (r.width / 2)) * 1.1;
      }
      // zone morte puis courbe progressive : petits mouvements = petits virages
      // petite zone morte puis réponse presque linéaire (virages vifs)
      const a = Math.max(0, Math.min(1, (Math.abs(steer) - 0.06) / 0.94));
      steer = Math.sign(steer) * Math.pow(a, 1.2);
    }
    steer = Math.max(-1, Math.min(1, steer));
    // lissage pour éviter les à-coups
    this.steer += (steer - this.steer) * 0.5;
    if (Math.abs(this.steer) < 0.01) this.steer = 0;
    const ev = this.events;
    this.events = [];
    return ev;
  }

  updateMarkers() {
    const r = this.padRect();
    for (const slot of ['front', 'back']) {
      const m = this.markers[slot];
      const f = this.feet[slot];
      if (f) {
        m.classList.add('on');
        m.style.transform = `translate(${f.x - r.left}px, ${f.y - r.top}px)`;
      } else {
        m.classList.remove('on');
      }
    }
  }
}

// Score, combos et affichage tête haute.

export class Score {
  constructor() {
    this.total = 0;
    this.best = Number(localStorage.getItem('skate.best') || 0);
    this.combo = [];
    this.bankTimer = 0;
    this.sketchy = false;
    this.el = {
      score: document.getElementById('score'),
      best: document.getElementById('best'),
      combo: document.getElementById('combo'),
      popup: document.getElementById('popup'),
      speed: document.getElementById('speed'),
      balance: document.getElementById('balance'),
      balanceDot: document.querySelector('#balance .dot'),
    };
    this.popupTimer = 0;
    this.render();
  }

  get comboPoints() { return this.combo.reduce((a, c) => a + c.points, 0); }

  addTrick(name, points) {
    this.combo.push({ name, points });
    this.bankTimer = 0;
    this.flash(name, 'trick');
    this.render();
  }

  startGrind(name) {
    this.grind = { name, points: 50 };
    this.combo.push(this.grind);
    this.bankTimer = 0;
    this.flash(name, 'trick');
  }
  grindTick(dt) {
    if (this.grind) { this.grind.points += Math.round(220 * dt); this.render(); }
  }
  endGrind() { this.grind = null; }

  land(clean) {
    if (!this.combo.length) return;
    if (!clean) { this.sketchy = true; this.flash('Sketchy…', 'warn'); }
    this.bankTimer = 0.9;
  }

  tick(dt, onGround) {
    if (this.popupTimer > 0) {
      this.popupTimer -= dt;
      if (this.popupTimer <= 0) this.el.popup.classList.remove('show');
    }
    if (onGround && this.bankTimer > 0) {
      this.bankTimer -= dt;
      if (this.bankTimer <= 0) this.bank();
    }
  }

  bank() {
    if (!this.combo.length) return;
    let pts = this.comboPoints * this.combo.length;
    if (this.sketchy) pts = Math.round(pts / 2);
    this.total += pts;
    if (this.total > this.best) {
      this.best = this.total;
      localStorage.setItem('skate.best', String(this.best));
    }
    this.flash(`+${pts}`, 'bank');
    this.combo = [];
    this.sketchy = false;
    this.grind = null;
    this.render();
  }

  bail(reason) {
    this.combo = [];
    this.grind = null;
    this.sketchy = false;
    this.bankTimer = 0;
    this.flash(reason ? `BAIL ! ${reason}` : 'BAIL !', 'bail');
    this.render();
  }

  flash(text, cls) {
    const p = this.el.popup;
    p.textContent = text;
    p.className = 'show ' + cls;
    this.popupTimer = cls === 'bail' ? 1.6 : 1.1;
  }

  setSpeed(v) { this.el.speed.textContent = `${Math.round(Math.abs(v) * 3.6)} km/h`; }

  setBalance(b) {
    if (b === null) { this.el.balance.classList.remove('show'); return; }
    this.el.balance.classList.add('show');
    this.el.balanceDot.style.left = `${50 + Math.max(-1, Math.min(1, b)) * 50}%`;
  }

  render() {
    this.el.score.textContent = this.total.toLocaleString('fr-FR');
    this.el.best.textContent = `record ${this.best.toLocaleString('fr-FR')}`;
    if (this.combo.length) {
      const names = this.combo.map((c) => c.name).join(' + ');
      this.el.combo.textContent = `${names}  —  ${this.comboPoints} × ${this.combo.length}`;
      this.el.combo.classList.add('show');
    } else {
      this.el.combo.classList.remove('show');
    }
  }
}

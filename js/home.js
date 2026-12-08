'use strict';
/* =========================================================
 *  EV & ENERJİ — yoruldukça yavaşlarsın; eve girip uyursan
 *  sabah olur, enerjin dolar ve bir süre "Dinç" olursun.
 *  Evin içi gerçek bir 3D odadır (sanal koordinatlarda: ROOM).
 * ========================================================= */
const Home = {
  inside: false,
  saved: null,
  prompt: null,
  sleepT: 0,
  warnT: 0,
  blockers: [],

  pos() { return World.home || homePos(Game.zone); },
  door() { const h = this.pos(); return { x: h.x, y: h.y + 100 }; },
  // ev içindeki noktalar
  spots() {
    const x0 = ROOM.x0, y0 = ROOM.y0;
    return {
      bed: { x: x0 + 110, y: y0 + 120 },
      coffee: { x: x0 + 540, y: y0 + 70 },
      exit: { x: x0 + ROOM.w / 2, y: y0 + ROOM.h - 40 },
    };
  },

  init() {
    const x0 = ROOM.x0, y0 = ROOM.y0;
    this.blockers = [
      { x: x0 + 85, y: y0 + 95, r: 62 },   // yatak
      { x: x0 + 330, y: y0 + 190, r: 40 },  // masa
      { x: x0 + 560, y: y0 + 40, r: 34 },   // mutfak tezgahı
      { x: x0 + 590, y: y0 + 300, r: 34 },  // dolap
      { x: x0 + 590, y: y0 + 110, r: 26 },  // buzdolabı
      { x: x0 + 120, y: y0 + 360, r: 34 }, { x: x0 + 180, y: y0 + 360, r: 34 }, // kanepe
      { x: x0 + 150, y: y0 + 262, r: 30 },  // televizyon
    ];
  },

  speedMult() {
    const e = Game.S.energy;
    let m = e >= ENERGY.low ? 1 : 0.55 + 0.45 * (e / ENERGY.low);
    if (Game.S.rested > 0) m *= 1.08;
    return m;
  },
  valueMult() { return Game.S.rested > 0 ? 1 + ENERGY.restedBonus : 1; },

  update(dt) {
    const G = Game, S = G.S, p = G.player;
    // enerji
    if (!this.inside) {
      const rate = (G.isVehicle() ? (p.moving ? ENERGY.drive : ENERGY.idle) : (p.moving ? ENERGY.walk : ENERGY.idle)) * (Weather.isNight() ? ENERGY.nightMult : 1);
      S.energy = Math.max(0, S.energy - rate * dt);
    }
    S.rested = Math.max(0, S.rested - dt);
    this.warnT -= dt;
    if (S.energy < ENERGY.low && this.warnT <= 0 && !this.inside) {
      this.warnT = 45;
      UI.toast('😴 Çok yorgunsun!', 'Yavaşladın. Eve git (mini haritada 🏠) ve uyu');
    }

    // uyku animasyonu
    if (this.sleepT > 0) {
      this.sleepT -= dt;
      if (this.sleepT <= 1.2 && !this.woke) this.wake();
      return;
    }

    // etkileşim istemi
    let pr = null;
    if (this.inside) {
      const sp = this.spots();
      const near = (q, r) => Math.hypot(p.x - q.x, p.y - q.y) < r;
      if (near(sp.bed, 95)) pr = { id: 'sleep', text: '😴 Uyu (sabaha kadar)' };
      else if (near(sp.coffee, 80)) pr = { id: 'coffee', text: `☕ Kahve iç (${money(this.coffeeCost())}) +${ENERGY.coffee}⚡` };
      else if (near(sp.exit, 70)) pr = { id: 'exit', text: '🚪 Dışarı çık' };
    } else {
      const d = this.door();
      if (Math.hypot(p.x - d.x, p.y - d.y) < (G.isVehicle() ? 110 : 70)) pr = { id: 'enter', text: '🏠 Eve gir' };
    }
    this.prompt = pr;
  },

  coffeeCost() { return Math.max(20, Math.round(Game.mps * 4 + 10)); },

  action() {
    if (!this.prompt || this.sleepT > 0) return;
    Sfx.init();
    switch (this.prompt.id) {
      case 'enter': return this.enter();
      case 'exit': return this.exit();
      case 'sleep': return this.sleep();
      case 'coffee': return this.coffee();
    }
  },

  enter() {
    const G = Game, p = G.player;
    if (!View3D.ok) return this.menu(); // WebGL yoksa basit menü
    this.saved = { angle: p.angle };
    this.inside = true;
    const sp = this.spots();
    p.x = sp.exit.x; p.y = sp.exit.y - 20; p.vx = p.vy = 0; p.spd = 0; p.angle = -Math.PI / 2;
    Sfx.engine(false, 0, 0);
    Sfx.door();
    View3D.snapNext = true;
    G.fade = 1;
    UI.toast('🏠 Evdesin', 'Yatağa git: uyu · Mutfak: kahve · Kapı: çık');
  },

  exit() {
    const G = Game, p = G.player, d = this.door();
    this.inside = false;
    p.x = d.x; p.y = d.y + 45; p.vx = p.vy = 0; p.spd = 0; p.angle = Math.PI / 2;
    Sfx.door();
    View3D.snapNext = true;
    G.fade = 1;
  },

  sleep() {
    this.sleepT = 3.2; this.woke = false;
    Sfx.sleep();
    UI.toast('💤 Zzz…', 'İyi uykular');
  },

  wake() {
    const G = Game, S = G.S;
    this.woke = true;
    // sabah 07:00'ye kadar geçen süre; robotlar ve kamyonlar bu sürede çalışır
    const target = 0.085;
    const skip = (((target - S.clock) % 1) + 1) % 1 * WEATHER.dayLen;
    S.clock = target;
    Weather.dark = 0;
    const gain = S.droneRate * skip;
    if (gain > 0) G.addMoney(gain, true);
    S.energy = 100;
    S.rested = ENERGY.restedTime;
    S.stats.sleeps = (S.stats.sleeps || 0) + 1;
    Sfx.upgrade();
    UI.toast('☀️ Günaydın! Enerjin dolu', `Dinç: ${Math.round(ENERGY.restedTime / 60 * 10) / 10} dk boyunca çöpler +%${ENERGY.restedBonus * 100} değerli` + (gain > 0 ? ` · Uyurken robotların ${money(gain)} kazandı` : ''));
    Save.write(S);
  },

  coffee() {
    const S = Game.S, c = this.coffeeCost();
    if (S.energy >= 99) { UI.toast('☕ Zaten dinçsin', 'Enerjin dolu'); return; }
    if (S.money < c) { Sfx.error(); UI.toast('☕ Paran yetmiyor', money(c)); return; }
    S.money -= c;
    S.energy = Math.min(100, S.energy + ENERGY.coffee);
    Sfx.coffee();
    FX.text(Game.player.x, Game.player.y - 40, `+${ENERGY.coffee}⚡`, '#ffd166', 18);
  },

  // 3D yoksa: ev menüsü
  menu() {
    UI.confirm(`<h3>🏠 Evin</h3>Enerji: <b>${Math.round(Game.S.energy)}%</b><br><br>Uyursan sabah olur, enerjin dolar ve bir süre <b>Dinç</b> olursun.`,
      () => { this.sleepT = 3.2; this.woke = false; Sfx.sleep(); }, '😴 Uyu');
  },

  // uyku sırasında ekran kararması (0..1)
  sleepDark() {
    if (this.sleepT <= 0) return 0;
    const t = 3.2 - this.sleepT;
    return t < 0.8 ? t / 0.8 : this.sleepT < 0.8 ? this.sleepT / 0.8 : 1;
  },
};

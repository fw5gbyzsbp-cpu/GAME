'use strict';
/* =========================================================
 *  EV & ENERJİ — yoruldukça yavaşlarsın; eve girip uyursan
 *  sabah olur, enerjin dolar ve bir süre "Dinç" olursun.
 *  Evin içi gerçek bir 3D odadır (sanal koordinatlarda: ROOM).
 * ========================================================= */
const Home = {
  inside: false,
  where: 'home',      // içerideyken: 'home' (evin) ya da 'market'
  mBlockers: [],
  saved: null,
  prompt: null,
  sleepT: 0,
  warnT: 0,
  blockers: [],

  pos() { return World.home || homePos(Game.zone); },
  tier() { return HOMES[clamp(Game.S.home | 0, 0, HOMES.length - 1)]; },
  // iç oda boyutu ev seviyesine göre
  applyRoom(which = this.where) {
    if (which === 'market') Object.assign(ROOM, MARKET_ROOM);
    else { const T = this.tier(); Object.assign(ROOM, HOME_ROOM_AT); ROOM.w = T.rw; ROOM.h = T.rh; }
  },
  roomBlockers() { return this.where === 'market' ? this.mBlockers : this.blockers; },
  // market içindeki noktalar
  mspots() {
    const R = MARKET_ROOM;
    return {
      shop: { x: R.x0 + R.w / 2, y: R.y0 + 150 },
      sell: { x: R.x0 + R.w - 160, y: R.y0 + R.h / 2 },
      exit: { x: R.x0 + R.w / 2, y: R.y0 + R.h - 40 },
    };
  },
  door() { const h = this.pos(); return { x: h.x, y: h.y + 100 }; },
  // ev içindeki noktalar
  spots() {
    const x0 = HOME_ROOM_AT.x0, y0 = HOME_ROOM_AT.y0, T = this.tier();
    const ROOM = { w: T.rw, h: T.rh };
    return {
      bed: { x: x0 + 110, y: y0 + 120 },
      coffee: { x: x0 + ROOM.w - 80, y: y0 + 70 },
      exit: { x: x0 + ROOM.w / 2, y: y0 + ROOM.h - 40 },
    };
  },

  init() {
    this.applyRoom();
    const x0 = HOME_ROOM_AT.x0, y0 = HOME_ROOM_AT.y0, w = this.tier().rw, h = this.tier().rh, tier = Game.S.home | 0;
    // market içi: raflar, kasa, kuyumcu vitrini, dolaplar
    const M = MARKET_ROOM, mb = [];
    for (const x of [170, 330]) for (let y = 175; y <= 325; y += 30) mb.push({ x: M.x0 + x, y: M.y0 + y, r: 20 });
    for (const y of [90, 170, 250, 330]) mb.push({ x: M.x0 + 18, y: M.y0 + y, r: 24 });
    for (const dx of [-65, -22, 22, 65]) mb.push({ x: M.x0 + M.w / 2 + dx, y: M.y0 + 80, r: 22 });
    for (const dy of [-62, -20, 20, 62]) mb.push({ x: M.x0 + M.w - 80, y: M.y0 + M.h / 2 + dy, r: 22 });
    this.mBlockers = mb;
    const b = [{ x: x0 + 85, y: y0 + 95, r: tier === 0 ? 48 : 62 }]; // yatak
    if (tier === 0) b.push({ x: x0 + w * 0.55, y: y0 + h * 0.45, r: 24 }); // sandık
    if (tier >= 1) b.push({ x: x0 + w * 0.53, y: y0 + h * 0.43, r: 40 }, { x: x0 + w - 60, y: y0 + 40, r: 34 }, { x: x0 + w - 30, y: y0 + 110, r: 26 });
    if (tier >= 2) b.push({ x: x0 + w - 30, y: y0 + h - 140, r: 34 }, { x: x0 + 120, y: y0 + h - 80, r: 34 }, { x: x0 + 180, y: y0 + h - 80, r: 34 }, { x: x0 + 150, y: y0 + h - 178, r: 30 });
    if (tier >= 3) b.push({ x: x0 + w * 0.5, y: y0 + 22, r: 36 }, { x: x0 + 22, y: y0 + h * 0.55, r: 30 });
    this.blockers = b;
  },

  // ev yükseltme (Market'ten)
  nextHome() { return HOMES[(Game.S.home | 0) + 1] || null; },
  buyHome() {
    const S = Game.S, nx = this.nextHome();
    if (!nx || S.money < nx.cost) return;
    S.money -= nx.cost;
    S.home++;
    this.init();
    World.build(Game.zone, Game.zoneIdx); // dış duvar engelleri
    if (View3D.ok) { View3D.buildRoom(); View3D.zoneKey = null; }
    Sfx.upgrade(); Sfx.fanfare && Sfx.fanfare();
    FX.burst(this.door().x, this.door().y, '#ffd166', 40, 300, 4);
    UI.toast(`${nx.icon} Yeni evin: ${nx.name}!`, `Uyuyunca ${Math.round(nx.rested / 60 * 10) / 10} dk Dinç, çöpler +%${Math.round(nx.bonus * 100)}` + (nx.kitchen ? ' · Mutfakta kahve' : ''));
    Save.write(S);
  },

  // Market'in içinde misin? (alışveriş paneli yalnızca burada)
  atMarket() { return this.inside && this.where === 'market'; },
  nearEmlakDoor() {
    if (this.inside) return false;
    const d = emlakDoor(), p = Game.player;
    return Math.hypot(p.x - d.x, p.y - d.y) < (Game.isVehicle() ? 140 : 80);
  },
  nearMarketDoor() {
    if (this.inside) return false;
    const d = marketDoor(), p = Game.player;
    return Math.hypot(p.x - d.x, p.y - d.y) < (Game.isVehicle() ? 150 : 90);
  },

  /* ---------- Komşular ---------- */
  nearHouse() {
    if (this.inside || !World.ring) return null;
    const p = Game.player, r = Game.isVehicle() ? 110 : 80;
    let best = null, bd = r;
    for (const h of World.ring) {
      if (!h.ok) continue;
      const d = Math.hypot(p.x - h.door.x, p.y - h.door.y);
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  },
  neighborName(h) {
    if (!h.who) { const L = NEIGHBORS.names[h.style] || NEIGHBORS.names.house; h.who = L[Math.floor(Math.random() * L.length)]; }
    return h.who;
  },
  knock(h) {
    const pick = a => a[Math.floor(Math.random() * a.length)];
    const name = this.neighborName(h);
    Sfx.thud(); setTimeout(() => Sfx.thud(), 160);
    if (Weather.isNight()) { UI.toast(`🚪 ${name}`, pick(NEIGHBORS.night)); return; }
    if (!h.ready) { UI.toast(`🚪 ${name}`, pick(NEIGHBORS.no)); return; }
    const free = Game.stats.capacity - Game.S.bagCount - Game.flyingToPlayer;
    if (free < 3) { UI.toast(`🚪 ${name}`, 'Poşetler hazır ama çantan dolu! Önce ♻️ istasyonda sat.'); return; }
    UI.confirm(`<h3>🚪 ${name}</h3>${pick(NEIGHBORS.yes)}<br><br>
      <small>Poşetlerde birkaç çöp var. İçlerinden <b>değerli eşya</b> (yüzük, kolye, saat…) çıkma şansı sokaktakinden çok daha yüksek!</small>`,
      () => this.takeBags(h, name), '♻️ Çöpleri al');
  },
  takeBags(h, name) {
    const G = Game, S = G.S, p = G.player;
    if (!h.ready) return;
    const pool = {};
    for (const k in G.zone.pool) if (TRASH_TYPES[k].tier <= S.eqTier && !TRASH_TYPES[k].lifetime) pool[k] = G.zone.pool[k];
    const free = G.stats.capacity - S.bagCount - G.flyingToPlayer;
    const n = Math.min(free, randInt(NEIGHBORS.bags[0], NEIGHBORS.bags[1]));
    for (let k = 0; k < n; k++) {
      G.spawnOne(h.door.x + rand(-30, 30), h.door.y + rand(-20, 20), weightedPick(pool));
      const t = G.trash[G.trash.length - 1];
      t.bag = true; t.born = G.time - 1;
      G.launch(t, p);
    }
    h.ready = false; h.next = rand(NEIGHBORS.refill[0], NEIGHBORS.refill[1]);
    S.stats.knocks = (S.stats.knocks || 0) + 1;
    let msg = `${n} çöp çantana geçti`;
    if (Math.random() < NEIGHBORS.tipChance) {
      const tip = Math.max(5, Math.round(TRASH_TYPES.can.value * G.totalMult() * rand(4, 10)));
      G.addMoney(tip); msg += ` · ${money(tip)} bahşiş verdi 🎁`;
    }
    Sfx.upgrade();
    UI.toast(`🙏 ${name}: Teşekkürler!`, msg);
  },
  updateRing(dt) {
    if (!World.ring) return;
    for (const h of World.ring) if (!h.ready && (h.next -= dt) <= 0) h.ready = true;
  },

  /* ---------- Değerli eşyalar ---------- */
  findValuable(x, y) {
    const G = Game, S = G.S;
    const v = weightedPick(Object.fromEntries(VALUABLES.map(q => [q.id, q.w])));
    const V = VALUABLES.find(q => q.id === v);
    const worth = V.value * G.zone.valueMult * G.stats.prestigeMult;
    S.valuables[v] = (S.valuables[v] || 0) + 1;
    S.valWorth += worth;
    S.stats.valuables = (S.stats.valuables || 0) + 1;
    if (v === 'diamond') S.stats.diamonds = (S.stats.diamonds || 0) + 1;
    Sfx.rare(); FX.shake(0.3);
    FX.text(x, y - 60, `${V.icon} ${V.name}!`, '#ffd23f', 24, { big: true });
    FX.burst(x, y, '#ffd23f', 24, 260, 4);
    UI.toast(`${V.icon} ${V.name} buldun!`, `≈ ${money(worth)} · Market'teki 💍 Kuyumcu'da sat`);
  },
  valCount() { return VALUABLES.reduce((a, q) => a + (Game.S.valuables[q.id] || 0), 0); },
  sellValuables() {
    const S = Game.S, n = this.valCount();
    if (!n) { this.npcSay('jeweler', 'Elin boş gelmişsin 🙂 Komşu poşetlerine bak!'); UI.toast('💍 Kuyumcu', 'Satacak değerli eşyan yok. Çöplerin ve komşu poşetlerinin içinden çıkar!'); return; }
    this.npcSay('jeweler', 'Hmm… 🔍 Güzel parçalar!', 4);
    const list = VALUABLES.filter(q => S.valuables[q.id]).map(q => `${q.icon} ${q.name} × ${S.valuables[q.id]}`).join('<br>');
    UI.confirm(`<h3>💍 Kuyumcu</h3>${list}<br><br>Hepsine <b>${money(S.valWorth)}</b> veriyorum. Anlaştık mı?`, () => {
      const gain = S.valWorth;
      Game.addMoney(gain);
      for (const q of VALUABLES) S.valuables[q.id] = 0;
      S.valWorth = 0;
      Sfx.fanfare ? Sfx.fanfare() : Sfx.upgrade();
      FX.text(Game.player.x, Game.player.y - 60, '+' + money(gain), '#7cff9b', 28, { big: true });
      UI.toast('💰 Satıldı!', `${n} değerli eşya → ${money(gain)}`);
      this.npcSay('jeweler', 'Hayırlı olsun! 💰 Yine gel!');
      Save.write(S);
    }, '💰 Sat');
  },

  speedMult() {
    const e = Game.S.energy;
    let m = e >= ENERGY.low ? 1 : 0.55 + 0.45 * (e / ENERGY.low);
    if (Game.S.rested > 0) m *= 1.08;
    if (Game.sprinting) m *= 1 + (ENERGY.sprintMult - 1) * Math.min(1, e / ENERGY.low); // yorgunken koşu zayıflar
    return m * Wear.speedMult();
  },
  valueMult() { return Game.S.rested > 0 ? 1 + this.tier().bonus : 1; },

  update(dt) {
    const G = Game, S = G.S, p = G.player;
    // enerji
    if (!this.inside) {
      const rate = (G.isVehicle() ? (p.moving ? ENERGY.drive : ENERGY.idle) : (p.moving ? ENERGY.walk * (G.sprinting ? ENERGY.sprintDrain : 1) : ENERGY.idle)) * (Weather.isNight() && !Wear.nightMultFree() ? ENERGY.nightMult : 1) * Wear.drainMult();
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
    if (this.inside && this.where === 'market') {
      const sp = this.mspots();
      const near = (q, r) => Math.hypot(p.x - q.x, p.y - q.y) < r;
      if (near(sp.shop, 90)) pr = { id: 'shop', text: '🛒 Kasa: alışveriş yap' };
      else if (near(sp.sell, 90)) pr = { id: 'sell', text: `💍 Kuyumcu: değerli eşya sat${this.valCount() ? ` (${this.valCount()})` : ''}` };
      else if (near(sp.exit, 70)) pr = { id: 'exit', text: '🚪 Dışarı çık' };
      this.greet(pr);
    } else if (this.inside) {
      const sp = this.spots();
      const near = (q, r) => Math.hypot(p.x - q.x, p.y - q.y) < r;
      if (near(sp.bed, 95)) pr = { id: 'sleep', text: '😴 Uyu (sabaha kadar)' };
      else if (this.tier().kitchen && near(sp.coffee, 80)) pr = { id: 'coffee', text: `☕ Kahve iç (${money(this.coffeeCost())}) +${ENERGY.coffee}⚡` };
      else if (near(sp.exit, 70)) pr = { id: 'exit', text: '🚪 Dışarı çık' };
    } else {
      const d = this.door();
      if (Math.hypot(p.x - d.x, p.y - d.y) < (G.isVehicle() ? 110 : 70)) pr = { id: 'enter', text: `${this.tier().icon} İçeri gir` };
      else if (this.nearMarketDoor()) pr = { id: 'market', text: '🛒 Markete gir' };
      else if (this.nearEmlakDoor()) pr = { id: 'emlak', text: '🏢 Emlak Ofisi: ev al' };
      else { const h = this.nearHouse(); if (h) pr = { id: 'knock', text: h.ready ? '🚪 Kapıyı çal (poşet var!)' : '🚪 Kapıyı çal', h }; }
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
      case 'market': return this.enterMarket();
      case 'emlak': Sfx.door(); return UI.openEmlak();
      case 'shop': Sfx.click(); this.npcSay('cashier', this.pick(['Buyur, bak bakalım 🛒', 'Ne istersen var!', 'Seç bakalım, ben buradayım'])); UI.openMarket(); return;
      case 'sell': return this.sellValuables();
      case 'knock': return this.knock(this.prompt.h);
    }
  },

  enter() {
    const G = Game, p = G.player;
    if (!View3D.ok) return this.menu(); // WebGL yoksa basit menü
    this.saved = { angle: p.angle };
    this.inside = true; this.where = 'home'; this.applyRoom();
    const sp = this.spots();
    p.x = sp.exit.x; p.y = sp.exit.y - 20; p.vx = p.vy = 0; p.spd = 0; p.angle = -Math.PI / 2;
    Sfx.engine(false, 0, 0);
    Sfx.door();
    View3D.snapNext = true;
    G.fade = 1;
    UI.toast(`${this.tier().icon} ${this.tier().name}`, this.tier().kitchen ? 'Yatağa git: uyu · Mutfak: kahve · Kapı: çık' : 'Yatağa git: uyu · Kapı: çık · 🏢 Emlak Ofisi\'nden daha iyi bir ev al');
  },

  // yeni oyun: barakanda uyanırsın
  startInside() {
    if (!View3D.ok) return;
    this.enter();
    Game.fade = 0.6;
    const sp = this.spots().bed, p = Game.player;
    p.x = sp.x + 30; p.y = sp.y + 90; p.angle = Math.PI / 2;
    View3D.snapNext = true;
    setTimeout(() => UI.toast('🛖 Barakanda uyandın', 'WASD: yürü · kapıda F: dışarı çık · çöp topla, para biriktir, 🏢 Emlak Ofisi\'nden daha iyi bir ev al!'), 900);
  },

  pick(a) { return a[Math.floor(Math.random() * a.length)]; },
  npcSay(id, text, dur) { if (View3D.ok && View3D.say) View3D.say(id, text, dur); },
  // yaklaşınca selam verirler (her girişte bir kez)
  greet(pr) {
    const g = this.greeted || (this.greeted = {});
    if (pr && pr.id === 'shop' && !g.shop) { g.shop = 1; this.npcSay('cashier', this.pick(['Hoş geldin! Ne lazımdı? 🙂', 'Buyur, yardımcı olayım!', 'Merhaba! Bugün indirim var 😉'])); }
    if (pr && pr.id === 'sell' && !g.sell) { g.sell = 1; this.npcSay('jeweler', this.valCount() ? this.pick(['Hoş geldin evlat! Ne getirdin? 💍', 'Selam! Göster bakalım şu hazineyi 🔍']) : this.pick(['Hoş geldin! Çöpte altın bulursan getir 💍', 'Selam! Elinde bir şey yok mu? 🙂'])); }
  },
  enterMarket() {
    const G = Game, p = G.player;
    if (!View3D.ok) { UI.openMarket(); return; }
    this.greeted = {};
    setTimeout(() => { if (this.where !== 'market') return;
      this.npcSay('cashier', this.pick(['Hoş geldiniz! 👋', 'Merhaba, hoş geldin! 👋', 'Hoş geldin, buyur! 👋']), 3);
      setTimeout(() => this.where === 'market' && this.npcSay('clerk', this.pick(['Merhaba! 🙂', 'Selam, hoş geldin!', 'Raflar taze doldu!']), 2.6), 900);
    }, 350);
    this.inside = true; this.where = 'market'; this.applyRoom();
    const sp = this.mspots();
    p.x = sp.exit.x; p.y = sp.exit.y - 20; p.vx = p.vy = 0; p.spd = 0; p.angle = -Math.PI / 2;
    Sfx.engine(false, 0, 0); Sfx.door();
    View3D.snapNext = true; G.fade = 1;
    UI.toast('🛒 Market', 'Kasa: alışveriş · 💍 Kuyumcu: değerli eşya sat · Kapı: çık');
  },

  exit() {
    const G = Game, p = G.player, fromMarket = this.where === 'market';
    const d = fromMarket ? marketDoor() : this.door();
    this.inside = false; this.where = 'home'; this.applyRoom();
    if (fromMarket) { p.x = d.x; p.y = d.y + 30; p.vx = p.vy = 0; p.spd = 0; p.angle = Math.PI / 2; Sfx.door(); View3D.snapNext = true; G.fade = 1; UI.setOpen(false); return; }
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
    S.rested = this.tier().rested;
    S.stats.sleeps = (S.stats.sleeps || 0) + 1;
    Sfx.upgrade();
    UI.toast('☀️ Günaydın! Enerjin dolu', `Dinç: ${Math.round(this.tier().rested / 60 * 10) / 10} dk boyunca çöpler +%${Math.round(this.tier().bonus * 100)} değerli` + (gain > 0 ? ` · Uyurken robotların ${money(gain)} kazandı` : ''));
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

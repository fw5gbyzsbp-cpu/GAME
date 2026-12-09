'use strict';
/* =========================================================
 *  OYUN MANTIĞI — toplama, çanta, satış, combo, robotlar,
 *  yükseltmeler, bölgeler, prestij
 * ========================================================= */

function comboMultFor(n) {
  let m = 1;
  for (const c of COMBO_TIERS) if (n >= c.n) m = c.m;
  return m;
}

function computeStats(upg, tier, gp, fac, wear) {
  const has = id => !!wear && Object.values(wear).includes(id) && wear.owned.includes(id);
  const glove = has('gloves') ? 1.15 : 1;
  const silo = fac && fac.owned ? fac.lv.silo : 0;
  const eq = EQUIPMENT[tier];
  const radius = (50 + 6.5 * upg.radius) * eq.radius * glove;
  const auto = tier >= 1 || upg.autoGrab > 0;
  return {
    radius,
    auto,                                   // false: maşa ile tıklayarak toplanır
    reach: auto ? radius : radius * 1.9,    // tıklayarak toplarken uzanabildiğin mesafe
    speed: 235 * (1 + 0.07 * upg.speed) * (eq.speedMult || 1),
    capacity: Math.floor((15 + 8 * upg.capacity + 1.2 * upg.capacity * upg.capacity) * (eq.capMult || 1) * (1 + 0.15 * silo) * (has('backpack') ? 1.25 : 1)),
    power: eq.power * (1 + 0.2 * upg.power) * glove,
    spawnRate: 4.2 * Math.pow(1.15, upg.spawn),
    maxTrash: Math.min(900, Math.round((90 + 13 * upg.spawn) * 1.8)),
    valueMult: 1 + 0.3 * upg.value + 0.02 * upg.value * upg.value,
    drones: upg.drones,
    droneSpeed: 125 * (1 + 0.09 * upg.droneSpeed),
    dronePower: 0.8 * (1 + 0.15 * upg.droneSpeed),
    droneRadius: 30 + 1.5 * upg.droneSpeed,
    autoSell: upg.autoSell > 0,
    prestigeMult: 1 + GP_BONUS * gp,
  };
}

function plotPos(b) {
  const a = (b.angle * Math.PI) / 180;
  const r = b.r || FACILITY.plotRadius;
  return [STATION.x + Math.cos(a) * r, STATION.y + Math.sin(a) * r];
}
function bldCost(b, lvl) { return Math.floor(b.base * Math.pow(b.growth, lvl)); }

function upgCost(id, lvl) {
  const u = UPGRADES[id];
  return Math.floor(u.base * Math.pow(u.growth, lvl));
}

const Game = {
  S: null,
  stats: null,
  zone: null,
  zoneIdx: 0,
  time: 0,
  trash: [],
  drones: [],
  player: { x: STATION.x, y: STATION.y + 140, z: 0, vz: 0, vx: 0, vy: 0, angle: -Math.PI / 2, moving: false, step: 0, spd: 0, steer: 0 },
  trucks: [],
  skids: [],
  skidPrev: {},
  facMult: {},
  facBusy: 0,
  station: STATION,
  combo: { count: 0, timer: 0, mult: 1 },
  spawnAcc: 0,
  flyingToPlayer: 0,
  sell: { active: false, acc: 0, total: 0, tickT: 0, step: 0 },
  income: { acc: 0, droneAcc: 0, t: 0, hist: [], droneHist: [] },
  mps: 0,
  msgT: { far: 0, hint: 0, lock: 0, full: 0, bump: 0, skid: 0, boost: 0, crash: 0, solar: 0 },
  cars: [],
  npcs: [],
  facBlockers: [],
  fade: 0, fadeTarget: 0, pendingZone: -1,
  saveT: 0,
  collectLevel: 0,
  inStation: false,

  init() {
    const { state, fresh } = Save.load();
    this.fresh = fresh;
    this.S = state;
    Sfx.setEnabled(this.S.sound);
    this.recalc();
    this.enterZone(clamp(this.S.zone, 0, ZONES.length - 1), true);

    // Çevrimdışı kazanç (robotların ortalama gelirinin %50'si, en fazla 2 saat)
    const away = (Date.now() - this.S.lastSave) / 1000;
    if (!fresh && away > 60 && this.S.droneRate > 0) {
      const gain = this.S.droneRate * Math.min(away, 7200) * 0.5;
      this.addMoney(gain);
      setTimeout(() => UI.toast(`🤖 Robot ve kamyonların sen yokken ${money(gain)} kazandı!`, `${fmtTime(away)} çevrimdışı`), 400);
    } else if (fresh) {
      setTimeout(() => UI.toast('WASD: yürü · Space: zıpla · Fare: çöpe tıkla', 'F: en yakın çöp / etkileşim · Çanta dolunca ♻️ istasyonda sat'), 400);
    }

    window.addEventListener('beforeunload', () => Save.write(this.S));
    document.addEventListener('visibilitychange', () => { if (document.hidden) Save.write(this.S); });
  },

  recalc() {
    this.stats = computeStats(this.S.upg, this.S.eqTier, this.S.greenPoints, this.S.facility, this.S.wear);
    // tesis binaları katıdır (içinden geçilmez)
    const F = this.S.facility;
    this.facBlockers = F.owned ? FACILITY.buildings.filter(b => F.lv[b.id] > 0).map(b => {
      const [x, y] = plotPos(b); return { x, y, r: b.id === 'solar' ? 0 : 54 };
    }).filter(b => b.r > 0) : [];
    this.computeFacMult();
    this.syncDrones();
    this.syncTrucks();
  },

  totalMult() {
    return this.stats.valueMult * this.zone.valueMult * this.stats.prestigeMult * Achievements.mult() * Weather.valueMult() * Home.valueMult() * Wear.valueMult();
  },

  addMoney(v, fromDrone = false) {
    const S = this.S;
    S.money += v; S.runEarned += v; S.totalEarned += v;
    this.income.acc += v;
    if (fromDrone) this.income.droneAcc += v;
  },

  /* ---------------- Bölgeler ---------------- */
  enterZone(i, initial = false) {
    this.zoneIdx = i;
    this.zone = ZONES[i];
    this.S.zone = i;
    this.trash = [];
    this.flyingToPlayer = 0;
    this.sell.active = false;
    World.build(this.zone, i);
    const p = this.player;
    p.x = STATION.x + 65; p.y = STATION.y + 113; p.vx = p.vy = 0; p.angle = -2.1;
    Home.inside = false;
    this.drones.forEach((d, j) => this.resetDrone(d, j));
    this.trucks.forEach((tr, j) => this.resetTruck(tr, j));
    this.skids = []; this.skidPrev = {}; p.spd = 0; p.boostT = 0;
    this.buildCars();
    this.buildNpcs();
    const n = Math.floor(this.stats.maxTrash * 0.8);
    for (let k = 0; k < n; k++) this.spawnOne();
    for (const t of this.trash) t.born = this.time + Math.random() * 0.8; // sırayla "pop" ederek belirsinler
    Render.updateCamera(0, true);
    if (!initial && Missions.cur && Missions.cur.kind === 'type' && !this.zone.pool[Missions.cur.type]) Missions.generate();
    if (!initial) {
      UI.toast(`${this.zone.icon} ${this.zone.name}`, `Çöp değerleri x${this.zone.valueMult}`);
    }
  },

  travel(i) {
    if (!this.S.zones[i] || i === this.zoneIdx || this.pendingZone >= 0) return;
    this.pendingZone = i;
    this.fadeTarget = 1;
    Sfx.whoosh();
  },

  unlockZone(i) {
    const S = this.S, z = ZONES[i];
    if (S.zones[i] || (i > 0 && !S.zones[i - 1])) return;
    if (S.money < z.cost) { Sfx.error(); return; }
    S.money -= z.cost;
    S.zones[i] = true;
    Sfx.upgrade();
    Save.write(S);
    this.travel(i);
  },

  /* ---------------- Satın alma ---------------- */
  buyUpgrade(id) {
    const S = this.S, u = UPGRADES[id], lvl = S.upg[id];
    if (lvl >= u.max) return;
    const c = upgCost(id, lvl);
    if (S.money < c) { Sfx.error(); return; }
    S.money -= c;
    S.upg[id]++;
    this.recalc();
    Sfx.upgrade();
    const p = this.player;
    FX.ring(p.x, p.y, '#7cff9b', this.stats.radius);
    FX.burst(p.x, p.y, '#7cff9b', 16, 220, 3);
    FX.text(p.x, p.y - 50, `${u.icon} ${u.name} ↑`, '#9bf6ff', 17);
    Save.write(S);
  },

  buyEquipment(i) {
    const S = this.S, eq = EQUIPMENT[i];
    if (i !== S.eqTier + 1) return;
    if (S.money < eq.cost) { Sfx.error(); return; }
    S.money -= eq.cost;
    S.eqTier = i;
    this.recalc();
    Sfx.upgrade(); Sfx.rare();
    FX.shake(0.5);
    const p = this.player;
    FX.ring(p.x, p.y, eq.color, this.stats.radius * 1.3, 0.7);
    FX.burst(p.x, p.y, eq.color, 40, 380, 4);
    FX.burst(p.x, p.y, '#ffffff', 20, 260, 3);
    FX.text(p.x, p.y - 60, `YENİ: ${eq.name}!`, eq.color, 26, { big: true });
    if (eq.vehicle && !EQUIPMENT[i - 1].vehicle) {
      this.player.spd = 0;
      UI.toast(`${eq.icon} ${eq.name} senin!`, 'Fareyle yönlendir · WASD: gaz/fren/direksiyon · Space: korna');
    } else UI.toast(`${eq.icon} ${eq.name}`, 'Yeni ekipman kuşanıldı!');
    Save.write(S);
  },

  /* ---------------- Prestij ---------------- */
  prestigeGain() {
    return this.S.zones[3] ? Math.floor(Math.sqrt(this.S.runEarned / PRESTIGE_DIV)) : 0;
  },

  doPrestige() {
    const g = this.prestigeGain();
    if (g < 1) return;
    const old = this.S;
    const N = defaultState();
    N.greenPoints = old.greenPoints + g;
    N.prestigeCount = old.prestigeCount + 1;
    N.totalEarned = old.totalEarned;
    N.stats = old.stats;
    N.sound = old.sound;
    N.cos = old.cos;
    N.ach = old.ach;
    N.home = old.home; // ev kalıcıdır
    N.wear = old.wear; // kıyafetler de
    N.v = old.v;
    N.energy = 100;
    N.clock = old.clock;
    this.S = N;
    this.combo = { count: 0, timer: 0, mult: 1 };
    this.drones.forEach(d => (d.dead = true));
    this.drones = [];
    this.trucks.forEach(t => (t.dead = true));
    this.trucks = [];
    this.recalc();
    this.enterZone(0, true);
    Save.write(N);
    Sfx.rare(); Sfx.upgrade();
    FX.shake(0.7);
    FX.burst(this.player.x, this.player.y, '#7cff9b', 60, 450, 4);
    UI.toast(`🌿 +${g} Yeşil Puan!`, `Kalıcı kazanç çarpanı: x${this.stats.prestigeMult.toFixed(2)}`);
    UI.forceRefresh();
  },

  resetGame() {
    Save.wipe();
    location.reload();
  },

  /* ---------------- Robotlar ---------------- */
  resetDrone(d, j) {
    const a = j * 2.4;
    d.x = STATION.x + Math.cos(a) * 80; d.y = STATION.y + Math.sin(a) * 80;
    d.vx = d.vy = 0; d.target = null; d.wanderT = 0;
  },

  syncDrones() {
    while (this.drones.length < this.stats.drones) {
      const d = { x: 0, y: 0, vx: 0, vy: 0, target: null, retarget: Math.random() * 0.3, ph: Math.random() * 6, wx: 0, wy: 0, wanderT: 0, dead: false };
      this.resetDrone(d, this.drones.length);
      this.drones.push(d);
      if (this.zone) FX.burst(d.x, d.y, '#4cc9f0', 14, 160, 3);
    }
    while (this.drones.length > this.stats.drones) this.drones.pop().dead = true;
  },

  updateDrones(dt) {
    const st = this.stats, tier = this.S.eqTier;
    for (const d of this.drones) {
      if (d.target && (d.target.state !== 0 || d.target.dead)) d.target = null;
      d.retarget -= dt;
      if (!d.target && d.retarget <= 0) {
        d.retarget = 0.25 + Math.random() * 0.2;
        let best = null, bd = Infinity;
        for (const t of this.trash) {
          if (t.state !== 0 || t.dead || (t.claimed && !t.claimed.dead && t.claimed.target === t) || TRASH_TYPES[t.type].tier > tier) continue;
          const dd = (t.x - d.x) ** 2 + (t.y - d.y) ** 2;
          if (dd < bd) { bd = dd; best = t; }
        }
        if (best) { d.target = best; best.claimed = d; }
      }
      let tx, ty;
      if (d.target) { tx = d.target.x; ty = d.target.y; }
      else {
        d.wanderT -= dt;
        if (d.wanderT <= 0) { d.wanderT = 2 + Math.random() * 2; d.wx = STATION.x + rand(-350, 350); d.wy = STATION.y + rand(-250, 250); }
        tx = d.wx; ty = d.wy;
      }
      const dx = tx - d.x, dy = ty - d.y, dist = Math.hypot(dx, dy) || 1;
      const sp = d.target && dist < st.droneRadius * 0.5 ? 0 : st.droneSpeed;
      const k = 1 - Math.exp(-dt * 5);
      d.vx += ((dx / dist) * sp - d.vx) * k;
      d.vy += ((dy / dist) * sp - d.vy) * k;
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.target && dist < st.droneRadius) {
        const t = d.target;
        t.prog += (st.dronePower * dt) / TRASH_TYPES[t.type].hp;
        if (t.prog >= 1) { this.launch(t, d); d.target = null; }
      }
    }
  },

  /* ---------------- Çöpler ---------------- */
  spawnOne(x, y, type) {
    type = type || weightedPick(Weather.pool(this.zone.pool));
    if (x === undefined) {
      // harita geniş: çöplerin bir kısmı oyuncunun çevresinde doğsun ki yoğunluk hissedilsin
      const p = this.player;
      [x, y] = (!Home.inside && Math.random() < 0.4) ? World.randomSpot(p.x, p.y, 260, 1100) : World.randomSpot();
    }
    const tt = TRASH_TYPES[type];
    this.trash.push({
      type, x, y, prog: 0, state: 0, vx: 0, vy: 0,
      born: this.time, rot: Math.random() * TAU, wob: Math.random(),
      owner: null, claimed: null, locked: false, dead: false,
      life: tt.lifetime || 0, flyT: 0, fsc: 1,
    });
  },

  spawn(dt) {
    const st = this.stats;
    this.spawnAcc = Math.min(3, this.spawnAcc + dt * st.spawnRate * Weather.spawnMult());
    while (this.spawnAcc >= 1) {
      this.spawnAcc -= 1;
      if (this.trash.length >= st.maxTrash) continue;
      if (Math.random() < 0.12) {
        // küçük bir çöp yığını
        const [cx, cy] = World.randomSpot();
        const n = randInt(3, 6);
        for (let i = 0; i < n && this.trash.length < st.maxTrash; i++) {
          this.spawnOne(clamp(cx + rand(-40, 40), 30, WORLD.w - 30), clamp(cy + rand(-40, 40), this.zone.spawnTop, WORLD.h - 30));
        }
      } else this.spawnOne();
    }
  },

  launch(t, owner) {
    t.state = 1; t.owner = owner; t.prog = 1; t.flyT = 0;
    const dx = t.x - owner.x, dy = t.y - owner.y, d = Math.hypot(dx, dy) || 1;
    t.vx = (dx / d) * 110 + rand(-50, 50);
    t.vy = (dy / d) * 110 + rand(-50, 50) - 60;
    if (owner === this.player) this.flyingToPlayer++;
    else if (owner.kind === 'truck') owner.incoming++;
    FX.burst(t.x, t.y, 'rgba(255,255,255,.85)', 4, 90, 2.5);
  },

  collect(dt) {
    const S = this.S, st = this.stats, eq = EQUIPMENT[S.eqTier], p = this.player;
    const r = st.radius, r2 = r * r;
    const pr = r * (1 + eq.pull * 0.55), pr2 = pr * pr;
    let free = st.capacity - S.bagCount - this.flyingToPlayer;
    let collecting = 0, pulling = 0, lockedType = null, blockedFull = false;
    let nearest = null, nd = Infinity;

    for (const t of this.trash) {
      if (t.state !== 0) continue;
      t.locked = false;
      const dx = p.x - t.x, dy = p.y - t.y, d2 = dx * dx + dy * dy;
      const tt = TRASH_TYPES[t.type];
      if (!st.auto) {
        if (d2 < st.reach * st.reach && d2 < nd) { nd = d2; nearest = t; }
        continue;
      }
      if (d2 < r2) {
        if (tt.tier > S.eqTier) { t.locked = true; lockedType = tt; continue; }
        if (free <= 0) { blockedFull = true; t.prog = Math.max(0, t.prog - dt); continue; }
        if (eq.multi) {
          t.prog += eq.instant ? 1 : (st.power * dt) / tt.hp;
          collecting++;
          if (t.prog >= 1) { this.launch(t, p); free--; }
        } else if (d2 < nd) { nd = d2; nearest = t; }
      } else {
        if (t.prog > 0 && t.claimed?.target !== t) t.prog = Math.max(0, t.prog - dt * 0.7);
        if (eq.pull > 0 && d2 < pr2 && free > 0 && tt.tier <= S.eqTier) {
          const d = Math.sqrt(d2);
          const f = eq.pull * 170 * (1 - d / pr) + 50;
          t.x += (dx / d) * f * dt; t.y += (dy / d) * f * dt;
          pulling++;
        }
      }
    }
    if (!st.auto) {
      this.manualCollect(dt, nearest);
      nearest = null;
    }
    if (nearest && free > 0) {
      nearest.prog += (st.power * dt) / TRASH_TYPES[nearest.type].hp;
      collecting++;
      if (nearest.prog >= 1) this.launch(nearest, p);
    }

    if (lockedType && this.msgT.lock <= 0) {
      FX.text(p.x, p.y - 44, `🔒 ${lockedType.name}: ${EQUIPMENT[lockedType.tier].name} gerekli`, '#ffd166', 14);
      this.msgT.lock = 4;
    }
    if (blockedFull && this.msgT.full <= 0) {
      FX.text(p.x, p.y - 52, 'ÇANTA DOLU! ♻️ İstasyona git', '#ff5d73', 18);
      Sfx.error();
      this.msgT.full = 2.5;
    }

    const target = S.eqTier >= 2 ? Math.min(1, collecting * 0.25 + pulling * 0.05) : S.eqTier === 1 ? Math.min(0.6, collecting * 0.12) : 0;
    this.collectLevel += (target - this.collectLevel) * Math.min(1, dt * 6);
    Sfx.vacuum(this.collectLevel, S.eqTier);
  },

  updateFlying(dt) {
    for (const t of this.trash) {
      if (t.state !== 1 || t.dead) continue;
      const o = t.owner;
      if (!o || o.dead) { t.state = 0; t.owner = null; t.prog = 0; continue; }
      t.flyT += dt;
      let ox = o.x, oy = o.y;
      if (o === this.player && this.isVehicle()) { ox -= Math.cos(o.angle) * 44; oy -= Math.sin(o.angle) * 44; }
      else if (o.kind === 'truck') { ox -= Math.cos(o.angle) * 34; oy -= Math.sin(o.angle) * 34; }
      const dx = ox - t.x, dy = oy - t.y, d = Math.hypot(dx, dy) || 1;
      const pull = 1000 + t.flyT * 4500;
      t.vx += (dx / d) * pull * dt; t.vy += (dy / d) * pull * dt;
      const damp = Math.pow(0.04, dt);
      t.vx *= damp; t.vy *= damp;
      t.x += t.vx * dt; t.y += t.vy * dt;
      t.rot += dt * 14;
      t.fsc = clamp(d / 70, 0.4, 1);
      const sp = Math.hypot(t.vx, t.vy);
      if (d < 14 + sp * dt || t.flyT > 1.6) this.arrive(t);
    }
  },

  arrive(t) {
    t.dead = true;
    if (t.owner === this.player) {
      this.flyingToPlayer = Math.max(0, this.flyingToPlayer - 1);
      this.collectItem(t);
    } else if (t.owner.kind === 'truck') {
      const tr = t.owner, tt = TRASH_TYPES[t.type];
      tr.incoming = Math.max(0, tr.incoming - 1);
      tr.load++;
      tr.val += this.premium(tt.value * this.totalMult() * this.facMult[t.type], tr.x, tr.y, false);
      if (tt.rare) { Sfx.rare(); this.S.stats.rare++; FX.burst(tr.x, tr.y, tt.color, 14, 180, 3); }
    } else this.droneCollect(t);
  },

  collectItem(t) {
    const S = this.S, st = this.stats, tt = TRASH_TYPES[t.type], p = this.player, c = this.combo;
    c.count++; c.timer = COMBO_WINDOW;
    S.stats.collected++;
    if (c.count > S.stats.bestCombo) S.stats.bestCombo = c.count;
    const m = comboMultFor(c.count);
    if (m > c.mult) {
      c.mult = m;
      FX.text(p.x, p.y - 70, `COMBO x${m}!`, COMBO_COLORS[m], 30, { big: true });
      FX.ring(p.x, p.y, COMBO_COLORS[m], 120, 0.5);
      Sfx.combo(m);
      FX.shake(0.25);
      UI.comboBump();
    }
    const v = this.premium(tt.value * this.totalMult() * c.mult * this.facMult[t.type] * (t.bonus || 1), p.x, p.y, true);
    S.bagCount++;
    if (Weather.dark > 0.4) S.stats.night++;
    Missions.add('any');
    Missions.add('type', 1, t.type);
    if (tt.rare) Missions.add('rare');
    Missions.onCombo(c.count);
    S.bagValue += v;
    FX.text(p.x + rand(-14, 14), p.y - 26, '+' + money(v), tt.rare ? '#ffd23f' : COMBO_COLORS[c.mult], tt.rare ? 22 : 15, { minor: !tt.rare });
    Sfx.play(tt.sound, c.count);
    if (tt.rare) {
      S.stats.rare++;
      FX.shake(0.45);
      FX.burst(p.x, p.y, tt.color, 32, 340, 4, { life: 0.8 });
      FX.burst(p.x, p.y, '#ffffff', 14, 240, 3);
      FX.ring(p.x, p.y, tt.color, 90);
    } else if (tt.value >= 20) {
      FX.shake(0.12);
      FX.burst(p.x, p.y, tt.color, 10, 170, 3);
    } else {
      FX.burst(p.x, p.y, tt.color, 5, 120, 2.5);
    }
    // çöpün içinden değerli eşya çıkabilir (komşu poşetlerinde çok daha sık)
    if (Math.random() < (t.bag ? VALUABLE_CHANCE.bag : VALUABLE_CHANCE.street)) Home.findValuable(p.x, p.y);
    if (st.autoSell && S.bagCount >= st.capacity) this.autoSell();
  },

  droneCollect(t) {
    const tt = TRASH_TYPES[t.type], d = t.owner;
    const v = this.premium(tt.value * this.totalMult() * this.facMult[t.type], d.x, d.y, false);
    this.addMoney(v, true);
    FX.text(d.x, d.y - 20, '+' + money(v), tt.rare ? '#ffd23f' : '#8ef6c3', tt.rare ? 18 : 12, { minor: !tt.rare });
    FX.burst(d.x, d.y, '#8ef6c3', 3, 60, 2);
    if (tt.rare) { Sfx.rare(); this.S.stats.rare++; } else Sfx.drone();
  },

  /* ---------------- Satış ---------------- */
  autoSell() {
    const S = this.S, p = this.player;
    const v = S.bagValue;
    if (v <= 0) return;
    this.addMoney(v);
    S.bagCount = 0; S.bagValue = 0;
    Missions.onSale(v);
    FX.text(p.x, p.y - 80, 'OTO SATIŞ +' + money(v), '#7cff9b', 24, { big: true });
    for (let i = 0; i < 10; i++) FX.homing(p.x + rand(-20, 20), p.y + rand(-20, 20), p, '#ffd23f', 4.5);
    Sfx.ching();
    UI.moneyBump();
  },

  updateSelling(dt) {
    const S = this.S, p = this.player, s = STATION, sell = this.sell;
    this.inStation = Math.hypot(p.x - s.x, p.y - s.y) < s.r;
    if (this.inStation && S.bagCount > 0) {
      if (!sell.active) { sell.active = true; sell.total = 0; sell.acc = 0; sell.step = 0; sell.tickT = 0; }
      const rate = Math.max(30, this.stats.capacity * 1.4);
      sell.acc += rate * dt;
      const k = Math.min(S.bagCount, Math.floor(sell.acc));
      if (k > 0) {
        sell.acc -= k;
        const v = (S.bagValue * k) / S.bagCount;
        S.bagCount -= k; S.bagValue -= v;
        if (S.bagCount <= 0) { S.bagCount = 0; S.bagValue = 0; }
        this.addMoney(v);
        sell.total += v;
        this.facBusy = 1.5;
        for (let i = 0; i < Math.min(k, 3); i++) FX.homing(p.x, p.y - 10, s, '#ffd23f', 4.5);
      }
      sell.tickT -= dt;
      if (sell.tickT <= 0) { Sfx.coin(sell.step++); sell.tickT = 0.06; }
      if (S.bagCount === 0) this.finishSale();
    } else if (sell.active) this.finishSale();
  },

  finishSale() {
    const sell = this.sell, s = STATION;
    if (sell.total > 0) {
      FX.text(s.x, s.y - 80, '+' + money(sell.total), '#7cff9b', 34, { big: true });
      Sfx.ching();
      FX.shake(0.22);
      FX.burst(s.x, s.y - 20, '#ffd23f', 26, 320, 4, { g: 600, up: 200, drag: 1 });
      FX.ring(s.x, s.y, '#7cff9b', s.r * 1.2);
      UI.moneyBump();
    }
    Missions.onSale(sell.total);
    sell.active = false; sell.total = 0; sell.acc = 0;
  },

  /* ---------------- Tıklama ---------------- */
  clickAt(sx, sy) {
    if (Home.inside) return;
    const [wx, wy] = Render.screenToWorld(sx, sy);
    // önce sakinler: çöp atan birini uyar
    const n = this.npcAt(wx, wy);
    if (n && this.warnNpc(n)) return;
    const best = this.trashAt(wx, wy, Input.locked ? 48 : 34);
    if (best) { this.tryGrab(best, true); this.swipeT = 0.08; }
    else if (Input.locked && !this.isVehicle()) this.grabNearest();
  },

  trashAt(wx, wy, tol) {
    let best = null, bd = tol * tol;
    for (const t of this.trash) {
      if (t.state !== 0 || t.dead) continue;
      const d2 = (t.x - wx) ** 2 + (t.y - wy) ** 2;
      if (d2 < bd) { bd = d2; best = t; }
    }
    return best;
  },

  // tek bir çöpü elle kap; başarılıysa true
  tryGrab(t, loud) {
    const S = this.S, p = this.player, tt = TRASH_TYPES[t.type];
    const reach = this.stats.auto ? this.stats.radius * 1.5 : this.stats.reach;
    if (Math.hypot(t.x - p.x, t.y - p.y) > reach) {
      if (loud && this.msgT.far <= 0) { FX.text(t.x, t.y - 20, 'Çok uzak — yaklaş', '#ffffff', 13); this.msgT.far = 1.2; }
      return false;
    }
    if (tt.tier > S.eqTier) {
      if (loud) { FX.text(t.x, t.y - 20, `🔒 ${EQUIPMENT[tt.tier].name} gerekli`, '#ffd166', 13); Sfx.error(); }
      return false;
    }
    if (S.bagCount + this.flyingToPlayer >= this.stats.capacity) {
      if (loud || this.msgT.full <= 0) { FX.text(p.x, p.y - 52, 'ÇANTA DOLU! ♻️ İstasyona git', '#ff5d73', 18); Sfx.error(); this.msgT.full = 2.5; }
      return false;
    }
    this.launch(t, p);
    FX.ring(t.x, t.y, '#ffffff', 30, 0.3);
    Sfx.click();
    return true;
  },

  // Space / dokunma: erişimdeki en yakın çöpü (ya da çöp atan sakini) kap
  grabNearest() {
    if (Home.inside) return;
    const p = this.player;
    let bestN = null, bn = NPC.warnReach;
    for (const n of this.npcs) if (n.flag > 0) { const d = Math.hypot(n.x - p.x, n.y - p.y); if (d < bn) { bn = d; bestN = n; } }
    if (bestN && this.warnNpc(bestN)) return;
    // önüne bakan çöpler öncelikli
    let best = null, bs = Infinity;
    const reach = this.stats.auto ? this.stats.radius * 1.5 : this.stats.reach;
    const fx = Math.cos(p.angle), fy = Math.sin(p.angle);
    for (const t of this.trash) {
      if (t.state !== 0 || t.dead) continue;
      const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy);
      if (d > reach || TRASH_TYPES[t.type].tier > this.S.eqTier) continue;
      const score = d * (1.6 - (dx * fx + dy * fy) / (d || 1) * 0.6);
      if (score < bs) { bs = score; best = t; }
    }
    if (best) this.tryGrab(best, true);
    else if (this.msgT.far <= 0) { FX.text(p.x, p.y - 44, 'Yakında çöp yok', '#ffffff', 13); this.msgT.far = 1.2; }
  },

  // tıklayarak toplama modu: fare basılıyken imlecin üzerinden geçtiği çöpler süpürülür
  manualCollect(dt, nearest) {
    const p = this.player;
    this.swipeT = Math.max(0, (this.swipeT || 0) - dt);
    if (Input.down && this.swipeT <= 0 && !this.isVehicle()) {
      const [wx, wy] = Render.screenToWorld(Input.sx, Input.sy);
      const t = this.trashAt(wx, wy, 42);
      if (t && this.tryGrab(t, false)) this.swipeT = 0.12;
    }
    // ipucu: yeni oyuncuya ne yapacağını göster
    if (nearest && this.S.stats.collected < 6 && this.msgT.hint <= 0 && !(View3D.active && View3D.mode === 1)) {
      FX.text(nearest.x, nearest.y - 26, '👆 Tıkla ya da F', '#ffd166', 16);
      this.msgT.hint = 2.2;
    }
  },

  /* ---------------- Mahalle sakinleri ---------------- */
  buildNpcs() {
    const n = Math.round((NPC.count[this.zone.deco] || 8) * Math.min(2, WORLD_AREA / 1.6));
    const pick = a => a[Math.floor(Math.random() * a.length)];
    this.npcs = [];
    for (let i = 0; i < n; i++) {
      const [x, y] = World.randomSpot();
      this.npcs.push({
        id: i, x, y, tx: x, ty: y, angle: rand(0, TAU), step: 0, moving: false,
        spd: rand(NPC.speed[0], NPC.speed[1]), idleT: rand(0, 3),
        litterT: rand(3, NPC.litterEvery[1]), warned: 0, flag: 0, say: 0, throwT: 0, lastTrash: null,
        shirt: pick(NPC.shirts), pants: pick(NPC.pants), skin: pick(NPC.skins), hair: pick(NPC.hairs),
        female: Math.random() < 0.5, kid: Math.random() < 0.15,
      });
    }
  },

  npcAt(wx, wy) {
    let best = null, bd = 40 * 40;
    for (const n of this.npcs) {
      const d2 = (n.x - wx) ** 2 + (n.y - wy) ** 2;
      if (d2 < bd) { bd = d2; best = n; }
    }
    return best;
  },

  // konuşma baloncuğu (3D'de başının üstünde, 2D'de yazı)
  npcSay(n, kind) {
    const pick = a => a[Math.floor(Math.random() * a.length)];
    const k = kind || (n.warned > 0 ? 'warned' : n.kid ? 'kid' : Weather.rain > 0.4 ? 'rain' : Weather.isNight() ? 'night' : 'day');
    n.sayText = pick(NPC_CHAT[k] || NPC_CHAT.day); n.sayT = 2.8;
    if (!View3D.active) FX.text(n.x, n.y - 62, n.sayText, '#ffffff', 14);
    if (Math.hypot(n.x - this.player.x, n.y - this.player.y) < 400) Sfx.click();
  },
  // oyuncunun (ya da engelin) yanından dolaşmak için ara nokta
  npcDetour(n, obstacle) {
    const p = this.player, ux = Math.cos(n.angle), uy = Math.sin(n.angle);
    // oyuncunun hangi tarafındaysak o taraftan geç
    let side = (p.x - n.x) * uy - (p.y - n.y) * ux > 0 ? 1 : -1;
    if (obstacle) side = Math.random() < 0.5 ? 1 : -1;
    const fwd = obstacle ? 40 : 60, off = obstacle ? 70 : 62;
    const bx = obstacle ? n.x : p.x - ux * 20, by = obstacle ? n.y : p.y - uy * 20;
    n.via = { x: clamp(bx + ux * fwd - uy * off * side, 30, WORLD.w - 30), y: clamp(by + uy * fwd + ux * off * side, this.zone.spawnTop + 10, WORLD.h - 30) };
    n.idleT = 0;
  },

  warnNpc(n) {
    const p = this.player;
    if (n.flag <= 0) return false;
    if (Math.hypot(n.x - p.x, n.y - p.y) > NPC.warnReach) {
      if (this.msgT.far <= 0) { FX.text(n.x, n.y - 50, 'Uyarmak için yaklaş', '#ffffff', 13); this.msgT.far = 1.2; }
      return true;
    }
    n.flag = 0; n.warned = NPC.warnedFor; n.idleT = 1.6; n.moving = false;
    n.angle = Math.atan2(p.y - n.y, p.x - n.x);
    n.sayText = NPC.lines[Math.floor(Math.random() * NPC.lines.length)]; n.sayT = 2.6; n.chatCd = 20;
    if (!View3D.active) FX.text(n.x, n.y - 62, n.sayText, '#ffffff', 15);
    Sfx.click();
    this.S.stats.warned++;
    // attığı çöpü geri alıp sana verir (x2 değer)
    const t = n.lastTrash;
    if (t && !t.dead && t.state === 0 && this.S.bagCount + this.flyingToPlayer < this.stats.capacity) {
      t.bonus = NPC.warnBonus;
      this.launch(t, p);
      FX.text(p.x, p.y - 70, `👮 Uyardın! x${NPC.warnBonus}`, '#7cff9b', 18, { big: true });
    } else FX.text(p.x, p.y - 70, '👮 Uyardın!', '#7cff9b', 18);
    n.lastTrash = null;
    return true;
  },

  updateNpcs(dt) {
    const p = this.player, st = this.stats;
    const night = Weather.isNight();
    for (const n of this.npcs) {
      n.warned = Math.max(0, n.warned - dt);
      n.flag = Math.max(0, n.flag - dt);
      n.throwT = Math.max(0, n.throwT - dt);
      n.chatCd = Math.max(0, (n.chatCd || 0) - dt);
      n.sayT = Math.max(0, (n.sayT || 0) - dt);
      const ox = n.x, oy = n.y;
      if (n.talkT > 0) {
        // önüne çıkan oyuncuyla kısa sohbet: dur, ona dön, sonra etrafından dolaş
        n.talkT -= dt; n.moving = false;
        n.angle = lerpAngle(n.angle, Math.atan2(p.y - n.y, p.x - n.x), 1 - Math.exp(-dt * 8));
        if (n.talkT <= 0) this.npcDetour(n);
      } else if (n.idleT > 0) {
        n.idleT -= dt; n.moving = false;
        if (n.idleT <= 0) {
          // yeni hedef: genelde yakın bir yer, bazen uzak
          const [x, y] = Math.random() < 0.7 ? World.randomSpot(n.x, n.y, 150, 700) : World.randomSpot();
          n.tx = x; n.ty = y;
        }
      } else {
        // önce ara nokta (dolanma), sonra asıl hedef
        const gx = n.via ? n.via.x : n.tx, gy = n.via ? n.via.y : n.ty;
        const dx = gx - n.x, dy = gy - n.y, d = Math.hypot(dx, dy);
        // oyuncu tam önündeyse: dur ve konuş (ya da konuştuysa sadece etrafından dolaş)
        if (!Home.inside && !n.via) {
          const ux = Math.cos(n.angle), uy = Math.sin(n.angle), rx = p.x - n.x, ry = p.y - n.y;
          const along = rx * ux + ry * uy, lat = Math.abs(rx * uy - ry * ux), veh = this.isVehicle();
          if (along > 0 && along < (veh ? 110 : 75) && lat < (veh ? 55 : 32)) {
            if (n.chatCd <= 0) { n.talkT = 2.2; n.chatCd = 25; this.npcSay(n, veh ? 'truck' : null); continue; }
            this.npcDetour(n);
          }
        }
        if (d < 12 && n.via) { n.via = null; }
        else if (d < 12) { n.idleT = rand(1, 5); n.moving = false; }
        else {
          const sp = n.spd * (night ? 0.8 : 1) * (n.kid ? 1.25 : 1);
          n.x += (dx / d) * sp * dt; n.y += (dy / d) * sp * dt;
          n.angle = lerpAngle(n.angle, Math.atan2(dy, dx), 1 - Math.exp(-dt * 6));
          n.step += (dt * sp) / 11; n.moving = true;
        }
      }
      // oyuncuya ve engellere çarpma
      const pdx = n.x - p.x, pdy = n.y - p.y, pd = Math.hypot(pdx, pdy), minD = this.isVehicle() ? 50 : 34;
      if (!Home.inside && pd < minD && pd > 0.01) { n.x = p.x + (pdx / pd) * minD; n.y = p.y + (pdy / pd) * minD; }
      this.pushOut(n, 10);
      n.x = clamp(n.x, 30, WORLD.w - 30); n.y = clamp(n.y, this.zone.spawnTop + 10, WORLD.h - 30);
      // takıldı mı? (yürümeye çalışıp ilerleyemiyorsa yeni yol)
      if (n.moving) {
        const moved = Math.hypot(n.x - ox, n.y - oy), want = n.spd * dt;
        n.stuck = moved < want * 0.3 ? (n.stuck || 0) + dt : Math.max(0, (n.stuck || 0) - dt * 2);
        if (n.stuck > 0.8) {
          n.stuck = 0;
          if (!n.via && Math.random() < 0.6) this.npcDetour(n, true);
          else { n.via = null; const [x, y] = World.randomSpot(n.x, n.y, 150, 600); n.tx = x; n.ty = y; }
        }
      }
      // çöp atma
      if (n.warned <= 0) n.litterT -= dt * (night ? 0.6 : 1);
      if (n.litterT <= 0) {
        n.litterT = rand(NPC.litterEvery[0], NPC.litterEvery[1]);
        if (this.trash.length < st.maxTrash + 40) {
          const bx = n.x - Math.cos(n.angle) * 14, by = n.y - Math.sin(n.angle) * 14;
          this.spawnOne(bx, by);
          const t = this.trash[this.trash.length - 1];
          t.litter = true;
          n.lastTrash = t; n.throwT = 0.6;
          const near = !Home.inside && Math.hypot(pdx, pdy) < 900;
          n.flag = 7;
          if (near) FX.text(n.x, n.y - 58, ['🙄', '😶', '🤷'][Math.floor(Math.random() * 3)] + ' attı!', '#ffb3c1', 13);
        }
      }
      if (n.lastTrash && (n.lastTrash.dead || n.lastTrash.state !== 0)) { n.lastTrash = null; n.flag = 0; }
    }
  },

  /* ---------------- Ana güncelleme ---------------- */
  sprinting: false,
  isVehicle() { return !Home.inside && !!EQUIPMENT[this.S.eqTier].vehicle; },

  updatePlayer(dt) {
    const p = this.player, st = this.stats;
    const veh = this.isVehicle();
    if (veh) { this.sprinting = false; this.driveVehicle(dt); }
    else {
      Sfx.engine(false, 0, 0);
      let tvx = 0, tvy = 0;
      const want = Input.sprintHeld() && p.moving !== false;
      if (want && this.S.energy < ENERGY.sprintMin) {
        if (!this.sprintWarn || this.time - this.sprintWarn > 8) { this.sprintWarn = this.time; UI.toast('😮‍💨 Koşacak gücün yok', 'Enerjin çok düşük. Kahve iç ya da eve gidip uyu'); }
      }
      this.sprinting = want && this.S.energy >= ENERGY.sprintMin;
      if (this.sprinting && p.moving && !Home.inside && (p.z || 0) <= 0) {
        this.dustT = (this.dustT || 0) - dt;
        if (this.dustT <= 0) { this.dustT = 0.11; FX.burst(p.x - Math.cos(p.angle) * 10, p.y - Math.sin(p.angle) * 10, '#cdb891', 3, 70, 2.5); }
      }
      const tank = View3D.active;
      const bs = (p.boostT > 0 ? BOOST.mult : 1) * Home.speedMult();
      if (tank) {
        // 3D: hareket kameranın baktığı yöne göre. W ileri, S geri, A/D yana; çaprazlar serbest
        const [fwd, side] = Input.axes();
        const yaw = Home.inside && View3D.mode !== 1 ? -Math.PI / 2 : View3D.yaw;
        const cx = Math.cos(yaw), cy = Math.sin(yaw);
        let mx = cx * fwd - cy * side, my = cy * fwd + cx * side;
        const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; }
        const back = fwd < 0 && !side ? 0.8 : 1;
        tvx = mx * st.speed * bs * back; tvy = my * st.speed * bs * back;
        if (View3D.mode === 1 && !Home.inside) p.angle = yaw; // 1. şahısta gövde bakışla döner
      } else {
        const [dx, dy] = Input.keyDir();
        tvx = dx * st.speed * bs; tvy = dy * st.speed * bs;
      }
      const k = 1 - Math.exp(-dt * 12);
      p.vx += (tvx - p.vx) * k; p.vy += (tvy - p.vy) * k;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const sp = Math.hypot(p.vx, p.vy);
      p.moving = sp > 25;
      if (p.moving) {
        if (!(tank && View3D.mode === 1 && !Home.inside)) p.angle = lerpAngle(p.angle, Math.atan2(p.vy, p.vx), 1 - Math.exp(-dt * 14));
        p.step += (dt * sp) / 11;
        if (Math.random() < (dt * sp) / 45) {
          FX.burst(p.x - Math.cos(p.angle) * 12, p.y - Math.sin(p.angle) * 12 + 8, 'rgba(255,255,255,.35)', 1, 30, 4, { life: 0.4 });
        }
      }
    }
    // zıplama (Space)
    if (Input.jumpQueued) {
      Input.jumpQueued = false;
      if (!veh && (p.z || 0) <= 0.01) { p.vz = 330; Sfx.jump(); }
    }
    if (veh) { p.z = 0; p.vz = 0; }
    else if (p.z > 0 || p.vz > 0) {
      p.vz -= 1100 * dt; p.z = (p.z || 0) + p.vz * dt;
      if (p.z <= 0) {
        p.z = 0; p.vz = 0; Sfx.land();
        FX.burst(p.x, p.y + 8, 'rgba(255,255,255,.5)', 6, 70, 3, { life: 0.4 });
      }
    }
    // engellere (ağaç, şemsiye, hurda araba...) çarpma
    // turbo pedleri
    p.boostT = Math.max(0, (p.boostT || 0) - dt);
    for (const pd of World.pads) {
      if ((p.x - pd.x) ** 2 + (p.y - pd.y) ** 2 < 40 * 40 && this.msgT.boost <= 0) {
        this.msgT.boost = 1;
        p.boostT = BOOST.time;
        if (veh) p.spd = Math.max(p.spd, st.speed * BOOST.mult * 0.85);
        Sfx.boost();
        FX.ring(pd.x, pd.y, '#4cc9f0', 70, 0.5);
        FX.burst(pd.x, pd.y, '#4cc9f0', 18, 260, 3);
        FX.text(p.x, p.y - 50, 'TURBO!', '#4cc9f0', 22, { big: true });
        Missions.add('boost');
        this.S.stats.boosts++;
      }
    }
    const hit = this.pushOut(p, veh ? 28 : 12);
    if (hit && veh) {
      p.spd *= 0.45;
      if (hit > 110 && this.msgT.bump <= 0) {
        FX.shake(0.3); Sfx.thud();
        FX.burst(p.x + Math.cos(p.angle) * 30, p.y + Math.sin(p.angle) * 30, '#dddddd', 10, 150, 3);
        FX.text(p.x, p.y - 50, 'BAM!', '#ffd166', 18);
        this.msgT.bump = 0.5;
      }
    }
    if (Home.inside) { // ev içi sınırlar
      p.x = clamp(p.x, ROOM.x0 + 22, ROOM.x0 + ROOM.w - 22); p.y = clamp(p.y, ROOM.y0 + 22, ROOM.y0 + ROOM.h - 22);
      return;
    }
    const minY = Math.max(20, this.zone.spawnTop - 30);
    const nx = clamp(p.x, 20, WORLD.w - 20), ny = clamp(p.y, minY, WORLD.h - 20);
    if (veh && (nx !== p.x || ny !== p.y)) p.spd *= 0.85;
    p.x = nx; p.y = ny;
  },

  // daire şeklinde engellerden dışarı it; çarpma hızını döndürür
  pushOut(o, r) {
    let hit = 0;
    const list = Home.inside && o === this.player ? Home.roomBlockers() : this.facBlockers.length ? World.blockers.concat(this.facBlockers) : World.blockers;
    for (const b of list) {
      const dx = o.x - b.x, dy = o.y - b.y, m = b.r + r;
      if (Math.abs(dx) > m || Math.abs(dy) > m) continue;
      const d = Math.hypot(dx, dy);
      if (d >= m || d < 0.01) continue;
      const nx = dx / d, ny = dy / d;
      o.x = b.x + nx * m; o.y = b.y + ny * m;
      const vn = o.vx * nx + o.vy * ny;
      if (vn < 0) { o.vx -= vn * nx; o.vy -= vn * ny; hit = Math.max(hit, -vn); }
    }
    return hit;
  },

  // Araba fiziği: gaz, fren, direksiyon ve hafif drift
  driveVehicle(dt) {
    const p = this.player, st = this.stats, K = Input.keys;
    let [throttle, steer] = Input.axes();
    if (!View3D.active) {
      // 2D üstten: tuşlar ekran yönü; kamyon o yöne döner
      const [dx, dy] = Input.keyDir();
      steer = 0; throttle = 0;
      if (dx || dy) {
        const diff = angleDiff(p.angle, Math.atan2(dy, dx));
        steer = clamp(diff * 2.2, -1, 1);
        throttle = Math.hypot(dx, dy) * (Math.abs(diff) > 2.2 ? -0.4 : 1);
      }
    }
    const max = st.speed * (p.boostT > 0 ? BOOST.mult : 1) * Home.speedMult();
    const target = throttle >= 0 ? throttle * max : throttle * max * 0.45;
    const braking = (p.spd > 30 && throttle < 0) || (p.spd < -30 && throttle > 0);
    const rate = braking ? 5 : throttle !== 0 ? 1.7 : 1.1;
    p.spd += (target - p.spd) * (1 - Math.exp(-dt * rate));
    p.steer += (steer - p.steer) * (1 - Math.exp(-dt * 10));
    const grip = clamp(Math.abs(p.spd) / 80, 0, 1);
    p.angle += p.steer * 2.7 * grip * dt * (p.spd < 0 ? -1 : 1);
    const fx = Math.cos(p.angle), fy = Math.sin(p.angle);
    const gk = 1 - Math.exp(-dt * 4.2 * Weather.grip()); // düşük yol tutuşu = keyifli drift
    p.vx += (fx * p.spd - p.vx) * gk;
    p.vy += (fy * p.spd - p.vy) * gk;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.moving = Math.abs(p.spd) > 20;
    p.step += (dt * Math.abs(p.spd)) / 11;

    const lat = Math.abs(-fy * p.vx + fx * p.vy);
    if (lat > 55 || (braking && Math.abs(p.spd) > 140)) {
      for (const side of [-1, 1]) this.addSkid(side, p.x - fx * 26 - fy * side * 17, p.y - fy * 26 + fx * side * 17);
      if (Math.random() < dt * 25) FX.burst(p.x - fx * 30, p.y - fy * 30, 'rgba(230,230,230,.5)', 1, 40, 8, { life: 0.6 });
      if (this.msgT.skid <= 0) { Sfx.skid(); this.msgT.skid = 0.3; }
      Missions.add('drift', dt);
      if (Weather.rain > 0.3) this.S.stats.rainDrift += dt;
    } else this.skidPrev = {};
    const ex = p.x - fx * 50 + fy * 12, ey = p.y - fy * 50 - fx * 12;
    if (Math.random() < dt * (3 + Math.abs(throttle) * 14)) this.emitExhaust(ex, ey);
    if (p.boostT > 0 && Math.random() < dt * 40) {
      FX.burst(ex, ey, Math.random() < 0.5 ? '#ff9f1c' : '#ffd166', 1, 90, 5, { life: 0.35 });
    }
    Sfx.engine(true, Math.abs(p.spd) / max, throttle);
  },

  addSkid(side, x, y) {
    const prev = this.skidPrev[side];
    if (prev) this.skids.push({ x1: prev[0], y1: prev[1], x2: x, y2: y, life: 7 });
    this.skidPrev[side] = [x, y];
    if (this.skids.length > 700) this.skids.shift();
  },

  emitExhaust(x, y) {
    switch (this.S.cos.exhaust) {
      case 'leaf': FX.burst(x, y, ['#52b788', '#95d5b2', '#2d6a4f'][randInt(0, 2)], 1, 45, 5, { life: 1, drag: 1.5 }); break;
      case 'spark': FX.spark(x, y, '#ffd166'); FX.burst(x, y, '#ff9f1c', 1, 90, 2, { life: 0.4 }); break;
      case 'bubble': FX.ring(x, y, 'rgba(173,232,244,.85)', rand(8, 16), 0.9); break;
      case 'rainbow': FX.burst(x, y, `hsl(${(this.time * 240) % 360},90%,60%)`, 1, 30, 8, { life: 0.9, drag: 1 }); break;
      case 'confetti': FX.burst(x, y, CAR_COLORS[randInt(0, CAR_COLORS.length - 1)], 2, 130, 4, { life: 1, g: 220, up: 60 }); break;
      default: FX.burst(x, y, 'rgba(80,80,80,.4)', 1, 25, 7, { life: 0.7, drag: 1 });
    }
  },

  truckBody(mega) {
    const c = COSMETICS.paint.find(x => x.id === this.S.cos.paint) || COSMETICS.paint[0];
    if (c.rainbow) return `hsl(${(this.time * 60) % 360},70%,48%)`;
    return c.body || (mega ? '#6a4c93' : '#2a9d8f');
  },

  buyCosmetic(cat, id) {
    const S = this.S, item = COSMETICS[cat].find(x => x.id === id), key = cat + ':' + id;
    if (!item) return;
    if (!S.cos.owned.includes(key)) {
      if (S.money < item.cost) { Sfx.error(); return; }
      S.money -= item.cost;
      S.cos.owned.push(key);
      Sfx.upgrade();
      FX.burst(this.player.x, this.player.y, '#ffd166', 20, 220, 3);
    }
    S.cos[cat] = id;
    if (cat === 'horn') Sfx.horn(id); else Sfx.click();
    FX.text(this.player.x, this.player.y - 56, `${item.icon} ${item.name}`, '#ffd166', 16);
    Save.write(S);
  },

  /* ---------------- Trafik ---------------- */
  buildCars() {
    this.cars = [];
    const H = ROADS.h, V = ROADS.v, n = ROADS.carsPerRoad, top = World.roadTop;
    for (let i = 0; i < n; i++) {
      const dir = i % 2 ? -1 : 1;
      this.cars.push({ road: 'h', dir, pos: H.x0 + ((i + 0.5) / n) * (H.x1 - H.x0), base: rand(120, 175), spd: 0,
        color: CAR_COLORS[i % CAR_COLORS.length], van: i === 2, honkT: 0, x: 0, y: 0 });
      this.cars.push({ road: 'v', dir, pos: top + ((i + 0.5) / n) * (V.y1 - top), base: rand(110, 160), spd: 0,
        color: CAR_COLORS[(i + 3) % CAR_COLORS.length], van: i === 1, honkT: 0, x: 0, y: 0 });
    }
    for (const c of this.cars) { c.spd = c.base; this.placeCar(c); }
  },

  placeCar(c) {
    if (c.road === 'h') { c.x = c.pos; c.y = ROADS.h.y + c.dir * 24; c.angle = c.dir > 0 ? 0 : Math.PI; }
    else { c.y = c.pos; c.x = ROADS.v.x - c.dir * 24; c.angle = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2; }
  },

  updateCars(dt) {
    const p = this.player, veh = this.isVehicle(), pr = veh ? 30 : 13;
    const top = World.roadTop;
    for (const c of this.cars) {
      let target = c.base;
      const fx = c.road === 'h' ? c.dir : 0, fy = c.road === 'v' ? c.dir : 0;
      const dx = p.x - c.x, dy = p.y - c.y;
      const ahead = dx * fx + dy * fy, lat = Math.abs(dx * fy - dy * fx);
      // önünde oyuncu varsa fren yap ve korna çal
      if (ahead > 0 && ahead < 140 && lat < 40) {
        target = 0;
        if (c.honkT <= 0 && c.spd > 50) { Sfx.carHorn(); c.honkT = 2.5; FX.text(c.x, c.y - 30, 'DIIT!', '#ffffff', 13); }
      }
      // öndeki arabayı takip et
      for (const o of this.cars) {
        if (o === c || o.road !== c.road || o.dir !== c.dir) continue;
        const gap = (o.pos - c.pos) * c.dir;
        if (gap > 0 && gap < 85) target = Math.min(target, o.spd * 0.8);
      }
      c.braking = target < c.spd - 10;
      c.spd += (target - c.spd) * (1 - Math.exp(-dt * (c.braking ? 6 : 1.5)));
      c.pos += c.spd * c.dir * dt;
      const lo = c.road === 'h' ? ROADS.h.x0 : top - 60, hi = c.road === 'h' ? ROADS.h.x1 : ROADS.v.y1;
      if (c.pos > hi) c.pos = lo; else if (c.pos < lo) c.pos = hi;
      c.honkT -= dt;
      this.placeCar(c);
      // çarpışma
      const d = Math.hypot(p.x - c.x, p.y - c.y), m = 24 + pr;
      if (d < m) {
        const nx = (p.x - c.x) / (d || 1), ny = (p.y - c.y) / (d || 1);
        p.x = c.x + nx * m; p.y = c.y + ny * m;
        p.vx += nx * 220; p.vy += ny * 220;
        if (veh) p.spd *= 0.3;
        if (this.msgT.crash <= 0) this.crash(c);
      }
    }
  },

  // Kaza: çantadaki çöplerin bir kısmı etrafa saçılır
  crash(c) {
    const S = this.S, p = this.player;
    this.msgT.crash = 1.5;
    S.stats.crashes++;
    FX.shake(0.6);
    Sfx.crash();
    FX.burst((p.x + c.x) / 2, (p.y + c.y) / 2, '#ffd166', 20, 300, 3);
    FX.burst((p.x + c.x) / 2, (p.y + c.y) / 2, '#cccccc', 14, 200, 5, { life: 0.8 });
    FX.text(p.x, p.y - 64, '💥 KAZA!', '#ff5d73', 26, { big: true });
    if (S.bagCount <= 0) return;
    const n = Math.min(12, S.bagCount, Math.max(1, Math.ceil(S.bagCount * 0.15)));
    const v = (S.bagValue * n) / S.bagCount;
    S.bagCount -= n; S.bagValue -= v;
    const pool = {};
    for (const k in this.zone.pool) if (!TRASH_TYPES[k].rare) pool[k] = this.zone.pool[k];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, dist = this.stats.radius + rand(60, 170);
      this.spawnOne(clamp(p.x + Math.cos(a) * dist, 40, WORLD.w - 40), clamp(p.y + Math.sin(a) * dist, this.zone.spawnTop, WORLD.h - 40), weightedPick(pool));
    }
    FX.text(p.x, p.y - 36, `-${n} çöp saçıldı!`, '#ffb3c1', 15);
  },

  horn() {
    if (!this.isVehicle()) return this.grabNearest();
    Sfx.horn(this.S.cos.horn);
    const p = this.player;
    FX.ring(p.x, p.y, '#ffd166', 160, 0.5);
    FX.text(p.x + Math.cos(p.angle) * 40, p.y - 40, 'BİİİP!', '#ffd166', 20);
  },

  /* ---------------- Kendi tesisin ---------------- */
  computeFacMult() {
    const F = this.S.facility, m = {};
    for (const k in TRASH_TYPES) m[k] = 1;
    if (F.owned) {
      for (const b of FACILITY.buildings) {
        const lv = F.lv[b.id];
        if (!b.per || !lv) continue;
        for (const k in m) if (!b.types || b.types.includes(k)) m[k] *= 1 + b.per * lv;
      }
    }
    this.facMult = m;
  },

  buyLand() {
    const S = this.S;
    if (S.facility.owned) return;
    if (S.eqTier < FACILITY.needTier) { Sfx.error(); return; }
    if (S.money < FACILITY.landCost) { Sfx.error(); return; }
    S.money -= FACILITY.landCost;
    S.facility.owned = true;
    this.recalc();
    Sfx.upgrade(); Sfx.thud();
    FX.shake(0.6);
    FX.ring(STATION.x, STATION.y, '#ffd166', FACILITY.yardRadius, 0.8);
    FX.burst(STATION.x, STATION.y, '#ffd166', 50, 420, 4);
    UI.toast('🏭 Kendi tesisin kuruldu!', 'Tesisim sekmesinden binalar inşa et');
    Save.write(S);
  },

  buyBuilding(id) {
    const S = this.S, F = S.facility, b = FACILITY.buildings.find(x => x.id === id);
    if (!F.owned || !b || F.lv[id] >= b.max) return;
    const c = bldCost(b, F.lv[id]);
    if (S.money < c) { Sfx.error(); return; }
    S.money -= c;
    F.lv[id]++;
    this.recalc();
    const [x, y] = plotPos(b);
    Sfx.upgrade(); Sfx.thud();
    FX.shake(0.35);
    FX.burst(x, y, '#c8b6a6', 30, 260, 5, { life: 0.9 });
    FX.burst(x, y, '#ffd166', 16, 220, 3);
    FX.ring(x, y, '#ffd166', 70);
    FX.text(x, y - 60, F.lv[id] === 1 ? `${b.icon} ${b.name} inşa edildi!` : `${b.icon} Seviye ${F.lv[id]}`, '#ffd166', 18, { big: true });
    this.facBusy = 2;
    Save.write(S);
  },

  truckCap() { return 12 + 4 * this.S.facility.lv.garage + 5 * this.S.facility.lv.silo; },
  facLv(id) { return this.S.facility.owned ? this.S.facility.lv[id] : 0; },
  premiumChance() { return 0.035 * this.facLv('qc'); },
  solarRate(lv = this.facLv('solar')) { return 6 * lv * this.totalMult(); },
  // Kalite kontrol: şanslıysa x3
  premium(v, x, y, show) {
    if (Math.random() >= this.premiumChance()) return v;
    this.S.stats.premium++;
    if (show) { FX.text(x, y - 46, '✨ PREMIUM x3', '#b5f2ff', 15); FX.burst(x, y, '#b5f2ff', 10, 160, 3); }
    return v * 3;
  },

  syncTrucks() {
    const n = this.S.facility.owned ? this.S.facility.lv.garage : 0;
    while (this.trucks.length < n) {
      const tr = { kind: 'truck', x: 0, y: 0, vx: 0, vy: 0, angle: 0, spd: 0, steer: 0, load: 0, val: 0, incoming: 0,
        state: 'seek', target: null, retarget: 0, dead: false, ph: Math.random() * 6 };
      this.resetTruck(tr, this.trucks.length);
      this.trucks.push(tr);
      if (this.zone) FX.burst(tr.x, tr.y, '#ff9f1c', 16, 160, 3);
    }
    while (this.trucks.length > n) this.trucks.pop().dead = true;
  },

  resetTruck(tr, j) {
    const [gx, gy] = plotPos(FACILITY.buildings.find(b => b.id === 'garage'));
    tr.x = gx + ((j % 4) - 1.5) * 24; tr.y = gy + 60;
    tr.angle = Math.PI / 2; tr.spd = 0; tr.vx = tr.vy = 0;
    tr.target = null; tr.state = 'seek'; tr.load = 0; tr.val = 0; tr.incoming = 0;
  },

  updateTrucks(dt) {
    if (!this.trucks.length) return;
    const tier = this.S.eqTier, cap = this.truckCap(), max = 240 * (1 + 0.1 * this.facLv('solar'));
    for (const tr of this.trucks) {
      if (tr.target && (tr.target.state !== 0 || tr.target.dead)) tr.target = null;
      let tx, ty;
      if (tr.state === 'seek') {
        tr.retarget -= dt;
        if (!tr.target && tr.retarget <= 0) {
          tr.retarget = 0.4;
          let best = null, bd = Infinity;
          for (const t of this.trash) {
            if (t.state !== 0 || t.dead || t.skipBy === tr || (t.claimed && !t.claimed.dead && t.claimed !== tr && t.claimed.target === t) || TRASH_TYPES[t.type].tier > tier) continue;
            const dd = (t.x - tr.x) ** 2 + (t.y - tr.y) ** 2;
            if (dd < bd) { bd = dd; best = t; }
          }
          if (best) { tr.target = best; best.claimed = tr; tr.chase = 0; }
          else if (tr.load > 0) tr.state = 'return';
        }
        if (tr.target) {
          tr.chase += dt;
          // ulaşılamayan hedefi bırak
          if (tr.chase > 3) { tr.target.skipBy = tr; tr.target.claimed = null; tr.target = null; tr.retarget = 0; }
        }
        if (tr.target) { tx = tr.target.x; ty = tr.target.y; }
        else [tx, ty] = plotPos(FACILITY.buildings.find(b => b.id === 'garage'));
        for (const t of this.trash) {
          if (tr.load + tr.incoming >= cap) break;
          if (t.state === 0 && !t.dead && TRASH_TYPES[t.type].tier <= tier && (t.x - tr.x) ** 2 + (t.y - tr.y) ** 2 < 100 * 100) this.launch(t, tr);
        }
        if (tr.load + tr.incoming >= cap) { tr.state = 'return'; tr.target = null; }
      } else {
        tx = STATION.x; ty = STATION.y;
        if (Math.hypot(tr.x - tx, tr.y - ty) < 95 && tr.incoming === 0) {
          const v = tr.val;
          if (v > 0) {
            this.addMoney(v, true);
            FX.text(tr.x, tr.y - 40, '🚚 +' + money(v), '#ffb703', 18);
            for (let i = 0; i < 6; i++) FX.homing(tr.x, tr.y, STATION, '#ffd23f', 4);
            Sfx.coin(8);
            this.facBusy = 1.5;
          }
          tr.load = 0; tr.val = 0; tr.state = 'seek'; tr.retarget = 0;
        }
      }
      const dx = tx - tr.x, dy = ty - tr.y, d = Math.hypot(dx, dy) || 1;
      const diff = angleDiff(tr.angle, Math.atan2(dy, dx));
      const fx = Math.cos(tr.angle), fy = Math.sin(tr.angle);
      let steer = clamp(diff * 2.5, -1, 1);
      // önündeki engelden (ağaç, şemsiye...) kaçın
      const ax = tr.x + fx * 70, ay = tr.y + fy * 70;
      for (const bl of this.facBlockers.length ? World.blockers.concat(this.facBlockers) : World.blockers) {
        if (Math.hypot(ax - bl.x, ay - bl.y) < bl.r + 32) {
          steer += fx * (bl.y - tr.y) - fy * (bl.x - tr.x) > 0 ? -1.4 : 1.4;
          break;
        }
      }
      tr.steer = clamp(steer, -1, 1);
      let thr;
      // hedefe yaklaşırken ve keskin dönüşlerde yavaşla (hedefin etrafında dönüp durmasın)
      thr = clamp(d / 160, 0.3, 1) * clamp(Math.cos(diff) * 0.7 + 0.3, 0.35, 1);
      tr.spd += (thr * max - tr.spd) * (1 - Math.exp(-dt * 2.5));
      tr.angle += tr.steer * 3 * dt * Math.max(0.6, clamp(Math.abs(tr.spd) / 70, 0, 1)) * (tr.spd < 0 ? -1 : 1);
      tr.vx = Math.cos(tr.angle) * tr.spd; tr.vy = Math.sin(tr.angle) * tr.spd;
      tr.x += tr.vx * dt; tr.y += tr.vy * dt;
      // Otonom kamyonlar engellerden kaçınmaya çalışır ama takılmaz (gerekirse üstünden geçer)
      tr.x = clamp(tr.x, 30, WORLD.w - 30);
      tr.y = clamp(tr.y, Math.max(30, this.zone.spawnTop - 20), WORLD.h - 30);
    }
  },

  ambient(dt) {
    const S = this.S, eq = EQUIPMENT[S.eqTier], p = this.player;
    for (const t of this.trash) {
      if (t.state !== 0) continue;
      const tt = TRASH_TYPES[t.type];
      if (tt.rare && Math.random() < dt * 4) FX.spark(t.x + rand(-12, 12), t.y + rand(-12, 12), tt.color);
      if (tt.lifetime) {
        t.life -= dt;
        if (t.life <= 0) { t.dead = true; FX.burst(t.x, t.y, tt.color, 14, 130, 2.5); FX.text(t.x, t.y - 16, 'kayboldu…', '#cccccc', 12); }
      }
    }
    // tesis bacalarından duman
    const F = S.facility;
    if (F.owned) {
      const busy = this.facBusy > 0 ? 3 : 1;
      if (View3D.active) View3D.busy = busy; // 3D'de duman bacalardan çıkar
      for (const b of FACILITY.buildings) {
        if (View3D.active || !F.lv[b.id] || !['smelter', 'granule', 'press'].includes(b.id)) continue;
        if (Math.random() < dt * 2.5 * busy) {
          const [x, y] = plotPos(b);
          FX.burst(x + 22, y - 40, b.id === 'smelter' ? 'rgba(90,90,90,.45)' : 'rgba(255,255,255,.5)', 1, 12, 14, { life: 1.8, up: 35, drag: 0.6 });
        }
      }
    }
    // vakum çekim çizgileri
    if (eq.pull > 0 && Math.random() < dt * 35) {
      const pr = this.stats.radius * (1 + eq.pull * 0.55);
      const a = Math.random() * TAU;
      const x = p.x + Math.cos(a) * pr, y = p.y + Math.sin(a) * pr;
      FX.parts.push({ x, y, vx: -Math.cos(a) * pr * 1.6, vy: -Math.sin(a) * pr * 1.6, life: 0.5, max: 0.5, color: hexA(eq.color, 0.6), size: 2, kind: 'suck', g: 0, drag: 0 });
    }
  },

  updateCombo(dt) {
    const c = this.combo;
    if (c.count <= 0) return;
    c.timer -= dt;
    if (c.timer <= 0) {
      if (c.count >= 15) FX.text(this.player.x, this.player.y - 60, `Combo bitti: ${c.count}`, '#c7d3dd', 14);
      c.count = 0; c.mult = 1;
    }
  },

  trackIncome(dt) {
    const inc = this.income;
    inc.t += dt;
    if (inc.t >= 1) {
      inc.t -= 1;
      inc.hist.push(inc.acc); inc.droneHist.push(inc.droneAcc);
      inc.acc = 0; inc.droneAcc = 0;
      if (inc.hist.length > 10) { inc.hist.shift(); inc.droneHist.shift(); }
      this.mps = inc.hist.reduce((a, b) => a + b, 0) / inc.hist.length;
      this.S.droneRate = inc.droneHist.reduce((a, b) => a + b, 0) / inc.droneHist.length;
    }
  },

  update(dt) {
    const S = this.S;
    this.time += dt;
    S.stats.playTime += dt;

    // bölge geçiş kararması
    if (this.fadeTarget > this.fade) {
      this.fade = Math.min(1, this.fade + dt * 3.5);
      if (this.fade >= 1 && this.pendingZone >= 0) {
        this.enterZone(this.pendingZone);
        this.pendingZone = -1; this.fadeTarget = 0;
        Save.write(S);
      }
    } else this.fade = Math.max(0, this.fade - dt * 2.5);

    this.updatePlayer(dt);
    Render.updateCamera(dt);
    this.spawn(dt);
    this.collect(dt);
    this.updateDrones(dt);
    this.updateTrucks(dt);
    this.updateCars(dt);
    this.updateNpcs(dt);
    Missions.update(dt);
    Weather.update(dt);
    Home.update(dt);
    Home.updateRing(dt);
    Wear.update();
    Achievements.update(dt);
    const sol = this.solarRate();
    if (sol > 0) {
      this.addMoney(sol * dt, true);
      if (this.msgT.solar <= 0) {
        this.msgT.solar = 3;
        const [sx, sy] = plotPos(FACILITY.buildings.find(b => b.id === 'solar'));
        FX.text(sx, sy - 50, '☀️ +' + money(sol * 3), '#ffe066', 14, { minor: true });
      }
    }
    this.updateFlying(dt);
    this.updateSelling(dt);
    this.updateCombo(dt);
    this.ambient(dt);
    FX.update(dt);
    this.trackIncome(dt);
    if (this.trash.some(t => t.dead)) this.trash = this.trash.filter(t => !t.dead);

    for (const k in this.msgT) this.msgT[k] -= dt;
    this.facBusy = Math.max(0, this.facBusy - dt);
    if (this.skids.length) {
      for (const sk of this.skids) sk.life -= dt;
      if (this.skids[0].life <= 0) this.skids = this.skids.filter(sk => sk.life > 0);
    }
    this.saveT += dt;
    if (this.saveT > SAVE_INTERVAL) { this.saveT = 0; Save.write(S); }
  },
};

'use strict';
/* =========================================================
 *  GÖREVLER — süreli hedefler: "60 sn'de 20 plastik şişe topla" gibi
 * ========================================================= */
const Missions = {
  cur: null,
  cooldown: 3,
  rerollT: 0,
  last: null,

  // Bu bölgede toplanabilen sıradan bir çöpün ortalama değeri
  avgValue() {
    const G = Game, pool = G.zone.pool;
    let tw = 0, tv = 0;
    for (const k in pool) {
      const tt = TRASH_TYPES[k];
      if (tt.rare || tt.tier > G.S.eqTier) continue;
      tw += pool[k]; tv += pool[k] * tt.value * G.facMult[k];
    }
    return (tw ? tv / tw : 1) * G.totalMult();
  },

  generate() {
    const G = Game, cap = G.stats.capacity, avg = this.avgValue(), pool = G.zone.pool;
    const opts = [];

    const cands = Object.keys(pool).filter(k => !TRASH_TYPES[k].rare && TRASH_TYPES[k].tier <= G.S.eqTier);
    if (cands.length) {
      const sub = {};
      for (const k of cands) sub[k] = pool[k];
      const type = weightedPick(sub);
      const share = pool[type] / cands.reduce((a, k) => a + pool[k], 0);
      const n = Math.round(clamp((cap * 0.6 * share) / 0.4, 6, 60));
      opts.push({ kind: 'type', type, target: n, time: 90, work: (n / share) * 0.6, text: `${n} ${TRASH_TYPES[type].name} topla` });
    }
    const na = Math.round(clamp(cap * 1.3, 15, 250));
    opts.push({ kind: 'any', target: na, time: 60, work: na, text: `${na} çöp topla` });
    const ct = cap >= 60 ? 80 : cap >= 35 ? 40 : cap >= 20 ? 25 : 15;
    opts.push({ kind: 'combo', target: ct, time: 60, work: ct * 1.2, text: `${ct}'lik combo yap` });
    const sv = Math.max(10, Math.round(cap * 0.8 * avg));
    opts.push({ kind: 'sale', target: sv, time: 120, work: cap * 0.8, text: `Tek satışta ${money(sv)} kazan` });
    opts.push({ kind: 'rare', target: 1, time: 150, work: 30, text: 'Parlayan nadir bir çöp topla ✨' });
    if (G.isVehicle()) opts.push({ kind: 'drift', target: 5, time: 60, work: 30, text: 'Toplam 5 saniye drift yap' });
    if (World.pads.length) opts.push({ kind: 'boost', target: 3, time: 75, work: 25, text: '3 kez turbo pedinden geç' });

    const pickFrom = opts.filter(o => o.kind !== this.last);
    const m = pickFrom[Math.floor(Math.random() * pickFrom.length)];
    m.progress = 0;
    m.timeLeft = m.time;
    m.reward = Math.max(25, avg * m.work * MISSION_REWARD);
    this.cur = m;
    this.last = m.kind;
  },

  update(dt) {
    this.rerollT = Math.max(0, this.rerollT - dt);
    if (!this.cur) {
      this.cooldown -= dt;
      if (this.cooldown <= 0) this.generate();
      return;
    }
    this.cur.timeLeft -= dt;
    if (this.cur.timeLeft <= 0) this.fail();
  },

  add(kind, amt = 1, type) {
    const m = this.cur;
    if (!m || m.kind !== kind) return;
    if (kind === 'type' && type !== m.type) return;
    m.progress = Math.min(m.target, m.progress + amt);
    if (m.progress >= m.target) this.complete();
  },
  onSale(total) {
    const m = this.cur;
    if (!m || m.kind !== 'sale') return;
    m.progress = Math.max(m.progress, total);
    if (total >= m.target) this.complete();
  },
  onCombo(count) {
    const m = this.cur;
    if (!m || m.kind !== 'combo') return;
    m.progress = Math.max(m.progress, count);
    if (count >= m.target) this.complete();
  },

  complete() {
    const m = this.cur, p = Game.player;
    this.cur = null;
    this.cooldown = MISSION_COOLDOWN;
    Game.addMoney(m.reward);
    Game.S.stats.missions++;
    Sfx.fanfare();
    FX.shake(0.35);
    FX.burst(p.x, p.y, '#ffd166', 20, 320, 4, { g: 400, up: 150, life: 1.2 });
    FX.burst(p.x, p.y, '#ff4fa3', 20, 320, 4, { g: 400, up: 150, life: 1.2 });
    FX.burst(p.x, p.y, '#4cc9f0', 20, 320, 4, { g: 400, up: 150, life: 1.2 });
    FX.text(p.x, p.y - 80, '🎯 GÖREV TAMAM! +' + money(m.reward), '#ffd166', 24, { big: true });
    UI.toast('🎯 Görev tamamlandı!', `${m.text} · ödül ${money(m.reward)}`);
    UI.moneyBump();
  },

  fail() {
    const p = Game.player;
    this.cur = null;
    this.cooldown = MISSION_COOLDOWN;
    FX.text(p.x, p.y - 70, '⏱ Görev süresi doldu', '#ff8fa3', 16);
    Sfx.error();
  },

  reroll() {
    if (this.rerollT > 0) return;
    this.rerollT = 10;
    this.generate();
    Sfx.click();
  },

  progressText() {
    const m = this.cur;
    if (m.kind === 'sale') return `${money(m.progress)} / ${money(m.target)}`;
    if (m.kind === 'drift') return `${m.progress.toFixed(1)} / ${m.target} sn`;
    return `${Math.floor(m.progress)} / ${m.target}`;
  },
};

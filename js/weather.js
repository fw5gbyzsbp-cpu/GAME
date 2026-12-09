'use strict';
/* =========================================================
 *  HAVA DURUMU — gün/gece döngüsü, yağmur, şimşek, farlar
 *  Gece: ekran kararır, ışıklar (far, istasyon, tesis) aydınlatır,
 *        nadir çöpler artar, çöpler %25 daha değerli.
 *  Yağmur: yol kayar (daha çok drift), çöpler daha hızlı doğar.
 * ========================================================= */
const Weather = {
  rain: 0, rainTarget: 0, rainLeft: 0, nextRain: 45,
  dark: 0, flash: 0, thunderT: 12,
  drops: [], splashes: [],
  lc: null, lctx: null,

  get clock() { return Game.S.clock; },
  set clock(v) { Game.S.clock = v; },

  // 0..1 gecelik: 0.58-0.68 akşam, 0.68-0.95 gece, 0.95-1.03 şafak
  nightLevel(f = this.clock) {
    if (f < 0.03) f += 1;            // şafak gece yarısını aşar
    if (f < 0.58) return 0;
    if (f < 0.68) return (f - 0.58) / 0.1;
    if (f < 0.95) return 1;
    return clamp(1 - (f - 0.95) / 0.08, 0, 1);
  },
  hour() { return (5 + this.clock * 24) % 24; },
  isNight() { return this.dark > 0.4; },

  grip() { return 1 - (1 - WEATHER.rainGrip) * this.rain; },
  spawnMult() { return 1 + (WEATHER.rainSpawn - 1) * this.rain; },
  valueMult() { return 1 + (WEATHER.nightValue - 1) * clamp(this.dark / WEATHER.nightDark, 0, 1); },
  pool(base) {
    const n = clamp(this.dark / WEATHER.nightDark, 0, 1);
    if (n <= 0) return base;
    const out = {};
    for (const k in base) out[k] = TRASH_TYPES[k].rare ? base[k] * (1 + (WEATHER.nightRare - 1) * n) : base[k];
    return out;
  },

  label() {
    const h = this.hour(), hh = String(Math.floor(h)).padStart(2, '0'), mm = String(Math.floor((h % 1) * 6) * 10).padStart(2, '0');
    const night = this.isNight();
    const sky = this.rain > 0.5 ? (this.flash > 0 ? '⛈️' : '🌧️') : night ? '🌙' : (h > 17.5 && h < 20.5) ? '🌇' : (h < 7.5) ? '🌅' : '☀️';
    const fx = [];
    if (this.rain > 0.3) fx.push(`💧 Kaygan yol · çöp +%${Math.round((this.spawnMult() - 1) * 100)}`);
    if (night) fx.push(`✨ Nadir x${WEATHER.nightRare} · değer +%${Math.round((this.valueMult() - 1) * 100)}`);
    return { head: `${sky} ${hh}:${mm}`, state: this.rain > 0.5 ? 'Yağmurlu' : night ? 'Gece' : 'Açık', fx: fx.join('<br>') };
  },

  update(dt) {
    this.clock = (this.clock + dt / WEATHER.dayLen) % 1;
    const nl = this.nightLevel();
    this.dark = nl * WEATHER.nightDark;

    // yağmur zamanlaması
    if (this.rainTarget > 0) {
      this.rainLeft -= dt;
      if (this.rainLeft <= 0) {
        this.rainTarget = 0;
        this.nextRain = rand(WEATHER.rainEvery[0], WEATHER.rainEvery[1]);
        UI.toast('🌤️ Yağmur dindi', 'Yollar kuruyor');
      }
    } else {
      this.nextRain -= dt;
      if (this.nextRain <= 0) {
        this.rainTarget = Math.random() < 0.35 ? 1 : 0.7;
        this.rainLeft = rand(WEATHER.rainDur[0], WEATHER.rainDur[1]);
        UI.toast(this.rainTarget >= 1 ? '⛈️ Fırtına geliyor!' : '🌧️ Yağmur başladı!', 'Yol kaygan (drift!) · sel çöpleri sürüklüyor: daha çok çöp');
      }
    }
    this.rain += (this.rainTarget - this.rain) * (1 - Math.exp(-dt * 0.5));
    if (this.rain < 0.003) this.rain = 0;
    Sfx.rain(this.rain);

    // şimşek (sadece fırtınada)
    this.flash = Math.max(0, this.flash - dt * 2.2);
    if (this.rain > 0.85) {
      this.thunderT -= dt;
      if (this.thunderT <= 0) {
        this.thunderT = rand(9, 22);
        this.flash = 1;
        Sfx.thunder(rand(0.2, 1.1));
        FX.shake(0.25);
      }
    }

    // ekran uzayında yağmur damlaları
    const want = Math.floor(320 * this.rain), W = Render.w, H = Render.h;
    while (this.drops.length < want) this.drops.push({ x: rand(-60, W + 60), y: rand(-H, H), s: rand(650, 950), l: rand(12, 22) });
    if (this.drops.length > want) this.drops.length = want;
    for (const d of this.drops) {
      d.y += d.s * dt; d.x -= d.s * 0.18 * dt;
      if (d.y > H) {
        if (Math.random() < 0.3) this.splashes.push({ x: d.x, y: rand(0, H), t: 0 });
        d.y = rand(-80, -10); d.x = rand(-60, W + 120);
      }
    }
    for (const s of this.splashes) s.t += dt;
    if (this.splashes.length) this.splashes = this.splashes.filter(s => s.t < 0.35);
  },

  /* ---------- çizim (ekran uzayında, dünya çizildikten sonra) ---------- */
  draw(ctx) {
    const R = Render, W = R.w, H = R.h, G = Game;
    // yağmur tonu
    const is3d = View3D.active;
    const inside = Home.inside;
    if (this.rain > 0 && !is3d && !inside) {
      ctx.fillStyle = `rgba(30,50,80,${0.22 * this.rain})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.dark > 0.01 && !is3d) this.drawNight(ctx, W, H, G);
    if (this.rain > 0 && !inside) {
      ctx.strokeStyle = `rgba(180,210,255,${0.35 + 0.2 * this.rain})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (const d of this.drops) { ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - d.l * 0.18, d.y + d.l); }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(200,225,255,.45)';
      for (const s of this.splashes) {
        const k = s.t / 0.35;
        ctx.globalAlpha = 1 - k;
        ctx.beginPath(); ctx.ellipse(s.x, s.y, 2 + k * 9, 1 + k * 3, 0, 0, TAU); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(230,240,255,${this.flash * this.flash * (inside ? 0.15 : 0.55)})`;
      ctx.fillRect(0, 0, W, H);
    }
  },

  // Karanlık katman + ışıklar ("destination-out" ile delinir)
  drawNight(ctx, W, H, G) {
    const RES = 0.5, R = Render;
    if (!this.lc) { this.lc = document.createElement('canvas'); this.lctx = this.lc.getContext('2d'); }
    const lw = Math.ceil(W * RES), lh = Math.ceil(H * RES);
    if (this.lc.width !== lw || this.lc.height !== lh) { this.lc.width = lw; this.lc.height = lh; }
    const c = this.lctx, sc = R.scale;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, lw, lh);
    c.fillStyle = `rgba(6,10,32,${this.dark})`;
    c.fillRect(0, 0, lw, lh);
    c.setTransform(RES, 0, 0, RES, 0, 0);
    c.globalCompositeOperation = 'destination-out';

    const light = (wx, wy, r, a = 1) => {
      const [x, y] = R.worldToScreen(wx, wy), rr = r * sc;
      if (x < -rr || y < -rr || x > W + rr || y > H + rr) return;
      const g = c.createRadialGradient(x, y, 0, x, y, rr);
      g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(0.55, `rgba(0,0,0,${a * 0.6})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, rr, 0, TAU); c.fill();
    };
    const cone = (wx, wy, ang, len, spread, a = 1) => {
      const [x, y] = R.worldToScreen(wx, wy), L = len * sc;
      if (x < -L || y < -L || x > W + L || y > H + L) return;
      const g = c.createRadialGradient(x, y, 0, x, y, L);
      g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(0.6, `rgba(0,0,0,${a * 0.7})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(x, y); c.arc(x, y, L, ang - spread, ang + spread); c.closePath(); c.fill();
    };

    const p = G.player;
    if (G.isVehicle()) {
      const fx = Math.cos(p.angle), fy = Math.sin(p.angle);
      cone(p.x + fx * 50, p.y + fy * 50, p.angle, 420, 0.42);
      light(p.x, p.y, 120, 0.9);
    } else {
      light(p.x, p.y, G.stats.radius + 110, 1);
    }
    light(STATION.x, STATION.y, 260, 1);
    if (G.S.facility.owned) {
      for (const b of FACILITY.buildings) if (G.S.facility.lv[b.id] > 0) { const [bx, by] = plotPos(b); light(bx, by, 130, 0.85); }
    }
    for (const car of G.cars) {
      const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
      cone(car.x + fx * 22, car.y + fy * 22, car.angle, 200, 0.35, 0.8);
    }
    for (const tr of G.trucks) { cone(tr.x + Math.cos(tr.angle) * 40, tr.y + Math.sin(tr.angle) * 40, tr.angle, 260, 0.4, 0.8); }
    for (const d of G.drones) light(d.x, d.y, 55, 0.7);
    for (const t of G.trash) if (TRASH_TYPES[t.type].rare && t.state === 0) light(t.x, t.y, 70, 0.9);

    c.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.lc, 0, 0, W, H);

    // farların sıcak rengi
    if (G.isVehicle()) {
      const [x, y] = R.worldToScreen(p.x + Math.cos(p.angle) * 50, p.y + Math.sin(p.angle) * 50), L = 380 * sc;
      const g = ctx.createRadialGradient(x, y, 0, x, y, L);
      const a = 0.18 * (this.dark / WEATHER.nightDark);
      g.addColorStop(0, `rgba(255,240,180,${a})`); g.addColorStop(1, 'rgba(255,240,180,0)');
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, L, p.angle - 0.4, p.angle + 0.4); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  },
};

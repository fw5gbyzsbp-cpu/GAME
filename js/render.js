'use strict';
/* =========================================================
 *  ÇİZİM — kamera, oyuncu, çöpler, robotlar, istasyon, mini harita
 * ========================================================= */
const Render = {
  canvas: null, ctx: null, dpr: 1, w: 0, h: 0, scale: 1,
  cam: { x: 0, y: 0 }, viewW: 0, viewH: 0,

  init(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());
  },

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth; this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = this.w + 'px';
    this.canvas.style.height = this.h + 'px';
    this.scale = clamp(Math.min(this.w, this.h) / 820, 0.55, 1.25);
    this.viewW = this.w / this.scale; this.viewH = this.h / this.scale;
  },

  screenToWorld(sx, sy) { if (View3D.active) return View3D.pick(sx, sy); return [sx / this.scale + this.cam.x, sy / this.scale + this.cam.y]; },
  worldToScreen(x, y) { return [(x - this.cam.x) * this.scale, (y - this.cam.y) * this.scale]; },

  updateCamera(dt, snap = false) {
    const p = Game.player, m = 90;
    const fit = (target, view, size) => (view > size + 2 * m ? (size - view) / 2 : clamp(target, -m, size - view + m));
    const lead = Game.isVehicle() ? 0.45 : 0.12; // araçta kamera ileriye bakar
    const tx = fit(p.x + p.vx * lead - this.viewW / 2, this.viewW, WORLD.w);
    const ty = fit(p.y + p.vy * lead - this.viewH / 2, this.viewH, WORLD.h);
    if (snap) { this.cam.x = tx; this.cam.y = ty; return; }
    const k = 1 - Math.exp(-dt * 7);
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;
  },

  draw() {
    const ctx = this.ctx, G = Game, t = G.time;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (View3D.active) {
      View3D.render();
      ctx.clearRect(0, 0, this.w, this.h);
      FX.draw3D(ctx, (x, h, y) => View3D.project(x, h, y));
      Weather.draw(ctx);
      this.drawMinimap(ctx);
      if (G.fade > 0) { ctx.fillStyle = `rgba(8,12,16,${G.fade})`; ctx.fillRect(0, 0, this.w, this.h); }
      this.drawSleep(ctx);
      return;
    }
    if (View3D.ok && View3D.canvas.style.display !== 'none') View3D.canvas.style.display = 'none';
    ctx.fillStyle = G.zone.edge;
    ctx.fillRect(0, 0, this.w, this.h);

    const [ox, oy] = FX.offset();
    ctx.save();
    ctx.scale(this.scale, this.scale);
    ctx.translate(-this.cam.x + ox, -this.cam.y + oy);
    const vx = this.cam.x, vy = this.cam.y, vw = this.viewW, vh = this.viewH;

    World.drawGround(ctx, vx, vy, vw, vh, t);
    this.drawSkids(ctx);
    this.drawFacility(ctx, t);
    this.drawHome(ctx);
    this.drawStation(ctx, t);
    this.drawTrash(ctx, t, vx, vy, vw, vh, false);
    this.drawCars(ctx, t);
    this.drawNpcs(ctx, t, vx, vy, vw, vh);
    this.drawRing(ctx, t);
    this.drawTrucks(ctx, t);
    this.drawDrones(ctx, t);
    this.drawPlayer(ctx, t);
    this.drawTrash(ctx, t, vx, vy, vw, vh, true);
    FX.draw(ctx);
    ctx.restore();

    Weather.draw(ctx);
    this.drawStationArrow(ctx, t);
    this.drawMinimap(ctx);
    if (G.fade > 0) {
      ctx.fillStyle = `rgba(8,12,16,${G.fade})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }
    this.drawSleep(ctx);
  },

  // 2D: evin üstten görünüşü
  drawHome(ctx) {
    const h = Home.pos(), T = Home.tier(), W = T.W, D = T.D, cz = 85 - D / 2;
    const roofs = ['#8a8f87', '#9b2226', '#8d2f23', '#3d405b'], roofs2 = ['#7a7f78', '#861f22', '#7a271d', '#33354d'];
    ctx.save(); ctx.translate(h.x, h.y + cz);
    ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(-W / 2 + 7, -D / 2 + 7, W, D);
    ctx.fillStyle = roofs[Game.S.home | 0]; ctx.fillRect(-W / 2 - 7, -D / 2 - 7, W + 14, D / 2 + 7);
    ctx.fillStyle = roofs2[Game.S.home | 0]; ctx.fillRect(-W / 2 - 7, 0, W + 14, D / 2 + 7);
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 2;
    for (let y = -D / 2 + 5; y < D / 2 + 4; y += 14) { ctx.beginPath(); ctx.moveTo(-W / 2 - 7, y); ctx.lineTo(W / 2 + 7, y); ctx.stroke(); }
    ctx.fillStyle = '#d9c9a3'; ctx.fillRect(-20, D / 2 + 9, 40, 40);
    ctx.font = '900 20px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tx = `${T.icon} ${T.name.toUpperCase()}`;
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.strokeText(tx, 0, 0); ctx.fillStyle = '#fff'; ctx.fillText(tx, 0, 0);
    ctx.restore();
    // market
    const m = marketPos(), MW = MARKET.W, MD = MARKET.D;
    ctx.save(); ctx.translate(m.x, m.y);
    ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(-MW / 2 + 7, -MD / 2 + 7, MW, MD);
    ctx.fillStyle = '#d8dee4'; ctx.fillRect(-MW / 2, -MD / 2, MW, MD);
    ctx.fillStyle = '#b5654a'; ctx.fillRect(-MW / 2, -MD / 2, MW, 10); ctx.fillRect(-MW / 2, MD / 2 - 10, MW, 10);
    for (let k = 0; k < 8; k++) { ctx.fillStyle = k % 2 ? '#ffffff' : '#2a9d8f'; ctx.fillRect(-MW / 2 + 10 + k * (MW - 20) / 8, MD / 2, (MW - 20) / 8, 26); }
    ctx.font = '900 24px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.strokeText('🛒 MARKET', 0, 0); ctx.fillStyle = '#fff'; ctx.fillText('🛒 MARKET', 0, 0);
    ctx.restore();
    // emlak ofisi
    { const e = emlakPos(), EW = EMLAK.W, ED = EMLAK.D;
      ctx.save(); ctx.translate(e.x, e.y);
      ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(-EW / 2 + 7, -ED / 2 + 7, EW, ED);
      ctx.fillStyle = '#e9ecef'; ctx.fillRect(-EW / 2, -ED / 2, EW, ED);
      ctx.fillStyle = '#1d3557'; ctx.fillRect(-EW / 2, ED / 2 - 12, EW, 12);
      ctx.font = '900 20px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.strokeText('🏢 EMLAK', 0, 0); ctx.fillStyle = '#fff'; ctx.fillText('🏢 EMLAK', 0, 0);
      ctx.restore(); }
  },

  drawSleep(ctx) {
    const a = Home.sleepDark();
    if (a <= 0) return;
    ctx.fillStyle = `rgba(5,8,20,${a})`; ctx.fillRect(0, 0, this.w, this.h);
    ctx.globalAlpha = a;
    ctx.font = '900 46px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#b8c4ff';
    ctx.fillText('Z z z…', this.w / 2 + Math.sin(Game.time * 2) * 10, this.h / 2 - 20);
    ctx.font = '700 18px "Segoe UI", system-ui, sans-serif'; ctx.fillStyle = '#e0e6ff';
    ctx.fillText('Sabah oluyor…', this.w / 2, this.h / 2 + 26);
    ctx.globalAlpha = 1;
  },

  /* ---------- Çöpler ---------- */
  drawTrash(ctx, time, vx, vy, vw, vh, flying) {
    const x0 = vx - 40, y0 = vy - 40, x1 = vx + vw + 40, y1 = vy + vh + 40;
    for (const tr of Game.trash) {
      if ((tr.state === 1) !== flying || tr.dead) continue;
      if (tr.x < x0 || tr.x > x1 || tr.y < y0 || tr.y > y1) continue;
      const tt = TRASH_TYPES[tr.type], spr = Sprites.cache[tr.type];
      const age = time - tr.born;
      if (age < 0) continue;
      let sc = age < 0.4 ? Math.max(0.01, easeOutBack(age / 0.4)) : 1;
      if (flying) sc *= tr.fsc;
      let y = tr.y;
      if (tt.rare && !flying) y += Math.sin(time * 3 + tr.wob * 10) * 2.5;

      let alpha = 1;
      if (tt.lifetime && tr.life < 5 && !flying) alpha = Math.sin(time * 18) > 0 ? 1 : 0.35;
      ctx.globalAlpha = alpha;

      if (tt.rare && !flying) {
        const pulse = 1 + 0.18 * Math.sin(time * 5 + tr.wob * 10);
        const R = tt.size * 3.3 * pulse;
        ctx.drawImage(Sprites.glow[tt.glow], tr.x - R, y - R, R * 2, R * 2);
      }
      if (!flying) {
        const s = tt.size * 1.5 * sc;
        ctx.drawImage(Sprites.shadow, tr.x - s, tr.y - s * 0.35 + 5, s * 2, s * 0.9);
      }
      const shakeRot = tr.prog > 0 && !flying ? Math.sin(time * 45 + tr.wob * 9) * 0.18 * tr.prog : 0;
      const half = (spr.box / 2) * sc;
      ctx.save();
      ctx.translate(tr.x, y);
      ctx.rotate(tr.rot + shakeRot);
      ctx.drawImage(spr.c, -half, -half, half * 2, half * 2);
      ctx.restore();

      if (!flying && tr.prog > 0.02) {
        const r = tt.size + 6;
        ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 5;
        circle(ctx, tr.x, y, r); ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(tr.x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, tr.prog)); ctx.stroke();
      }
      if (tr.locked && !flying) this.drawLock(ctx, tr.x, y - tt.size - 12);
      ctx.globalAlpha = 1;
    }
  },

  drawLock(ctx, x, y) {
    ctx.fillStyle = 'rgba(15,22,30,.85)';
    circle(ctx, x, y, 10); ctx.fill();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y - 2, 3.5, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#ffd166'; ctx.fillRect(x - 5, y - 2, 10, 7);
  },

  /* ---------- İstasyon ---------- */
  drawStation(ctx, t) {
    const s = STATION, G = Game;
    const selling = G.sell.active;
    ctx.save();
    ctx.translate(s.x, s.y);
    // satış alanı
    ctx.fillStyle = selling ? 'rgba(124,255,155,.16)' : 'rgba(255,255,255,.07)';
    circle(ctx, 0, 0, s.r); ctx.fill();
    ctx.setLineDash([14, 10]);
    ctx.lineDashOffset = -t * (selling ? 80 : 25);
    ctx.strokeStyle = selling ? '#7cff9b' : 'rgba(255,255,255,.55)';
    ctx.lineWidth = selling ? 4 : 3;
    circle(ctx, 0, 0, s.r + (selling ? Math.sin(t * 12) * 3 : 0)); ctx.stroke();
    ctx.setLineDash([]);

    // bina
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    roundRectPath(ctx, -50, -38, 112, 90, 16); ctx.fill();
    roundRectPath(ctx, -56, -46, 112, 90, 16);
    ctx.fillStyle = '#2d6a4f'; ctx.fill();
    ctx.strokeStyle = '#1b4332'; ctx.lineWidth = 3; ctx.stroke();
    roundRectPath(ctx, -56, -46, 112, 22, 12);
    ctx.fillStyle = '#40916c'; ctx.fill();
    const bounce = selling ? 1 + Math.sin(t * 20) * 0.06 : 1;
    ctx.save(); ctx.translate(0, 6); ctx.scale(bounce, bounce); ctx.rotate(t * (selling ? 3 : 0.6));
    this.drawRecycle(ctx, 22, '#ffffff');
    ctx.restore();

    // kutular
    const bins = ['#3a86ff', '#ffbe0b', '#38b000'];
    bins.forEach((c, i) => {
      const bx = -40 + i * 30, by = 54;
      roundRectPath(ctx, bx - 11, by - 4, 22, 24, 4); ctx.fillStyle = c; ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(bx - 11, by - 4, 22, 5);
    });
    ctx.fillStyle = 'rgba(15,22,30,.85)';
    roundRectPath(ctx, -62, -76, 124, 22, 8); ctx.fill();
    ctx.fillStyle = '#b7f59a';
    ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('GERİ DÖNÜŞÜM', 0, -65);
    ctx.restore();
  },

  drawRecycle(ctx, r, color) {
    ctx.strokeStyle = color; ctx.fillStyle = color;
    ctx.lineWidth = r * 0.28; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a0 = (i * TAU) / 3 - Math.PI / 2 + 0.3, a1 = a0 + TAU / 3 - 0.75;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.75, a0, a1); ctx.stroke();
      const ex = Math.cos(a1) * r * 0.75, ey = Math.sin(a1) * r * 0.75;
      const ta = a1 + Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(ex + Math.cos(ta) * r * 0.35, ey + Math.sin(ta) * r * 0.35);
      ctx.lineTo(ex + Math.cos(a1) * r * 0.28, ey + Math.sin(a1) * r * 0.28);
      ctx.lineTo(ex - Math.cos(a1) * r * 0.28, ey - Math.sin(a1) * r * 0.28);
      ctx.closePath(); ctx.fill();
    }
    ctx.lineCap = 'butt';
  },

  /* ---------- Mahalle sakinleri (2D) ---------- */
  drawNpcs(ctx, t, vx, vy, vw, vh) {
    for (const n of Game.npcs) {
      if (n.x < vx - 40 || n.x > vx + vw + 40 || n.y < vy - 60 || n.y > vy + vh + 40) continue;
      const sc = n.kid ? 0.75 : 0.9, step = n.moving ? Math.sin(n.step) : 0;
      ctx.save(); ctx.translate(n.x, n.y);
      ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(3, 10 * sc, 14 * sc, 8 * sc, 0, 0, TAU); ctx.fill();
      if (n.flag > 0) {
        const b = Math.sin(t * 8) * 3;
        ctx.fillStyle = '#ff5d73'; circle(ctx, 0, -34 + b, 9); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', 0, -33 + b);
      }
      ctx.rotate(n.angle); ctx.scale(sc, sc);
      ctx.fillStyle = n.pants;
      circle(ctx, -1 + step * 5, -6, 4); ctx.fill(); circle(ctx, -1 - step * 5, 6, 4); ctx.fill();
      circle(ctx, 0, 0, 11); ctx.fillStyle = n.shirt; ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1.5; ctx.stroke();
      if (n.throwT > 0) { ctx.strokeStyle = n.skin; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(-14, 14); ctx.stroke(); ctx.lineCap = 'butt'; }
      circle(ctx, 1, 0, 6.5); ctx.fillStyle = n.skin; ctx.fill();
      ctx.fillStyle = n.hair; ctx.beginPath(); ctx.arc(0, 0, 6.8, Math.PI / 2, -Math.PI / 2, true); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  },

  /* ---------- Toplama alanı ---------- */
  drawRing(ctx, t) {
    const G = Game, p = G.player, eq = EQUIPMENT[G.S.eqTier], r = G.stats.reach;
    const full = G.S.bagCount >= G.stats.capacity;
    const col = full ? '#ff5d73' : eq.color;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = hexA(col, full ? 0.1 : 0.07);
    circle(ctx, 0, 0, r); ctx.fill();
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -t * 30;
    ctx.strokeStyle = hexA(col, 0.6); ctx.lineWidth = 2.5;
    circle(ctx, 0, 0, r); ctx.stroke();
    if (eq.pull > 0) {
      const pr = r * (1 + eq.pull * 0.55);
      ctx.setLineDash([4, 12]);
      ctx.lineDashOffset = t * 40;
      ctx.strokeStyle = hexA(col, 0.25); ctx.lineWidth = 1.5;
      circle(ctx, 0, 0, pr); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = hexA(col, 0.22); ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        const a = -t * 4 + (i * TAU) / 4;
        ctx.beginPath(); ctx.arc(0, 0, r * 0.7, a, a + 0.7); ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    ctx.restore();
  },

  /* ---------- Oyuncu ---------- */
  drawPlayer(ctx, t) {
    const G = Game, p = G.player, eq = EQUIPMENT[G.S.eqTier];
    const fill = clamp(G.S.bagCount / G.stats.capacity, 0, 1);
    ctx.save();
    ctx.translate(p.x, p.y);
    if (eq.vehicle) {
      ctx.rotate(p.angle);
      ctx.fillStyle = 'rgba(0,0,0,.25)';
      roundRectPath(ctx, -52, -20, eq.kind === 'mega' ? 120 : 100, 46, 12); ctx.fill();
      this.drawTruck(ctx, t, {
        mega: eq.kind === 'mega', body: G.truckBody(eq.kind === 'mega'),
        fill, steer: p.steer, ph: 0, driver: true,
      });
      ctx.restore();
      return;
    }
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.beginPath(); ctx.ellipse(3, 12, eq.kind === 'tongs' ? 18 : 30, 10, 0, 0, TAU); ctx.fill();
    const air = p.z || 0;
    if (air > 0) { ctx.translate(0, -air * 0.55); ctx.scale(1 + air / 400, 1 + air / 400); }
    ctx.rotate(p.angle);
    const step = p.moving ? Math.sin(p.step) : 0;

    if (eq.kind === 'vacuum') {
      roundRectPath(ctx, -26, -10, 14, 20, 5); ctx.fillStyle = '#4361ee'; ctx.fill();
      ctx.strokeStyle = '#2b3fb0'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#9bb1ff'; ctx.fillRect(-23, -6, 3, 12);
      ctx.strokeStyle = '#2b2d42'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(-18, 9); ctx.quadraticCurveTo(10, 24, 44, 8); ctx.stroke();
    }
    // ayaklar
    ctx.fillStyle = '#264653';
    circle(ctx, -1 + step * 5, -7, 4.5); ctx.fill();
    circle(ctx, -1 - step * 5, 7, 4.5); ctx.fill();

    if (eq.kind === 'cart' || eq.kind === 'vacuum') this.drawCart(ctx, t, fill, eq.kind === 'vacuum');

    // gövde
    circle(ctx, 0, 0, 13); ctx.fillStyle = '#ff9f1c'; ctx.fill();
    ctx.strokeStyle = '#d97706'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(-3, -12.5, 4, 25);
    if (eq.kind === 'tongs') {
      ctx.strokeStyle = '#adb5bd'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(6, 9); ctx.lineTo(30, 9); ctx.stroke();
      const open = G.collectLevel > 0.01 || Math.sin(t * 10) > 0.9 ? 3 : 1.5;
      ctx.beginPath(); ctx.moveTo(30, 9); ctx.lineTo(36, 9 - open); ctx.moveTo(30, 9); ctx.lineTo(36, 9 + open); ctx.stroke();
      ctx.fillStyle = '#e63946'; ctx.fillRect(6, 7, 7, 4);
    } else {
      // kollar arabayı itiyor
      ctx.strokeStyle = '#ff9f1c'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(4, -9); ctx.lineTo(13, -8); ctx.moveTo(4, 9); ctx.lineTo(13, 8); ctx.stroke();
      ctx.lineCap = 'butt';
    }
    // kafa
    circle(ctx, 1, 0, 7.5); ctx.fillStyle = '#f4c58f'; ctx.fill();
    ctx.fillStyle = '#2a9d8f';
    ctx.beginPath(); ctx.arc(0, 0, 7.8, Math.PI / 2, -Math.PI / 2, true); ctx.closePath(); ctx.fill();
    roundRectPath(ctx, 4, -5, 7, 10, 3); ctx.fill();
    ctx.restore();
  },

  // Tekerlekli çöp konteyneri (el arabası)
  drawCart(ctx, t, fill, vac) {
    ctx.strokeStyle = '#495057'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(12, -9); ctx.lineTo(18, -9); ctx.moveTo(12, 9); ctx.lineTo(18, 9); ctx.stroke();
    ctx.fillStyle = '#111';
    ctx.fillRect(20, -17, 9, 4); ctx.fillRect(20, 13, 9, 4); ctx.fillRect(34, -17, 6, 4); ctx.fillRect(34, 13, 6, 4);
    roundRectPath(ctx, 17, -14, 26, 28, 4);
    ctx.fillStyle = '#2d6a4f'; ctx.fill();
    ctx.strokeStyle = '#1b4332'; ctx.lineWidth = 2; ctx.stroke();
    // içindeki çöpler
    const n = Math.round(fill * 9);
    const cols = ['#8cd0ff', '#f4f1e6', '#ff4d5e', '#c99a63', '#3fbf73'];
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = cols[i % cols.length];
      ctx.fillRect(21 + (i % 3) * 6.5, -10 + Math.floor(i / 3) * 6.5, 5, 5);
    }
    ctx.fillStyle = '#40916c';
    roundRectPath(ctx, 17, -14, 5, 28, 2); ctx.fill();
    ctx.save(); ctx.translate(31, 0); this.drawRecycle(ctx, 5, 'rgba(255,255,255,.35)'); ctx.restore();
    if (vac) {
      ctx.fillStyle = '#2b2d42'; roundRectPath(ctx, 42, -4, 10, 14, 3); ctx.fill();
      ctx.fillStyle = hexA('#4cc9f0', 0.5 + 0.5 * Math.sin(t * 20)); ctx.fillRect(50, -2, 3, 10);
    }
  },

  // Çöp kamyonu: +x yönüne bakar
  drawTruck(ctx, t, o) {
    ctx.save();
    if (o.scale) ctx.scale(o.scale, o.scale);
    const steerA = (o.steer || 0) * 0.45;
    ctx.fillStyle = '#1d1f22';
    for (const [x, y] of [[-30, -19], [-30, 19], [-10, -19], [-10, 19]]) { roundRectPath(ctx, x - 7, y - 3.5, 14, 7, 2); ctx.fill(); }
    for (const y of [-19, 19]) { ctx.save(); ctx.translate(24, y); ctx.rotate(steerA); roundRectPath(ctx, -7, -3.5, 14, 7, 2); ctx.fill(); ctx.restore(); }
    // sıkıştırma kasası
    roundRectPath(ctx, -42, -18, 54, 36, 6);
    ctx.fillStyle = o.body; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,.15)'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = -34; x <= 6; x += 8) { ctx.moveTo(x, -18); ctx.lineTo(x, 18); }
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(-42, -3, 54, 6);
    ctx.fillStyle = 'rgba(0,0,0,.25)'; circle(ctx, -16, 0, 9); ctx.fill();
    ctx.save(); ctx.translate(-16, 0); ctx.rotate(o.ph ? 0 : t * 0.8); this.drawRecycle(ctx, 8, '#ffffff'); ctx.restore();
    // arka hazne
    roundRectPath(ctx, -53, -16, 13, 32, 3); ctx.fillStyle = '#2b2d42'; ctx.fill();
    const n = Math.round(clamp(o.fill || 0, 0, 1) * 8);
    const cols = ['#8cd0ff', '#f4f1e6', '#ff4d5e', '#c99a63', '#9aa5b1', '#3fbf73'];
    for (let i = 0; i < n; i++) { ctx.fillStyle = cols[i % cols.length]; ctx.fillRect(-51 + (i % 2) * 5, -13 + Math.floor(i / 2) * 7, 4, 5); }
    ctx.fillStyle = '#ffbe0b'; ctx.fillRect(-55, -16, 3, 32);
    // kabin
    roundRectPath(ctx, 12, -17, 26, 34, 7);
    ctx.fillStyle = o.cab || '#f1f3f5'; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = 2; ctx.stroke();
    roundRectPath(ctx, 28, -14, 8, 28, 3); ctx.fillStyle = '#8ecae6'; ctx.fill();
    ctx.fillStyle = '#495057'; ctx.fillRect(25, -21, 4, 4); ctx.fillRect(25, 17, 4, 4);
    if (o.driver) {
      circle(ctx, 22, 6, 5); ctx.fillStyle = '#f4c58f'; ctx.fill();
      ctx.fillStyle = '#2a9d8f'; ctx.beginPath(); ctx.arc(21, 6, 5.2, Math.PI / 2, -Math.PI / 2, true); ctx.fill();
    }
    // tepe lambası
    const on = Math.sin(t * 12 + (o.ph || 0)) > 0;
    if (on) { ctx.fillStyle = 'rgba(255,183,3,.3)'; circle(ctx, 16, -8, 10); ctx.fill(); }
    ctx.fillStyle = on ? '#ffb703' : '#8a5a00'; circle(ctx, 16, -8, 3.5); ctx.fill();
    if (o.mega) {
      ctx.strokeStyle = '#555'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(38, 0); ctx.lineTo(44, 0); ctx.stroke();
      ctx.save(); ctx.translate(56, 0);
      ctx.strokeStyle = '#e63946'; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.arc(0, 0, 13, Math.PI / 2, (3 * Math.PI) / 2); ctx.stroke();
      ctx.fillStyle = '#e9ecef'; ctx.fillRect(-1, -17.5, 8, 9); ctx.fillRect(-1, 8.5, 8, 9);
      ctx.strokeStyle = hexA('#ff4fa3', 0.4 + 0.4 * Math.sin(t * 15)); ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(8, 0, 10 + i * 7 + ((t * 30) % 7), -0.8, 0.8); ctx.stroke(); }
      ctx.restore();
    }
    ctx.restore();
  },

  drawSkids(ctx) {
    const sk = Game.skids;
    if (!sk.length) return;
    ctx.lineWidth = 5; ctx.lineCap = 'round';
    for (const s of sk) {
      ctx.strokeStyle = `rgba(30,30,30,${0.28 * clamp(s.life / 3, 0, 1)})`;
      ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
    }
    ctx.lineCap = 'butt';
  },

  drawCars(ctx, t) {
    for (const c of Game.cars) {
      const L = c.van ? 54 : 44, W = c.van ? 26 : 23;
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.angle);
      ctx.fillStyle = 'rgba(0,0,0,.25)'; roundRectPath(ctx, -L / 2 + 3, -W / 2 + 4, L, W, 7); ctx.fill();
      roundRectPath(ctx, -L / 2, -W / 2, L, W, 7); ctx.fillStyle = c.color; ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = 'rgba(25,35,45,.8)';
      roundRectPath(ctx, L / 2 - 17, -W / 2 + 3, 8, W - 6, 3); ctx.fill();
      roundRectPath(ctx, -L / 2 + 5, -W / 2 + 3, 6, W - 6, 3); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.2)'; roundRectPath(ctx, -L / 2 + 13, -W / 2 + 4, L - 32, W - 8, 4); ctx.fill();
      ctx.fillStyle = '#fff3b0'; ctx.fillRect(L / 2 - 3, -W / 2 + 2, 3, 5); ctx.fillRect(L / 2 - 3, W / 2 - 7, 3, 5);
      ctx.fillStyle = c.braking ? '#ff2d2d' : '#8a1c1c';
      ctx.fillRect(-L / 2, -W / 2 + 2, 3, 5); ctx.fillRect(-L / 2, W / 2 - 7, 3, 5);
      if (c.braking) { ctx.fillStyle = 'rgba(255,45,45,.25)'; circle(ctx, -L / 2 - 4, 0, 10); ctx.fill(); }
      ctx.restore();
    }
  },

  drawTrucks(ctx, t) {
    const cap = Game.truckCap();
    for (const tr of Game.trucks) {
      ctx.save();
      ctx.translate(tr.x, tr.y); ctx.rotate(tr.angle);
      ctx.fillStyle = 'rgba(0,0,0,.22)';
      roundRectPath(ctx, -40, -14, 78, 36, 10); ctx.fill();
      this.drawTruck(ctx, t, { body: '#f4a261', cab: '#fff3e0', fill: tr.load / cap, steer: tr.steer, ph: tr.ph, scale: 0.78 });
      ctx.restore();
    }
  },

  /* ---------- Kendi tesisin ---------- */
  drawFacility(ctx, t) {
    const G = Game, F = G.S.facility, s = STATION, R = FACILITY.plotRadius;
    if (!F.owned) {
      // satılık arsa tabelası
      const x = s.x + 150, y = s.y - 120;
      ctx.fillStyle = '#6b4226'; ctx.fillRect(x - 3, y, 6, 34);
      roundRectPath(ctx, x - 58, y - 30, 116, 36, 6);
      ctx.fillStyle = '#fff3c4'; ctx.fill();
      ctx.strokeStyle = '#b08900'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#5a3d00'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('SATILIK TESİS ARSASI', x, y - 19);
      ctx.font = '900 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(money(FACILITY.landCost), x, y - 5);
      return;
    }
    const busy = G.facBusy > 0;
    // beton avlu
    ctx.save();
    const YR = FACILITY.yardRadius;
    circle(ctx, s.x, s.y, YR); ctx.fillStyle = '#b9c0c8'; ctx.fill();
    ctx.clip();
    ctx.strokeStyle = 'rgba(0,0,0,.07)'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let k = -YR; k <= YR; k += 40) {
      ctx.moveTo(s.x + k, s.y - YR); ctx.lineTo(s.x + k, s.y + YR);
      ctx.moveTo(s.x - YR, s.y + k); ctx.lineTo(s.x + YR, s.y + k);
    }
    ctx.stroke();
    ctx.restore();
    // çit
    ctx.strokeStyle = '#6c757d'; ctx.lineWidth = 3;
    circle(ctx, s.x, s.y, YR); ctx.stroke();
    ctx.fillStyle = '#495057';
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * TAU;
      ctx.fillRect(s.x + Math.cos(a) * YR - 3, s.y + Math.sin(a) * YR - 3, 6, 6);
    }
    // merkezden binalara bantlar
    for (const b of FACILITY.buildings) {
      if (!F.lv[b.id] || b.id === 'garage' || b.id === 'solar') continue;
      const a = (b.angle * Math.PI) / 180, len = (b.r || R) - 110;
      ctx.save();
      ctx.translate(s.x + Math.cos(a) * 70, s.y + Math.sin(a) * 70); ctx.rotate(a);
      ctx.fillStyle = '#5c677d'; ctx.fillRect(0, -11, len, 22);
      ctx.fillStyle = '#22272e'; ctx.fillRect(0, -8, len, 16);
      ctx.save(); ctx.beginPath(); ctx.rect(0, -8, len, 16); ctx.clip();
      ctx.strokeStyle = '#ffbe0b'; ctx.lineWidth = 2;
      const off = (t * (busy ? 90 : 25)) % 16;
      ctx.beginPath();
      for (let k = -16; k < len + 16; k += 16) { ctx.moveTo(k + off, -5); ctx.lineTo(k + off + 5, 0); ctx.lineTo(k + off, 5); }
      ctx.stroke(); ctx.restore();
      ctx.restore();
    }
    // bina parselleri
    for (const b of FACILITY.buildings) {
      const [x, y] = plotPos(b), lv = F.lv[b.id];
      if (!lv) {
        ctx.setLineDash([8, 6]);
        ctx.strokeStyle = 'rgba(40,50,60,.45)'; ctx.lineWidth = 2;
        roundRectPath(ctx, x - 38, y - 38, 76, 76, 10); ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.55;
        ctx.font = '26px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(b.icon, x, y - 6);
        ctx.font = '800 10px "Segoe UI", system-ui, sans-serif'; ctx.fillStyle = '#2b2d42';
        ctx.fillText(money(bldCost(b, 0)), x, y + 22);
        ctx.globalAlpha = 1;
        continue;
      }
      this.drawBuilding(ctx, t, b, x, y, lv, busy);
    }
  },

  drawBuilding(ctx, t, b, x, y, lv, busy) {
    const sp = busy ? 1 : 0.35;
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    roundRectPath(ctx, -32, -26, 72, 62, 8); ctx.fill();
    const body = { sorter: '#5c677d', granule: '#3a86ff', smelter: '#9c4a2f', press: '#8d99ae', ewaste: '#2b9348', garage: '#e9ecef', silo: '#adb5bd', qc: '#f1faee', solar: '#dee2e6' }[b.id];
    roundRectPath(ctx, -36, -32, 72, 62, 8);
    ctx.fillStyle = body; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2; ctx.stroke();

    if (b.id === 'sorter') {
      ctx.fillStyle = '#22272e'; ctx.fillRect(-32, -16, 64, 14);
      const cols = ['#8cd0ff', '#ff4d5e', '#c99a63', '#3fbf73'];
      for (let i = 0; i < 6; i++) {
        const px = ((t * 40 * sp + i * 12) % 64) - 32;
        ctx.fillStyle = cols[i % 4]; ctx.fillRect(px, -13, 6, 8);
      }
      ['#3a86ff', '#ffbe0b', '#38b000'].forEach((c, i) => {
        roundRectPath(ctx, -28 + i * 20, 6, 16, 18, 3); ctx.fillStyle = c; ctx.fill();
      });
    } else if (b.id === 'granule') {
      ctx.fillStyle = '#1d3557';
      ctx.beginPath(); ctx.moveTo(-22, -28); ctx.lineTo(4, -28); ctx.lineTo(-4, -8); ctx.lineTo(-14, -8); ctx.closePath(); ctx.fill();
      ctx.save(); ctx.translate(14, -10); ctx.rotate(t * 3 * sp);
      ctx.fillStyle = '#dee2e6';
      for (let i = 0; i < 6; i++) { ctx.rotate(TAU / 6); ctx.fillRect(-2, -12, 4, 6); }
      circle(ctx, 0, 0, 8); ctx.fill();
      ctx.fillStyle = '#3a86ff'; circle(ctx, 0, 0, 3); ctx.fill();
      ctx.restore();
      ['#8cd0ff', '#f4f1e6', '#a2d2ff'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(-18 + i * 14, 18, 8, 5, 0, 0, TAU); ctx.fill(); });
      ctx.fillStyle = '#1d3557'; ctx.fillRect(16, -46, 10, 16);
    } else if (b.id === 'smelter') {
      ctx.strokeStyle = 'rgba(0,0,0,.2)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let r = -24; r < 30; r += 9) { ctx.moveTo(-36, r); ctx.lineTo(36, r); }
      ctx.stroke();
      const flick = 0.7 + 0.3 * Math.sin(t * 23) * Math.sin(t * 7);
      const gr = ctx.createRadialGradient(-6, 6, 2, -6, 6, 22);
      gr.addColorStop(0, `rgba(255,240,150,${flick})`); gr.addColorStop(0.5, `rgba(255,120,0,${0.8 * flick})`); gr.addColorStop(1, 'rgba(255,60,0,0)');
      ctx.fillStyle = gr; circle(ctx, -6, 6, 22); ctx.fill();
      roundRectPath(ctx, -18, -4, 24, 20, 8); ctx.fillStyle = `rgba(255,${150 + 60 * flick | 0},40,1)`; ctx.fill();
      ctx.fillStyle = '#3d2b1f'; ctx.fillRect(16, -46, 12, 22);
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(14, 12, 16, 7); ctx.fillRect(18, 6, 16, 7);
    } else if (b.id === 'press') {
      const py = Math.abs(Math.sin(t * 4 * sp)) * 12;
      ctx.fillStyle = '#495057'; ctx.fillRect(-26, -30, 4, 40); ctx.fillRect(2, -30, 4, 40);
      ctx.fillStyle = '#343a40'; ctx.fillRect(-28, -30 + py, 36, 10);
      ctx.fillStyle = '#c99a63'; ctx.fillRect(-22, 0, 24, 10);
      [['#c99a63', 14, 2], ['#3fbf73', 14, 16], ['#c99a63', 24, 9]].forEach(([c, cx, cy]) => {
        ctx.fillStyle = c; ctx.fillRect(cx, cy, 10, 10);
        ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.strokeRect(cx, cy, 10, 10);
      });
      ctx.fillStyle = '#6c757d'; ctx.fillRect(-36, 14, 72, 4);
      ctx.fillStyle = '#e9ecef'; ctx.fillRect(18, -46, 10, 16);
    } else if (b.id === 'ewaste') {
      ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-30, -20); ctx.lineTo(-10, -20); ctx.lineTo(-4, -10); ctx.lineTo(20, -10);
      ctx.moveTo(-30, 16); ctx.lineTo(-14, 16); ctx.lineTo(-8, 6); ctx.lineTo(28, 6);
      ctx.stroke();
      ctx.fillStyle = '#1b1f24'; ctx.fillRect(-10, -6, 22, 18);
      ctx.fillStyle = '#4cc9f0'; ctx.fillRect(-7, -3, 16, 12);
      if (Math.random() < (busy ? 0.6 : 0.15)) {
        ctx.strokeStyle = '#fff3b0'; ctx.lineWidth = 2;
        const sx = rand(-20, 20), sy = rand(-20, 20);
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + rand(-8, 8), sy + rand(-8, 8)); ctx.stroke();
      }
    } else if (b.id === 'silo') {
      // iki büyük tank, doluluk göstergesi seviyeyle artar
      for (const [cx, r] of [[-14, 19], [18, 13]]) {
        ctx.fillStyle = '#6c757d'; circle(ctx, cx, -2, r); ctx.fill();
        const gr = ctx.createRadialGradient(cx - r * 0.4, -2 - r * 0.4, 2, cx, -2, r);
        gr.addColorStop(0, '#f8f9fa'); gr.addColorStop(1, '#868e96');
        ctx.fillStyle = gr; circle(ctx, cx, -2, r - 3); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1.5; circle(ctx, cx, -2, r * 0.45); ctx.stroke();
      }
      ctx.fillStyle = '#212529'; ctx.fillRect(-30, 20, 60, 6);
      ctx.fillStyle = '#7cff9b'; ctx.fillRect(-30, 20, 60 * Math.min(1, lv / 10), 6);
    } else if (b.id === 'qc') {
      ctx.fillStyle = '#22272e'; ctx.fillRect(-32, -6, 64, 14);
      const cols = ['#8cd0ff', '#ff4d5e', '#c99a63', '#3fbf73'];
      for (let i = 0; i < 5; i++) { const px = ((t * 35 * sp + i * 14) % 64) - 32; ctx.fillStyle = cols[i % 4]; ctx.fillRect(px, -3, 6, 8); }
      // tarayıcı kapı + lazer
      ctx.fillStyle = '#457b9d'; ctx.fillRect(-6, -26, 12, 40);
      const ly = Math.sin(t * 6) * 6;
      ctx.strokeStyle = 'rgba(124,255,155,.9)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-6, 1 + ly); ctx.lineTo(6, 1 + ly); ctx.stroke();
      ctx.fillStyle = '#2b9348'; circle(ctx, 22, -20, 8); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(18, -20); ctx.lineTo(21, -16); ctx.lineTo(26, -24); ctx.stroke();
      if (Math.random() < 0.05 * lv) FX.spark(x + rand(-30, 30), y + rand(-25, 10), '#b5f2ff');
    } else if (b.id === 'solar') {
      // panel tarlası: seviye arttıkça daha çok panel
      const n = Math.min(6, 2 + Math.ceil(lv / 2));
      for (let i = 0; i < 6; i++) {
        const px = -32 + (i % 3) * 22, py = -28 + Math.floor(i / 3) * 28;
        if (i >= n) { ctx.strokeStyle = 'rgba(0,0,0,.15)'; ctx.strokeRect(px, py, 20, 24); continue; }
        ctx.fillStyle = '#1d3557'; ctx.fillRect(px, py, 20, 24);
        ctx.strokeStyle = 'rgba(168,218,220,.55)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(px + 10, py); ctx.lineTo(px + 10, py + 24); ctx.moveTo(px, py + 8); ctx.lineTo(px + 20, py + 8); ctx.moveTo(px, py + 16); ctx.lineTo(px + 20, py + 16); ctx.stroke();
        const sh = (t * 0.6 + i * 0.17) % 1;
        ctx.fillStyle = `rgba(255,255,255,${0.35 * Math.max(0, 1 - Math.abs(sh - 0.5) * 4)})`;
        ctx.fillRect(px, py, 20, 24);
      }
      ctx.fillStyle = '#ffd166'; circle(ctx, 30, 22, 5); ctx.fill();
    } else if (b.id === 'garage') {
      ctx.fillStyle = '#adb5bd'; ctx.fillRect(-26, -12, 52, 42);
      ctx.strokeStyle = '#868e96'; ctx.lineWidth = 2;
      ctx.beginPath(); for (let k = -8; k < 30; k += 6) { ctx.moveTo(-26, k); ctx.lineTo(26, k); } ctx.stroke();
      ctx.fillStyle = '#f4a261'; ctx.fillRect(-36, -32, 72, 14);
      ctx.fillStyle = '#5a3d00'; ctx.font = '900 10px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('GARAJ', 0, -25);
    }
    // seviye plakası
    roundRectPath(ctx, -18, 34, 36, 15, 5); ctx.fillStyle = 'rgba(15,22,30,.85)'; ctx.fill();
    ctx.fillStyle = '#ffd166'; ctx.font = '800 10px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Sv ' + lv, 0, 41.5);
    ctx.restore();
  },

  /* ---------- Robotlar ---------- */
  drawDrones(ctx, t) {
    const R = Game.stats.droneRadius;
    for (const d of Game.drones) {
      const hover = Math.sin(t * 4 + d.ph) * 2.5;
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.fillStyle = 'rgba(0,0,0,.2)';
      ctx.beginPath(); ctx.ellipse(0, 14, 11, 5, 0, 0, TAU); ctx.fill();
      if (d.target) {
        ctx.strokeStyle = 'rgba(76,201,240,.25)'; ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 6]); circle(ctx, 0, 0, R); ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.translate(0, -6 + hover);
      ctx.strokeStyle = '#8d99ae'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-10, -10); ctx.lineTo(10, 10); ctx.moveTo(10, -10); ctx.lineTo(-10, 10); ctx.stroke();
      for (const [rx, ry] of [[-10, -10], [10, -10], [-10, 10], [10, 10]]) {
        ctx.fillStyle = 'rgba(220,230,240,.35)'; circle(ctx, rx, ry, 6); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1.5;
        const a = t * 40 + rx;
        ctx.beginPath(); ctx.moveTo(rx + Math.cos(a) * 6, ry + Math.sin(a) * 6); ctx.lineTo(rx - Math.cos(a) * 6, ry - Math.sin(a) * 6); ctx.stroke();
      }
      circle(ctx, 0, 0, 8); ctx.fillStyle = '#edf2f4'; ctx.fill();
      ctx.strokeStyle = '#4cc9f0'; ctx.lineWidth = 2; ctx.stroke();
      circle(ctx, 0, 0, 3.5); ctx.fillStyle = '#4cc9f0'; ctx.fill();
      ctx.fillStyle = Math.sin(t * 6 + d.ph) > 0.6 ? '#ff4d5e' : '#7a1f28';
      circle(ctx, 0, -6, 1.6); ctx.fill();
      ctx.restore();
    }
  },

  /* ---------- Ekran-uzayı göstergeleri ---------- */
  drawStationArrow(ctx, t) {
    const G = Game, S = G.S;
    const ratio = S.bagCount / G.stats.capacity;
    if (G.stats.autoSell || ratio < 0.8 || G.inStation) return;
    const [sx, sy] = this.worldToScreen(STATION.x, STATION.y);
    const m = 60;
    if (sx > m && sx < this.w - m && sy > m && sy < this.h - m) return;
    const cx = this.w / 2, cy = this.h / 2;
    const a = Math.atan2(sy - cy, sx - cx);
    const k = Math.min((this.w / 2 - m) / Math.abs(Math.cos(a) || 1e-6), (this.h / 2 - m) / Math.abs(Math.sin(a) || 1e-6));
    const x = cx + Math.cos(a) * k, y = cy + Math.sin(a) * k;
    const pulse = 1 + Math.sin(t * 8) * 0.1;
    ctx.save();
    ctx.translate(x, y); ctx.scale(pulse, pulse);
    ctx.fillStyle = ratio >= 1 ? '#ff5d73' : '#ffd166';
    ctx.save(); ctx.rotate(a);
    ctx.beginPath(); ctx.moveTo(34, 0); ctx.lineTo(20, -10); ctx.lineTo(20, 10); ctx.closePath(); ctx.fill();
    ctx.restore();
    circle(ctx, 0, 0, 20); ctx.fill();
    ctx.fillStyle = '#2d6a4f'; circle(ctx, 0, 0, 16); ctx.fill();
    this.drawRecycle(ctx, 11, '#fff');
    ctx.restore();
  },

  drawMinimap(ctx) {
    const G = Game;
    const mw = this.w < 760 ? 120 : 170, mh = (mw * WORLD.h) / WORLD.w;
    const touch = document.body.classList.contains('touch');
    const x = touch ? this.w - 14 - mw : 14, y = touch ? 14 : this.h - 14 - 46 - 10 - mh;
    const k = mw / WORLD.w;
    ctx.save();
    ctx.globalAlpha = 0.9;
    roundRectPath(ctx, x - 4, y - 4, mw + 8, mh + 8, 10);
    ctx.fillStyle = 'rgba(15,22,30,.75)'; ctx.fill();
    ctx.fillStyle = G.zone.ground; ctx.fillRect(x, y, mw, mh);
    if (G.zone.deco === 'beach') { ctx.fillStyle = '#4cc9f0'; ctx.fillRect(x, y, mw, (G.zone.spawnTop - 40) * k); }
    ctx.fillStyle = 'rgba(60,64,70,.75)';
    ctx.fillRect(x, y + (ROADS.h.y - ROADS.half) * k, mw, ROADS.half * 2 * k);
    ctx.fillRect(x + (ROADS.v.x - ROADS.half) * k, y + World.roadTop * k, ROADS.half * 2 * k, mh - World.roadTop * k);
    ctx.fillStyle = '#4cc9f0';
    for (const pd of World.pads) ctx.fillRect(x + pd.x * k - 2, y + pd.y * k - 2, 4, 4);
    for (const t of G.trash) {
      if (t.state !== 0) continue;
      const tt = TRASH_TYPES[t.type];
      ctx.fillStyle = tt.rare ? tt.color : tt.tier > G.S.eqTier ? 'rgba(0,0,0,.35)' : 'rgba(255,255,255,.75)';
      const s = tt.rare ? 3 : 1.6;
      ctx.fillRect(x + t.x * k - s / 2, y + t.y * k - s / 2, s, s);
    }
    ctx.fillStyle = '#2d6a4f'; ctx.fillRect(x + STATION.x * k - 4, y + STATION.y * k - 4, 8, 8);
    const hp = Home.pos();
    ctx.font = '12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🏠', x + hp.x * k, y + hp.y * k);
    { const mp = marketPos(); ctx.fillText('🛒', x + mp.x * k, y + mp.y * k); }
    { const ep = emlakPos(); ctx.fillText('🏢', x + ep.x * k, y + ep.y * k); }
    ctx.fillStyle = '#4cc9f0';
    for (const d of G.drones) { circle(ctx, x + d.x * k, y + d.y * k, 2); ctx.fill(); }
    ctx.fillStyle = '#f4a261';
    for (const tr of G.trucks) ctx.fillRect(x + tr.x * k - 3, y + tr.y * k - 3, 6, 6);
    ctx.fillStyle = '#ff9f1c'; circle(ctx, x + G.player.x * k, y + G.player.y * k, 3.5); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 1;
    if (View3D.active) {
      const px = x + G.player.x * k, py = y + G.player.y * k, a = View3D.yaw;
      ctx.beginPath(); ctx.moveTo(px, py);
      ctx.arc(px, py, 26, a - 0.5, a + 0.5); ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fill(); ctx.stroke();
    } else ctx.strokeRect(x + this.cam.x * k, y + this.cam.y * k, this.viewW * k, this.viewH * k);
    ctx.restore();
  },
};

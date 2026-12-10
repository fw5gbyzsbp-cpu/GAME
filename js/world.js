'use strict';
/* =========================================================
 *  DÜNYA — bölge zemini, dekorasyonlar, çöp doğma noktaları
 * ========================================================= */
const STATION = { x: WORLD.w / 2, y: WORLD.h / 2, r: 100 };

const World = {
  zone: null,
  deco: {},
  blockers: [],

  build(zone, idx) {
    this.zone = zone;
    const rnd = mulberry32(1234 + idx * 7771);
    const R = (a, b) => a + rnd() * (b - a);
    const W = WORLD.w, H = WORLD.h;
    const top = zone.spawnTop;
    const away = (x, y, m) => Math.hypot(x - STATION.x, y - STATION.y) > m;
    const HP = this.home = homePos(zone);
    const nearHome = (x, y, m) => Math.hypot(x - HP.x, y - HP.y) < m;
    const MPx = marketPos().x, MPy = marketPos().y, EPx = emlakPos().x, EPy = emlakPos().y;
    const D = { flat: [], tall: [] };
    const blockers = [];
    const place = (minDist, r, tries = 30) => {
      for (let i = 0; i < tries; i++) {
        const x = R(80, W - 80), y = R(top + 40, H - 80);
        if (!away(x, y, Math.max(minDist, 470))) continue; // tesis alanını boş bırak
        if (this.onRoad(x, y, r)) continue;
        if (nearHome(x, y, 380 + r)) continue;
        if (Math.hypot(x - MPx, y - MPy) < 300 + r) continue;
        if (Math.hypot(x - EPx, y - EPy) < 240 + r) continue;
        if (blockers.some(b => Math.hypot(b.x - x, b.y - y) < b.r + r + 30)) continue;
        return [x, y];
      }
      return null;
    };

    if (zone.deco === 'park') {
      D.tufts = Array.from({ length: Math.round(800 * WORLD_AREA) }, () => [R(0, W), R(0, H), R(0.7, 1.3)]);
      const fc = ['#ffd6e0', '#fff3b0', '#ffffff', '#cdb4db', '#ffafcc'];
      D.flowers = Array.from({ length: Math.round(160 * WORLD_AREA) }, () => [R(0, W), R(0, H), fc[Math.floor(rnd() * fc.length)]]);
      D.trees = [];
      for (let i = 0; i < Math.round(26 * WORLD_AREA); i++) { const p = place(280, 45); if (p) { const s = R(32, 52); D.trees.push([p[0], p[1], s]); blockers.push({ x: p[0], y: p[1], r: s * 0.9 }); } }
      D.bushes = [];
      for (let i = 0; i < Math.round(18 * WORLD_AREA); i++) { const p = place(240, 22); if (p) { D.bushes.push([p[0], p[1], R(16, 24)]); blockers.push({ x: p[0], y: p[1], r: 20 }); } }
      D.benches = [];
      for (let i = 0; i < Math.round(8 * WORLD_AREA); i++) { const p = place(260, 30); if (p) { D.benches.push([p[0], p[1], rnd() < 0.5 ? 0 : Math.PI / 2]); blockers.push({ x: p[0], y: p[1], r: 32 }); } }
    } else if (zone.deco === 'beach') {
      D.ripples = Array.from({ length: Math.round(260 * WORLD_AREA) }, () => [R(0, W), R(top, H), R(10, 22)]);
      const sc = ['#ffcad4', '#fff', '#f4d6b0', '#e9c46a'];
      D.shells = Array.from({ length: Math.round(130 * WORLD_AREA) }, () => [R(0, W), R(top - 20, H), sc[Math.floor(rnd() * sc.length)], R(0, TAU)]);
      D.umbrellas = [];
      const uc = [['#e63946', '#fff'], ['#2a9d8f', '#fff'], ['#ffb703', '#fb8500'], ['#4361ee', '#fff']];
      for (let i = 0; i < Math.round(12 * WORLD_AREA); i++) { const p = place(260, 40); if (p) { D.umbrellas.push([p[0], p[1], R(34, 44), uc[i % uc.length], R(0, TAU)]); blockers.push({ x: p[0], y: p[1], r: 40 }); } }
      D.towels = [];
      const tc = ['#ff8fab', '#8ecae6', '#b5e48c', '#ffd166'];
      for (let i = 0; i < Math.round(10 * WORLD_AREA); i++) { const p = place(220, 30); if (p) { D.towels.push([p[0], p[1], tc[i % tc.length], R(-0.4, 0.4)]); } }
      D.rocks = [];
      for (let i = 0; i < Math.round(10 * WORLD_AREA); i++) { const p = place(220, 20); if (p) { D.rocks.push([p[0], p[1], R(12, 22)]); blockers.push({ x: p[0], y: p[1], r: 20 }); } }
    } else if (zone.deco === 'junk') {
      D.cracks = Array.from({ length: Math.round(140 * WORLD_AREA) }, () => {
        let x = R(0, W), y = R(0, H); const pts = [[x, y]];
        for (let k = 0; k < 4; k++) { x += R(-30, 30); y += R(-30, 30); pts.push([x, y]); }
        return pts;
      });
      D.oils = Array.from({ length: Math.round(40 * WORLD_AREA) }, () => [R(0, W), R(0, H), R(18, 45), R(0, Math.PI)]);
      D.tires = [];
      for (let i = 0; i < Math.round(14 * WORLD_AREA); i++) { const p = place(260, 26); if (p) { D.tires.push([p[0], p[1], randInt(1, 3)]); blockers.push({ x: p[0], y: p[1], r: 26 }); } }
      D.cars = [];
      const cc = ['#8d5a3b', '#6c757d', '#7f4f24', '#3d5a80', '#9d0208'];
      for (let i = 0; i < Math.round(9 * WORLD_AREA); i++) { const p = place(300, 50); if (p) { D.cars.push([p[0], p[1], R(-0.5, 0.5), cc[i % cc.length]]); blockers.push({ x: p[0], y: p[1], r: 52 }); } }
      D.barrels = [];
      const bc = ['#e9c46a', '#2a9d8f', '#e76f51', '#457b9d'];
      for (let i = 0; i < Math.round(16 * WORLD_AREA); i++) { const p = place(240, 14); if (p) { D.barrels.push([p[0], p[1], bc[i % bc.length]]); blockers.push({ x: p[0], y: p[1], r: 16 }); } }
    } else if (zone.deco === 'plant') {
      D.conveyors = [];
      for (let i = 0; i < Math.round(6 * WORLD_AREA); i++) {
        const horiz = i % 2 === 0;
        const p = place(330, 90);
        if (p) { D.conveyors.push([p[0], p[1], horiz, R(160, 260)]); blockers.push({ x: p[0], y: p[1], r: 40 }); }
      }
      D.puddles = Array.from({ length: Math.round(30 * WORLD_AREA) }, () => [R(0, W), R(0, H), R(15, 35)]);
      D.bins = [];
      const bc = ['#3a86ff', '#ffbe0b', '#38b000', '#8d99ae'];
      for (let i = 0; i < Math.round(18 * WORLD_AREA); i++) { const p = place(260, 18); if (p) { D.bins.push([p[0], p[1], bc[i % bc.length]]); blockers.push({ x: p[0], y: p[1], r: 18 }); } }
    }
    // Parkur: turbo pedleri ve slalom konileri
    this.roadTop = Math.max(0, zone.spawnTop - 40);
    this.pads = [];
    for (let i = 0; i < Math.round(BOOST.pads * 2); i++) { const p = place(470, 45); if (p) { this.pads.push({ x: p[0], y: p[1], a: R(0, TAU) }); blockers.push({ x: p[0], y: p[1], r: 0 }); } }
    D.cones = [];
    for (let i = 0; i < 6; i++) {
      const p = place(470, 110);
      if (!p) continue;
      const a = R(0, TAU), ca = Math.cos(a), sa = Math.sin(a);
      for (let k = 0; k < 5; k++) {
        const off = (k % 2 ? 16 : -16);
        const cx = p[0] + ca * (k - 2) * 48 - sa * off, cy = p[1] + sa * (k - 2) * 48 + ca * off;
        D.cones.push([cx, cy]);
        blockers.push({ x: cx, y: cy, r: 9 });
      }
    }
    // evin duvarları (kapı güneyde, önü boş)
    blockers.push(...homeBlockers(HP, Game.S ? Game.S.home : 0));
    // market
    const MP = this.market = marketPos();
    for (let x = -MARKET.W / 2 + 70; x <= MARKET.W / 2 - 70 + 1; x += (MARKET.W - 140) / 2) blockers.push({ x: MP.x + x, y: MP.y, r: 82 });
    // emlak ofisi
    const EP = this.emlak = emlakPos();
    for (const x of [-45, 45]) blockers.push({ x: EP.x + x, y: EP.y, r: 64 });
    this.deco = D;
    this.blockers = blockers.filter(b => b.r > 0);
    this.buildRing(zone, idx);
  },

  // Haritayı çevreleyen komşu evleri / kulübeler / depolar / fabrikalar. door: kapı önü (harita içinde)
  buildRing(zone, idx) {
    const style = { park: 'house', beach: 'hut', junk: 'containers', plant: 'factory' }[zone.deco] || 'house';
    const gap = style === 'factory' ? 440 : 300, m = style === 'factory' ? 230 : 150;
    const W = WORLD.w, H = WORLD.h, top = Math.max(10, zone.spawnTop - 30), list = [];
    let seed = 1;
    const add = (x, y, a, dx, dy) => list.push({ x, y, a, seed: seed++ * 97 + idx * 13, style,
      door: { x: clamp(dx, 40, W - 40), y: clamp(dy, top + 30, H - 40) }, ready: Math.random() < 0.45, next: rand(30, 200), who: null });
    for (let x = 60; x < W; x += gap) {
      if (zone.deco !== 'beach') add(x, -m, Math.PI / 2, x, 0);
      add(x + gap / 2, H + m, -Math.PI / 2, x + gap / 2, H);
    }
    for (let y = (zone.deco === 'beach' ? zone.spawnTop + 60 : 60); y < H; y += gap) { add(-m, y, 0, 0, y); add(W + m, y + gap / 2, Math.PI, W, y + gap / 2); }
    // yolun ya da evimin/marketin önüne düşen kapılar etkileşimsiz kalsın
    for (const h of list) h.ok = !this.onRoad(h.door.x, h.door.y, 30) && h.y < H + m + 1;
    this.ring = list;
  },

  onRoad(x, y, m = 0) {
    const hw = ROADS.half + m;
    return Math.abs(y - ROADS.h.y) < hw || (Math.abs(x - ROADS.v.x) < hw && y > (this.roadTop || 0) - m);
  },

  drawRoads(ctx, t) {
    const H = ROADS.h, V = ROADS.v, hw = ROADS.half, top = this.roadTop;
    ctx.fillStyle = '#c9cdd2';
    ctx.fillRect(H.x0, H.y - hw - 6, H.x1 - H.x0, hw * 2 + 12);
    ctx.fillRect(V.x - hw - 6, top, hw * 2 + 12, V.y1 - top);
    ctx.fillStyle = '#4a4e55';
    ctx.fillRect(H.x0, H.y - hw, H.x1 - H.x0, hw * 2);
    ctx.fillRect(V.x - hw, top, hw * 2, V.y1 - top);
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3; ctx.setLineDash([26, 20]);
    ctx.beginPath();
    ctx.moveTo(H.x0, H.y); ctx.lineTo(V.x - hw, H.y); ctx.moveTo(V.x + hw, H.y); ctx.lineTo(H.x1, H.y);
    ctx.moveTo(V.x, top); ctx.lineTo(V.x, H.y - hw); ctx.moveTo(V.x, H.y + hw); ctx.lineTo(V.x, V.y1);
    ctx.stroke(); ctx.setLineDash([]);
    // yaya geçidi (istasyonun altında)
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let k = -hw + 6; k < hw - 6; k += 14) ctx.fillRect(STATION.x - 30, H.y + k, 60, 8);
    // turbo pedleri
    for (const pd of this.pads) {
      ctx.save(); ctx.translate(pd.x, pd.y); ctx.rotate(pd.a);
      ctx.fillStyle = 'rgba(0,0,0,.25)'; roundRectPath(ctx, -36, -20, 76, 46, 10); ctx.fill();
      roundRectPath(ctx, -38, -23, 76, 46, 10); ctx.fillStyle = '#1b263b'; ctx.fill();
      ctx.strokeStyle = '#4cc9f0'; ctx.lineWidth = 2; ctx.stroke();
      for (let k = 0; k < 3; k++) {
        const ph = (t * 3 - k * 0.33) % 1;
        ctx.strokeStyle = `rgba(76,201,240,${0.35 + 0.65 * (1 - Math.abs(ph - 0.5) * 2)})`;
        ctx.lineWidth = 5;
        ctx.beginPath(); const x = -18 + k * 16; ctx.moveTo(x, -13); ctx.lineTo(x + 10, 0); ctx.lineTo(x, 13); ctx.stroke();
      }
      ctx.restore();
    }
    // koniler
    for (const [x, y] of this.deco.cones || []) {
      ctx.fillStyle = 'rgba(0,0,0,.2)'; circle(ctx, x + 3, y + 4, 10); ctx.fill();
      ctx.fillStyle = '#ff7b00'; circle(ctx, x, y, 10); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; circle(ctx, x, y, 6); ctx.stroke();
      ctx.fillStyle = '#ff9e40'; circle(ctx, x, y, 3); ctx.fill();
    }
  },

  // (cx, cy, r0, r1) verilirse o noktanın çevresindeki halkada bir yer seçer
  randomSpot(cx, cy, r0, r1) {
    const top = this.zone.spawnTop + 20;
    let x = 0, y = 0;
    for (let i = 0; i < 12; i++) {
      if (cx !== undefined) {
        const a = Math.random() * TAU, r = rand(r0, r1);
        x = clamp(cx + Math.cos(a) * r, 50, WORLD.w - 50); y = clamp(cy + Math.sin(a) * r, Math.max(50, top), WORLD.h - 50);
      } else { x = rand(50, WORLD.w - 50); y = rand(Math.max(50, top), WORLD.h - 50); }
      if (Math.hypot(x - STATION.x, y - STATION.y) < 370) continue;
      if (this.home && Math.hypot(x - this.home.x, y - this.home.y) < 230) continue;
      if (this.market && Math.hypot(x - this.market.x, y - this.market.y) < 200) continue;
      if (this.onRoad(x, y, 15)) continue;
      if (this.blockers.some(b => (b.x - x) ** 2 + (b.y - y) ** 2 < b.r * b.r)) continue;
      return [x, y];
    }
    return [x, y];
  },

  drawGround(ctx, vx, vy, vw, vh, t) {
    const z = this.zone, D = this.deco;
    const x0 = vx - 80, y0 = vy - 80, x1 = vx + vw + 80, y1 = vy + vh + 80;
    const inView = (x, y) => x > x0 && x < x1 && y > y0 && y < y1;

    ctx.fillStyle = z.ground;
    ctx.fillRect(0, 0, WORLD.w, WORLD.h);

    // Hafif dama (checker) deseni
    const T = 160;
    ctx.fillStyle = z.ground2;
    const i0 = Math.max(0, Math.floor(vx / T)), i1 = Math.min(WORLD.w / T, Math.ceil((vx + vw) / T));
    const j0 = Math.max(0, Math.floor(vy / T)), j1 = Math.min(WORLD.h / T, Math.ceil((vy + vh) / T));
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) if ((i + j) % 2) ctx.fillRect(i * T, j * T, T, T);

    if (z.deco === 'park') {
      // istasyon etrafında yürüyüş yolu
      ctx.strokeStyle = '#d9c9a3'; ctx.lineWidth = 46;
      circle(ctx, STATION.x, STATION.y, 420); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,.05)'; ctx.lineWidth = 2;
      circle(ctx, STATION.x, STATION.y, 397); ctx.stroke();
      circle(ctx, STATION.x, STATION.y, 443); ctx.stroke();
      ctx.strokeStyle = '#4f9a45'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath();
      for (const [x, y, s] of D.tufts) {
        if (!inView(x, y)) continue;
        ctx.moveTo(x - 4 * s, y); ctx.lineTo(x - 6 * s, y - 7 * s);
        ctx.moveTo(x, y); ctx.lineTo(x, y - 9 * s);
        ctx.moveTo(x + 4 * s, y); ctx.lineTo(x + 6 * s, y - 7 * s);
      }
      ctx.stroke();
      for (const [x, y, c] of D.flowers) {
        if (!inView(x, y)) continue;
        ctx.fillStyle = c;
        for (let k = 0; k < 4; k++) { circle(ctx, x + Math.cos(k * 1.57) * 3, y + Math.sin(k * 1.57) * 3, 2.6); ctx.fill(); }
        ctx.fillStyle = '#ffb703'; circle(ctx, x, y, 2); ctx.fill();
      }
      for (const [x, y, r] of D.bushes) {
        if (!inView(x, y)) continue;
        ctx.fillStyle = 'rgba(0,0,0,.15)'; circle(ctx, x + 4, y + 6, r); ctx.fill();
        ctx.fillStyle = '#3f8f3a'; circle(ctx, x, y, r); ctx.fill();
        ctx.fillStyle = '#56a84e'; circle(ctx, x - r * .3, y - r * .3, r * .55); ctx.fill();
      }
      for (const [x, y, a] of D.benches) {
        if (!inView(x, y)) continue;
        ctx.save(); ctx.translate(x, y); ctx.rotate(a);
        ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(-28, -6, 60, 22);
        ctx.fillStyle = '#8d5a3b'; ctx.fillRect(-30, -10, 60, 6); ctx.fillRect(-30, -2, 60, 6); ctx.fillRect(-30, 6, 60, 6);
        ctx.fillStyle = '#444'; ctx.fillRect(-26, -12, 4, 26); ctx.fillRect(22, -12, 4, 26);
        ctx.restore();
      }
      for (const [x, y, s] of D.trees) {
        if (!inView(x, y)) continue;
        ctx.fillStyle = 'rgba(0,0,0,.2)'; circle(ctx, x + 10, y + 12, s); ctx.fill();
        ctx.fillStyle = '#6b4226'; circle(ctx, x, y, s * 0.2); ctx.fill();
        ctx.fillStyle = '#2f7d32'; circle(ctx, x, y, s); ctx.fill();
        ctx.fillStyle = '#3e9b41'; circle(ctx, x - s * .25, y - s * .25, s * .7); ctx.fill();
        ctx.fillStyle = '#5bbf5e'; circle(ctx, x - s * .4, y - s * .4, s * .32); ctx.fill();
      }
    } else if (z.deco === 'beach') {
      // deniz
      const wl = z.spawnTop - 40;
      const gr = ctx.createLinearGradient(0, 0, 0, wl);
      gr.addColorStop(0, '#1f6fa8'); gr.addColorStop(1, '#4cc9f0');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.moveTo(-200, -200); ctx.lineTo(WORLD.w + 200, -200); ctx.lineTo(WORLD.w + 200, wl);
      for (let x = WORLD.w + 200; x >= -200; x -= 30) ctx.lineTo(x, wl + Math.sin(x * 0.012 + t * 1.6) * 10);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 5;
      ctx.beginPath();
      for (let x = -200; x <= WORLD.w + 200; x += 30) {
        const y = wl + Math.sin(x * 0.012 + t * 1.6) * 10;
        x === -200 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.fillStyle = 'rgba(214,190,130,.5)';
      ctx.fillRect(0, wl + 8, WORLD.w, 22);
      ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 2;
      for (let i = 0; i < 12; i++) {
        const y = 40 + i * 16 + Math.sin(t + i) * 4, x = ((i * 397 + t * 30) % (WORLD.w + 300)) - 150;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 50, y); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(180,150,90,.35)'; ctx.lineWidth = 2;
      ctx.beginPath();
      for (const [x, y, r] of D.ripples) { if (!inView(x, y)) continue; ctx.moveTo(x - r, y); ctx.quadraticCurveTo(x, y - 6, x + r, y); }
      ctx.stroke();
      for (const [x, y, c, a] of D.shells) {
        if (!inView(x, y)) continue;
        ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, y, 4, 3, a, 0, TAU); ctx.fill();
      }
      for (const [x, y, c, a] of D.towels) {
        if (!inView(x, y)) continue;
        ctx.save(); ctx.translate(x, y); ctx.rotate(a);
        ctx.fillStyle = c; ctx.fillRect(-22, -38, 44, 76);
        ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillRect(-22, -20, 44, 6); ctx.fillRect(-22, 14, 44, 6);
        ctx.restore();
      }
      for (const [x, y, r] of D.rocks) {
        if (!inView(x, y)) continue;
        ctx.fillStyle = 'rgba(0,0,0,.15)'; circle(ctx, x + 4, y + 5, r); ctx.fill();
        ctx.fillStyle = '#9c8f80'; circle(ctx, x, y, r); ctx.fill();
        ctx.fillStyle = '#b8ab9b'; circle(ctx, x - r * .3, y - r * .3, r * .45); ctx.fill();
      }
      for (const [x, y, r, col, a] of D.umbrellas) {
        if (!inView(x, y)) continue;
        ctx.fillStyle = 'rgba(0,0,0,.18)'; circle(ctx, x + 12, y + 14, r); ctx.fill();
        for (let k = 0; k < 8; k++) {
          ctx.fillStyle = col[k % 2];
          ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r, a + k * TAU / 8, a + (k + 1) * TAU / 8); ctx.closePath(); ctx.fill();
        }
        ctx.fillStyle = '#333'; circle(ctx, x, y, 3); ctx.fill();
      }
    } else if (z.deco === 'junk') {
      ctx.strokeStyle = 'rgba(40,40,45,.35)'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const pts of D.cracks) {
        if (!inView(pts[0][0], pts[0][1])) continue;
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      }
      ctx.stroke();
      for (const [x, y, r, a] of D.oils) {
        if (!inView(x, y)) continue;
        ctx.fillStyle = 'rgba(25,25,35,.35)'; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.6, a, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(120,80,200,.18)'; ctx.lineWidth = 2; ctx.stroke();
      }
      for (const [x, y, a, c] of D.cars) {
        if (!inView(x, y)) continue;
        ctx.save(); ctx.translate(x, y); ctx.rotate(a);
        ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(-46, -20, 100, 50);
        roundRectPath(ctx, -50, -26, 100, 50, 10); ctx.fillStyle = c; ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = 'rgba(30,40,50,.75)'; ctx.fillRect(-18, -20, 36, 38);
        ctx.fillStyle = 'rgba(160,82,45,.6)'; circle(ctx, 30, 8, 8); ctx.fill(); circle(ctx, -34, -10, 6); ctx.fill();
        ctx.restore();
      }
      for (const [x, y, n] of D.tires) {
        if (!inView(x, y)) continue;
        ctx.fillStyle = 'rgba(0,0,0,.25)'; circle(ctx, x + 5, y + 6, 24); ctx.fill();
        for (let k = 0; k < n; k++) {
          const ox = x + k * 3, oy = y - k * 5;
          ctx.fillStyle = '#1d1f22'; circle(ctx, ox, oy, 22); ctx.fill();
          ctx.strokeStyle = '#3a3d42'; ctx.lineWidth = 3; circle(ctx, ox, oy, 16); ctx.stroke();
          ctx.fillStyle = '#6b7078'; circle(ctx, ox, oy, 9); ctx.fill();
        }
      }
      for (const [x, y, c] of D.barrels) {
        if (!inView(x, y)) continue;
        ctx.fillStyle = 'rgba(0,0,0,.25)'; circle(ctx, x + 4, y + 5, 15); ctx.fill();
        ctx.fillStyle = c; circle(ctx, x, y, 14); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2; circle(ctx, x, y, 10); ctx.stroke();
      }
    } else if (z.deco === 'plant') {
      ctx.strokeStyle = 'rgba(255,255,255,.05)'; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = Math.floor(vx / 80) * 80; x < vx + vw; x += 80) { ctx.moveTo(x, Math.max(0, vy)); ctx.lineTo(x, Math.min(WORLD.h, vy + vh)); }
      for (let y = Math.floor(vy / 80) * 80; y < vy + vh; y += 80) { ctx.moveTo(Math.max(0, vx), y); ctx.lineTo(Math.min(WORLD.w, vx + vw), y); }
      ctx.stroke();
      // kenar tehlike şeridi
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, WORLD.w, 24); ctx.rect(0, WORLD.h - 24, WORLD.w, 24); ctx.clip();
      ctx.fillStyle = '#ffbe0b'; ctx.fillRect(0, 0, WORLD.w, WORLD.h);
      ctx.fillStyle = '#1b1b1b';
      for (let x = -40; x < WORLD.w + 40; x += 40) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 20, 0); ctx.lineTo(x - 4, 24); ctx.lineTo(x - 24, 24); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(x, WORLD.h - 24); ctx.lineTo(x + 20, WORLD.h - 24); ctx.lineTo(x - 4, WORLD.h); ctx.lineTo(x - 24, WORLD.h); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      for (const [x, y, r] of D.puddles) {
        if (!inView(x, y)) continue;
        ctx.fillStyle = 'rgba(114,239,221,.08)'; ctx.beginPath(); ctx.ellipse(x, y, r, r * .6, 0, 0, TAU); ctx.fill();
      }
      for (const [x, y, horiz, len] of D.conveyors) {
        if (!inView(x, y)) continue;
        ctx.save(); ctx.translate(x, y); if (!horiz) ctx.rotate(Math.PI / 2);
        ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-len / 2 + 6, -18, len, 44);
        ctx.fillStyle = '#5c677d'; ctx.fillRect(-len / 2, -24, len, 48);
        ctx.fillStyle = '#22272e'; ctx.fillRect(-len / 2 + 6, -18, len - 12, 36);
        ctx.strokeStyle = '#ffbe0b'; ctx.lineWidth = 3;
        ctx.save(); ctx.beginPath(); ctx.rect(-len / 2 + 6, -18, len - 12, 36); ctx.clip();
        const off = (t * 50) % 30;
        ctx.beginPath();
        for (let k = -len / 2 - 30; k < len / 2 + 30; k += 30) { ctx.moveTo(k + off, -10); ctx.lineTo(k + off + 10, 0); ctx.lineTo(k + off, 10); }
        ctx.stroke(); ctx.restore();
        ctx.restore();
      }
      for (const [x, y, c] of D.bins) {
        if (!inView(x, y)) continue;
        ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x - 12, y - 10, 28, 28);
        roundRectPath(ctx, x - 15, y - 15, 30, 30, 5); ctx.fillStyle = c; ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x - 11, y - 11, 22, 5);
      }
    }

    this.drawRoads(ctx, t);

    // Dünya sınırı
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 8;
    ctx.strokeRect(-4, -4, WORLD.w + 8, WORLD.h + 8);
  },
};

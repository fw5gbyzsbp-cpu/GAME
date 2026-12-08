'use strict';
/* =========================================================
 *  EFEKTLER — partiküller, yüzen yazılar, ekran titremesi
 * ========================================================= */
const FX = {
  parts: [],
  texts: [],
  trauma: 0,
  MAX_PARTS: 900,
  MAX_TEXTS: 70,

  burst(x, y, color, n = 12, speed = 180, size = 3, opt = {}) {
    for (let i = 0; i < n; i++) {
      if (this.parts.length >= this.MAX_PARTS) this.parts.shift();
      const a = Math.random() * TAU, s = speed * (0.35 + Math.random() * 0.65);
      const life = (opt.life || 0.6) * (0.6 + Math.random() * 0.6);
      this.parts.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - (opt.up || 0),
        life, max: life, color, size: size * (0.6 + Math.random() * 0.7),
        g: opt.g || 0, drag: opt.drag ?? 2.5, kind: opt.kind || 'dot',
      });
    }
  },

  // hedefe doğru uçan partikül (para, vakum çizgileri)
  homing(x, y, target, color, size = 4, kind = 'coin', life = 0.9) {
    if (this.parts.length >= this.MAX_PARTS) this.parts.shift();
    const a = Math.random() * TAU, s = rand(80, 220);
    this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120, life, max: life, color, size, kind, target, t: 0 });
  },

  spark(x, y, color) {
    if (this.parts.length >= this.MAX_PARTS) return;
    this.parts.push({ x, y, vx: rand(-10, 10), vy: rand(-40, -15), life: 0.7, max: 0.7, color, size: rand(2, 3.5), g: 0, drag: 1, kind: 'spark' });
  },

  ring(x, y, color, radius = 60, life = 0.45) {
    this.parts.push({ x, y, vx: 0, vy: 0, life, max: life, color, size: radius, kind: 'ring', g: 0, drag: 0 });
  },

  text(x, y, str, color = '#fff', size = 16, opt = {}) {
    if (opt.minor && this.texts.length > 35) return;
    if (this.texts.length >= this.MAX_TEXTS) this.texts.shift();
    const life = opt.big ? 1.6 : 1.05;
    this.texts.push({ x, y, y0: y, str, color, size, life, max: life, vy: opt.big ? -45 : -70, big: !!opt.big });
  },

  shake(a) { this.trauma = Math.min(1, this.trauma + a); },

  offset() {
    const s = this.trauma * this.trauma * 18;
    return s < 0.05 ? [0, 0] : [rand(-s, s), rand(-s, s)];
  },

  update(dt) {
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    const ps = this.parts;
    let w = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      if (p.target) {
        p.t += dt;
        const tx = p.target.x, ty = p.target.y;
        const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
        const pull = 1400 + p.t * 5000;
        p.vx += (dx / d) * pull * dt; p.vy += (dy / d) * pull * dt;
        const damp = Math.pow(0.03, dt); p.vx *= damp; p.vy *= damp;
        if (d < 14) continue; // hedefe ulaştı
      } else {
        p.vy += p.g * dt;
        const damp = Math.exp(-p.drag * dt); p.vx *= damp; p.vy *= damp;
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
      ps[w++] = p;
    }
    ps.length = w;

    const ts = this.texts;
    w = 0;
    for (let i = 0; i < ts.length; i++) {
      const t = ts[i];
      t.life -= dt;
      if (t.life <= 0) continue;
      t.y += t.vy * dt; t.vy *= Math.exp(-2.2 * dt);
      ts[w++] = t;
    }
    ts.length = w;
  },

  // 3D modda: partiküller yerden biraz yukarıda, yazılar yükselerek ekrana izdüşürülür
  draw3D(ctx, P) {
    for (const p of this.parts) {
      const q = P(p.x, p.kind === 'ring' ? 3 : 18, p.y);
      if (!q) continue;
      const [x, y, k] = q;
      const a = clamp(p.life / p.max, 0, 1);
      ctx.globalAlpha = a;
      if (p.kind === 'ring') {
        const r = p.size * (0.3 + (1 - a) * 0.9);
        ctx.strokeStyle = p.color; ctx.lineWidth = (4 * a + 1) * Math.min(1.5, k * 1.5);
        ctx.beginPath(); ctx.ellipse(x, y, r * k, r * k * 0.45, 0, 0, TAU); ctx.stroke();
        continue;
      }
      const s = Math.max(1, p.size * k * (p.kind === 'coin' ? 1.4 : 1.2));
      ctx.fillStyle = p.color;
      if (p.kind === 'coin' || p.kind === 'spark') { ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fill(); }
      else if (p.kind === 'suck') {
        ctx.strokeStyle = p.color; ctx.lineWidth = 2;
        const q2 = P(p.x - p.vx * 0.04, 18, p.y - p.vy * 0.04);
        if (q2) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(q2[0], q2[1]); ctx.stroke(); }
      } else { ctx.beginPath(); ctx.arc(x, y, s * 0.6, 0, TAU); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (const t of this.texts) {
      const q = P(t.x, 55 + (t.y0 - t.y), t.y0);
      if (!q) continue;
      const age = t.max - t.life;
      const pop = age < 0.15 ? 1 + 0.5 * (1 - age / 0.15) : 1;
      const size = t.size * pop * clamp(q[2] * 1.7, 0.55, 1.5);
      ctx.globalAlpha = clamp(t.life / 0.35, 0, 1);
      ctx.font = `900 ${size}px "Segoe UI", system-ui, sans-serif`;
      ctx.lineWidth = t.big ? 6 : 4;
      ctx.strokeStyle = 'rgba(10,15,20,.8)';
      ctx.strokeText(t.str, q[0], q[1]);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, q[0], q[1]);
    }
    ctx.globalAlpha = 1;
  },

  draw(ctx) {
    for (const p of this.parts) {
      const a = clamp(p.life / p.max, 0, 1);
      ctx.globalAlpha = a;
      if (p.kind === 'coin') {
        ctx.fillStyle = '#b07800'; circle(ctx, p.x, p.y + 1, p.size); ctx.fill();
        ctx.fillStyle = p.color; circle(ctx, p.x, p.y, p.size); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.7)'; circle(ctx, p.x - p.size * 0.3, p.y - p.size * 0.3, p.size * 0.35); ctx.fill();
      } else if (p.kind === 'ring') {
        const k = 1 - a;
        ctx.strokeStyle = p.color; ctx.lineWidth = 4 * a + 1;
        circle(ctx, p.x, p.y, p.size * (0.3 + k * 0.9)); ctx.stroke();
      } else if (p.kind === 'spark') {
        ctx.fillStyle = p.color;
        const s = p.size * a;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s * 2); ctx.lineTo(p.x + s * 0.5, p.y - s * 0.5); ctx.lineTo(p.x + s * 2, p.y);
        ctx.lineTo(p.x + s * 0.5, p.y + s * 0.5); ctx.lineTo(p.x, p.y + s * 2); ctx.lineTo(p.x - s * 0.5, p.y + s * 0.5);
        ctx.lineTo(p.x - s * 2, p.y); ctx.lineTo(p.x - s * 0.5, p.y - s * 0.5); ctx.closePath(); ctx.fill();
      } else if (p.kind === 'suck') {
        ctx.strokeStyle = p.color; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04); ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        const s = p.size * (0.4 + 0.6 * a);
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const t of this.texts) {
      const age = t.max - t.life;
      const a = clamp(t.life / 0.35, 0, 1);
      const pop = age < 0.15 ? 1 + 0.5 * (1 - age / 0.15) : 1;
      const size = t.size * pop;
      ctx.globalAlpha = a;
      ctx.font = `900 ${size}px "Segoe UI", system-ui, sans-serif`;
      ctx.lineWidth = t.big ? 6 : 4;
      ctx.strokeStyle = 'rgba(10,15,20,.8)';
      ctx.strokeText(t.str, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  },
};

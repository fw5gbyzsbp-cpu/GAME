'use strict';
/* =========================================================
 *  SPRITE'LAR — çöpler bir kez offscreen canvas'a çizilip önbelleğe alınır
 * ========================================================= */
const TRASH_DRAW = {
  paper(g, s, rnd) {
    const n = 11;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, r = s * (0.68 + rnd() * 0.38);
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.closePath();
    g.fillStyle = '#f7f5ee'; g.fill();
    g.strokeStyle = '#b9b29b'; g.lineWidth = 1.3; g.stroke();
    g.strokeStyle = 'rgba(150,140,115,.6)'; g.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo(rand(-s * .2, s * .2), rand(-s * .2, s * .2));
      g.lineTo(Math.cos(i * 1.7) * s * .65, Math.sin(i * 1.7) * s * .65);
      g.stroke();
    }
  },
  bottle(g, s) {
    const L = s * 2.1, W = s * 0.95;
    roundRectPath(g, -W / 2, -L / 2 + s * 0.4, W, L - s * 0.4, W * 0.4);
    g.fillStyle = 'rgba(140,205,255,.92)'; g.fill();
    g.strokeStyle = '#3f86bd'; g.lineWidth = 1.3; g.stroke();
    roundRectPath(g, -W * 0.22, -L / 2 + 1, W * 0.44, s * 0.55, 2);
    g.fillStyle = 'rgba(140,205,255,.92)'; g.fill(); g.stroke();
    roundRectPath(g, -W * 0.3, -L / 2 - 2, W * 0.6, 4.5, 1.5);
    g.fillStyle = '#1d5fa8'; g.fill();
    g.fillStyle = '#2e86de'; g.fillRect(-W / 2, -s * 0.05, W, s * 0.62);
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(-W * 0.22, -L / 2 + s * 0.7); g.lineTo(-W * 0.22, L / 2 - 4); g.stroke();
  },
  can(g, s) {
    const W = s * 1.15, L = s * 1.8;
    const gr = g.createLinearGradient(-W / 2, 0, W / 2, 0);
    gr.addColorStop(0, '#a3132a'); gr.addColorStop(0.45, '#ff5b6b'); gr.addColorStop(1, '#b8182e');
    roundRectPath(g, -W / 2, -L / 2, W, L, 3);
    g.fillStyle = gr; g.fill();
    g.fillStyle = '#d6dbe0';
    g.fillRect(-W / 2, -L / 2, W, 3); g.fillRect(-W / 2, L / 2 - 3, W, 3);
    g.strokeStyle = '#fff'; g.lineWidth = 1.8;
    g.beginPath();
    for (let x = -W / 2; x <= W / 2; x += 1) {
      const y = Math.sin(x * 0.6) * 2.5;
      x === -W / 2 ? g.moveTo(x, y) : g.lineTo(x, y);
    }
    g.stroke();
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1;
    roundRectPath(g, -W / 2, -L / 2, W, L, 3); g.stroke();
  },
  glass(g, s) {
    const L = s * 2.3, W = s * 1.05;
    roundRectPath(g, -W / 2, -L / 2 + s * 0.75, W, L - s * 0.75, W * 0.45);
    g.fillStyle = 'rgba(46,160,92,.93)'; g.fill();
    g.strokeStyle = '#1b6b3a'; g.lineWidth = 1.3; g.stroke();
    roundRectPath(g, -W * 0.18, -L / 2, W * 0.36, s * 0.85, 2);
    g.fill(); g.stroke();
    g.fillStyle = '#f2e8cf'; g.fillRect(-W / 2 + 1, s * 0.05, W - 2, s * 0.55);
    g.strokeStyle = 'rgba(255,255,255,.65)'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(-W * 0.24, -L / 2 + s * 1.0); g.lineTo(-W * 0.24, L / 2 - 4); g.stroke();
  },
  cardboard(g, s) {
    const B = s * 1.75;
    roundRectPath(g, -B / 2, -B / 2, B, B, 2.5);
    g.fillStyle = '#c99a63'; g.fill();
    g.strokeStyle = '#8a6236'; g.lineWidth = 1.5; g.stroke();
    g.strokeStyle = '#a77b47'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(-B / 2, -B / 2); g.lineTo(0, -2); g.lineTo(B / 2, -B / 2);
    g.moveTo(-B / 2, B / 2); g.lineTo(0, 2); g.lineTo(B / 2, B / 2); g.stroke();
    g.fillStyle = 'rgba(232,212,168,.9)'; g.fillRect(-B / 2, -3, B, 6);
    g.fillStyle = '#6b4a26'; g.font = `bold ${s * 0.6}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('↑↑', B * 0.25, B * 0.28);
  },
  scrap(g, s, rnd) {
    const n = 9;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, r = s * (i % 2 ? 0.6 + rnd() * 0.2 : 0.9 + rnd() * 0.2);
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.closePath();
    const gr = g.createLinearGradient(-s, -s, s, s);
    gr.addColorStop(0, '#c3ccd5'); gr.addColorStop(1, '#5d6b78');
    g.fillStyle = gr; g.fill();
    g.strokeStyle = '#33404b'; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = 'rgba(160,82,45,.75)';
    circle(g, s * 0.3, s * 0.2, s * 0.22); g.fill();
    circle(g, -s * 0.35, -s * 0.15, s * 0.14); g.fill();
    g.fillStyle = '#e1e6eb';
    circle(g, -s * 0.1, s * 0.4, 2); g.fill();
    circle(g, s * 0.25, -s * 0.4, 2); g.fill();
  },
  ewaste(g, s) {
    roundRectPath(g, -s, -s * 0.75, s * 2, s * 1.5, 2.5);
    g.fillStyle = '#1e8a4f'; g.fill();
    g.strokeStyle = '#0d5c32'; g.lineWidth = 1.5; g.stroke();
    g.strokeStyle = '#ffd23f'; g.lineWidth = 1;
    g.beginPath();
    g.moveTo(-s * 0.9, -s * 0.4); g.lineTo(-s * 0.5, -s * 0.4); g.lineTo(-s * 0.35, -s * 0.2);
    g.moveTo(-s * 0.9, s * 0.45); g.lineTo(-s * 0.4, s * 0.45); g.lineTo(-s * 0.3, s * 0.25);
    g.moveTo(s * 0.9, s * 0.1); g.lineTo(s * 0.4, s * 0.1);
    g.moveTo(s * 0.9, -s * 0.5); g.lineTo(s * 0.55, -s * 0.5); g.lineTo(s * 0.4, -s * 0.3);
    g.stroke();
    g.fillStyle = '#1b1f24'; g.fillRect(-s * 0.35, -s * 0.32, s * 0.75, s * 0.64);
    g.fillStyle = '#9aa5b1';
    for (let i = 0; i < 4; i++) {
      g.fillRect(-s * 0.3 + i * s * 0.19, -s * 0.42, 2, 3);
      g.fillRect(-s * 0.3 + i * s * 0.19, s * 0.32, 2, 3);
    }
    g.fillStyle = '#3a86ff'; circle(g, s * 0.65, s * 0.45, 2.6); g.fill();
    g.fillStyle = '#ffbe0b'; circle(g, -s * 0.7, -s * 0.05, 2.2); g.fill();
    g.fillStyle = '#ff006e'; circle(g, s * 0.65, -s * 0.15, 1.8); g.fill();
  },
  gold(g, s) {
    g.beginPath();
    g.moveTo(-s, s * 0.55); g.lineTo(s, s * 0.55); g.lineTo(s * 0.68, -s * 0.55); g.lineTo(-s * 0.68, -s * 0.55); g.closePath();
    const gr = g.createLinearGradient(0, -s, 0, s);
    gr.addColorStop(0, '#fff1a8'); gr.addColorStop(0.5, '#ffd23f'); gr.addColorStop(1, '#e09400');
    g.fillStyle = gr; g.fill();
    g.strokeStyle = '#a86f00'; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = 'rgba(255,255,255,.55)';
    g.beginPath(); g.moveTo(-s * 0.55, -s * 0.45); g.lineTo(-s * 0.2, -s * 0.45); g.lineTo(-s * 0.45, s * 0.45); g.lineTo(-s * 0.8, s * 0.45); g.closePath(); g.fill();
    g.fillStyle = '#a86f00'; g.font = `900 ${s * 0.8}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('$', s * 0.2, s * 0.05);
  },
};

const Sprites = {
  cache: {},
  glow: {},
  shadow: null,
  build() {
    const SC = 2;
    for (const k in TRASH_TYPES) {
      const t = TRASH_TYPES[k];
      const box = Math.ceil(t.size * 3.4);
      const c = document.createElement('canvas');
      c.width = c.height = box * SC;
      const g = c.getContext('2d');
      g.scale(SC, SC); g.translate(box / 2, box / 2);
      g.lineJoin = 'round'; g.lineCap = 'round';
      TRASH_DRAW[k](g, t.size, mulberry32(k.length * 977 + 13));
      this.cache[k] = { c, box };
    }
    const mkGlow = (color) => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d');
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, hexA(color, 0.75)); gr.addColorStop(0.4, hexA(color, 0.3)); gr.addColorStop(1, hexA(color, 0));
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      return c;
    };
    this.glow.gold = mkGlow('#ffd23f');
    this.glow.cyan = mkGlow('#4cc9f0');
    const sh = document.createElement('canvas'); sh.width = sh.height = 64;
    const g = sh.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    this.shadow = sh;
  },
};

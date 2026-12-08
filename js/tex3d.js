'use strict';
/* =========================================================
 *  3D DOKULAR & GEOMETRİ YARDIMCILARI
 *  Tüm dokular canvas ile prosedürel üretilir (harici dosya yok).
 * ========================================================= */
const Tex = {
  cache: {},
  rnd: mulberry32(424242),

  noise(g, w, h, n, alpha, light = true) {
    for (let i = 0; i < n; i++) {
      const v = this.rnd();
      g.fillStyle = light ? `rgba(255,255,255,${alpha * v})` : `rgba(0,0,0,${alpha * v})`;
      g.fillRect(this.rnd() * w, this.rnd() * h, 1 + this.rnd() * 2, 1 + this.rnd() * 2);
    }
  },

  // canvas tabanlı, tekrar eden doku (aynı anahtar tek kez çizilir)
  base(key, w, h, draw, srgb = true) {
    if (this.cache[key]) return this.cache[key];
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 4;
    return (this.cache[key] = t);
  },

  // tekrar sayısı farklı kopyası (görüntü paylaşılır)
  rep(key, rx, ry) {
    const k = `${key}@${rx.toFixed(2)}x${ry.toFixed(2)}`;
    if (this.cache[k]) return this.cache[k];
    const b = this.cache[key] || this[key.split(':')[0]](...key.split(':').slice(1));
    const t = b.clone(); t.needsUpdate = true; t.repeat.set(rx, ry);
    return (this.cache[k] = t);
  },

  brick(col = '#9c4a33') {
    return this.base('brick:' + col, 256, 256, (g, w, h) => {
      g.fillStyle = '#b9b2a6'; g.fillRect(0, 0, w, h);
      const bh = 32, bw = 64;
      for (let r = 0; r < h / bh; r++) for (let c = -1; c < w / bw + 1; c++) {
        const x = c * bw + (r % 2 ? bw / 2 : 0);
        const cc = new THREE.Color(col).offsetHSL(0, 0, (this.rnd() - 0.5) * 0.08);
        g.fillStyle = '#' + cc.getHexString();
        g.fillRect(x + 2, r * bh + 2, bw - 4, bh - 4);
      }
      this.noise(g, w, h, 1500, 0.12, false);
    });
  },

  metal(col = '#c9ced6') {
    return this.base('metal:' + col, 128, 128, (g, w, h) => {
      g.fillStyle = col; g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 16) {
        const gr = g.createLinearGradient(x, 0, x + 16, 0);
        gr.addColorStop(0, 'rgba(0,0,0,.22)'); gr.addColorStop(0.5, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(0,0,0,.22)');
        g.fillStyle = gr; g.fillRect(x, 0, 16, h);
      }
      this.noise(g, w, h, 300, 0.08, false);
      g.fillStyle = 'rgba(120,80,40,.10)';
      for (let i = 0; i < 6; i++) g.fillRect(this.rnd() * w, h - this.rnd() * 30, 3, 30);
    });
  },

  concrete(col = '#a7aaa8') {
    return this.base('concrete:' + col, 256, 256, (g, w, h) => {
      g.fillStyle = col; g.fillRect(0, 0, w, h);
      this.noise(g, w, h, 4000, 0.14, false); this.noise(g, w, h, 2000, 0.12, true);
      g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 2;
      g.strokeRect(0, 0, w, h);
    });
  },

  roof() {
    return this.base('roof', 128, 128, (g, w, h) => {
      g.fillStyle = '#55595e'; g.fillRect(0, 0, w, h);
      this.noise(g, w, h, 2500, 0.25, false); this.noise(g, w, h, 1200, 0.15, true);
    });
  },

  shingle(col = '#8d2f23') {
    return this.base('shingle:' + col, 128, 128, (g, w, h) => {
      g.fillStyle = col; g.fillRect(0, 0, w, h);
      for (let r = 0; r < 8; r++) {
        g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, r * 16 + 13, w, 3);
        for (let c = 0; c < 9; c++) { g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(c * 16 + (r % 2 ? 8 : 0), r * 16, 2, 16); }
      }
      this.noise(g, w, h, 800, 0.15, true);
    });
  },

  // pencereli cephe: duvar rengi + pencere ızgarası; ikinci doku: gece ışığı maskesi
  facade(wall = '#d9d4c7', style = 'office') {
    const key = `facade:${wall}:${style}`;
    if (this.cache[key]) return this.cache[key];
    const draw = (g, w, h, mask) => {
      g.fillStyle = mask ? '#000' : wall; g.fillRect(0, 0, w, h);
      if (!mask) { this.noise(g, w, h, 600, 0.07, false); }
      const wx = style === 'house' ? 34 : 20, wy = style === 'house' ? 30 : 26, ww = style === 'house' ? 60 : 88, wh = style === 'house' ? 66 : 64;
      if (mask) {
        g.fillStyle = this.rnd() < 0.7 ? '#ffd9a0' : '#222'; g.fillRect(wx, wy, ww, wh);
        return;
      }
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
      const gr = g.createLinearGradient(wx, wy, wx + ww, wy + wh);
      gr.addColorStop(0, '#9cc3dc'); gr.addColorStop(0.5, '#3b5b78'); gr.addColorStop(1, '#6d8fa8');
      g.fillStyle = gr; g.fillRect(wx, wy, ww, wh);
      g.fillStyle = '#e9ecef'; g.fillRect(wx + ww / 2 - 2, wy, 4, wh); g.fillRect(wx, wy + wh / 2 - 2, ww, 4);
      g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.moveTo(wx, wy); g.lineTo(wx + ww * 0.4, wy); g.lineTo(wx, wy + wh * 0.5); g.fill();
      g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(wx - 6, wy + wh + 4, ww + 12, 6);
    };
    const t = this.base(key, 128, 128, (g, w, h) => draw(g, w, h, false));
    this.base(key + ':mask', 128, 128, (g, w, h) => draw(g, w, h, true), false);
    return t;
  },

  rollup() {
    return this.base('rollup', 128, 128, (g, w, h) => {
      g.fillStyle = '#8d99ae'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 8) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, y + 6, w, 2); g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(0, y, w, 1); }
      g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h);
    });
  },

  wood() {
    return this.base('wood', 128, 64, (g, w, h) => {
      g.fillStyle = '#9c6644'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(60,30,10,${0.1 + this.rnd() * 0.2})`; g.beginPath(); const y = this.rnd() * h; g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + 3, w * 0.6, y - 3, w, y); g.stroke(); }
    });
  },

  bark() {
    return this.base('bark', 64, 128, (g, w, h) => {
      g.fillStyle = '#6b4a35'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(30,18,10,${0.2 + this.rnd() * 0.3})`; g.fillRect(this.rnd() * w, 0, 2 + this.rnd() * 3, h); }
      this.noise(g, w, h, 300, 0.2, true);
    });
  },

  solar() {
    return this.base('solar', 128, 128, (g, w, h) => {
      g.fillStyle = '#c0c7d0'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) {
        const gr = g.createLinearGradient(0, y * 32, 0, y * 32 + 30);
        gr.addColorStop(0, '#1e3a8a'); gr.addColorStop(1, '#0f1d4a');
        g.fillStyle = gr; g.fillRect(x * 21 + 2, y * 32 + 2, 19, 29);
      }
    });
  },

  sky() {
    return this.base('sky', 4, 256, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#2f6ea8'); gr.addColorStop(0.45, '#8ecae6'); gr.addColorStop(0.5, '#cfe8f3'); gr.addColorStop(1, '#cfe8f3');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
  },

  smoke() {
    return this.base('smoke', 64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(235,235,235,.75)'); gr.addColorStop(0.6, 'rgba(210,210,210,.3)'); gr.addColorStop(1, 'rgba(200,200,200,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    });
  },

  glow() {
    return this.base('glow', 64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,236,190,1)'); gr.addColorStop(0.3, 'rgba(255,210,140,.45)'); gr.addColorStop(1, 'rgba(255,200,120,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    });
  },

  grain() {
    return this.base('grain', 256, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      this.noise(g, w, h, 6000, 0.22, false); this.noise(g, w, h, 3000, 0.18, true);
    });
  },
};

/* ---------- geometri yardımcıları ---------- */
// parça listesi → tek geometri (köşe renkli); InstancedMesh ve tek çizim çağrısı için
function mergeParts(parts) {
  const pos = [], nor = [], col = [];
  for (const { geo, color, s = [1, 1, 1], p = [0, 0, 0], r = [0, 0, 0] } of parts) {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone());
    g.scale(s[0], s[1], s[2]);
    if (r[0]) g.rotateX(r[0]); if (r[1]) g.rotateY(r[1]); if (r[2]) g.rotateZ(r[2]);
    g.translate(p[0], p[1], p[2]);
    const pa = g.attributes.position.array, na = g.attributes.normal.array, c = new THREE.Color(color);
    for (let i = 0; i < pa.length; i++) { pos.push(pa[i]); nor.push(na[i]); }
    for (let i = 0; i < pa.length / 3; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

// köşeleri tutarlı biçimde boz (buruşuk kağıt, kaya)
function jitterGeo(geo, amt, seed = 1) {
  const r = mulberry32(seed), map = {}, a = geo.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const k = `${a.getX(i).toFixed(3)},${a.getY(i).toFixed(3)},${a.getZ(i).toFixed(3)}`;
    if (!map[k]) map[k] = [1 + (r() - 0.5) * amt, 1 + (r() - 0.5) * amt, 1 + (r() - 0.5) * amt];
    const m = map[k];
    a.setXYZ(i, a.getX(i) * m[0], a.getY(i) * m[1], a.getZ(i) * m[2]);
  }
  geo.computeVertexNormals();
  return geo;
}

// üçgen prizma (beşik çatı): taban y=0, tepe y=1, z ekseni boyunca uzunluk 1, genişlik 1
function roofGeo() {
  const s = new THREE.Shape();
  s.moveTo(-0.5, 0); s.lineTo(0.5, 0); s.lineTo(0, 1); s.lineTo(-0.5, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  g.translate(0, 0, -0.5);
  return g;
}

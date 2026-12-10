'use strict';
/* =========================================================
 *  3D GÖRÜNÜM — Three.js ile oyun dünyasının 3 boyutlu çizimi
 *  Oyun mantığı aynen 2D koordinatlarda çalışır:
 *    dünya (x, y)  →  three (x, yükseklik, y)
 *    2D açı a      →  rotation.y = -a   (modeller +x yönüne bakar)
 *  Ölçek: ~32 birim ≈ 1 metre (insan ≈ 64 birim).
 *  Kamera modları: 0 = 3. şahıs (arkadan), 1 = 1. şahıs (kabin), 2 = klasik 2D
 * ========================================================= */
const VIEW_NAMES = ['🎥 3. Şahıs', '👀 1. Şahıs', '🗺️ 2D Üstten'];
const TRUCK_SCALE = 1.3;
const WALK_SCALE = 0.62;   // insan ≈ 1.8 m (1 m ≈ 21 birim)

const View3D = {
  ok: false, mode: 0,
  renderer: null, scene: null, camera: null, canvas: null,
  yaw: 0, pitch: 0.38, lookOff: 0, lookIdle: 9, zoom: 1, lastT: 0, snapNext: true,
  zoneKey: null, facKey: '', meshes: new Map(),
  glowPool: [], mats: {}, geos: {},
  nightMats: [], lampGlows: [], smokers: [], smoke: [], smokeT: 0,

  get active() { return this.ok && (this.mode < 2 || Home.inside); },

  init() {
    this.mode = clamp(Game.S.view | 0, 0, 2);
    if (typeof THREE === 'undefined') { this.mode = 2; return; }
    if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false; // hex renkleri sRGB olarak yorumla
    try {
      const c = document.createElement('canvas');
      c.id = 'gl';
      document.body.insertBefore(c, document.body.firstChild);
      this.canvas = c;
      const r = new THREE.WebGLRenderer({ canvas: c, antialias: true, powerPreference: 'high-performance' });
      r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      r.shadowMap.enabled = true;
      r.shadowMap.type = THREE.PCFSoftShadowMap;
      r.outputEncoding = THREE.sRGBEncoding;
      r.toneMapping = THREE.ACESFilmicToneMapping;
      r.toneMappingExposure = 1.0;
      this.renderer = r;
    } catch (e) {
      console.warn('WebGL yok, 2D moda geçiliyor', e);
      this.mode = 2; return;
    }
    this.ok = true;
    const S = this.scene = new THREE.Scene();
    S.fog = new THREE.Fog(0xcfe8f3, 900, 2800);
    this.camera = new THREE.PerspectiveCamera(60, 1, 4, 13000);
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    // gökyüzü kubbesi
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(6000, 24, 16),
      new THREE.MeshBasicMaterial({ map: Tex.sky(), side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
    S.add(this.sky);

    // ışıklar
    this.hemi = new THREE.HemisphereLight(0xdff1ff, 0x5a6b45, 0.75);
    S.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xfff0d6, 2.0);
    sun.castShadow = true;
    const small = Math.min(window.innerWidth, window.innerHeight) < 600;
    sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    const sc = sun.shadow.camera;
    sc.left = -700; sc.right = 700; sc.top = 700; sc.bottom = -700; sc.near = 10; sc.far = 3000;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
    S.add(sun); S.add(sun.target);
    this.stationLight = new THREE.PointLight(0xffe2b0, 0, 600, 1.4);
    this.stationLight.position.set(STATION.x, 110, STATION.y);
    S.add(this.stationLight);
    this.facLight = new THREE.PointLight(0xffd9a0, 0, 900, 1.4);
    this.facLight.position.set(STATION.x, 260, STATION.y);
    S.add(this.facLight);

    this.buildShared();
    this.buildStatic();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    // fare tekerleği: yakınlaştır (olaylar üstteki 2D tuvale gelir)
    document.getElementById('game').addEventListener('wheel', e => { if (this.active) { this.zoom = clamp(this.zoom * (e.deltaY > 0 ? 1.1 : 0.9), 0.55, 2.2); e.preventDefault(); } }, { passive: false });
    this.applyMode();
  },

  resize() {
    if (!this.ok) return;
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
    this.camera.aspect = w / h;
    const f = (typeof Settings !== 'undefined' && Settings.v) ? Settings.v.fov : 60;
    this.camera.fov = w < h ? f + 12 : f;
    this.camera.updateProjectionMatrix();
  },

  cycle() {
    if (!this.ok) { UI.toast('3D desteklenmiyor', 'Tarayıcın WebGL açmıyor'); return; }
    this.mode = (this.mode + 1) % 3;
    Game.S.view = this.mode;
    this.applyMode();
    this.snapNext = true;
    UI.toast(VIEW_NAMES[this.mode], this.mode === 2 ? 'Klasik üstten görünüm' : 'V: kamera · fare tekerleği: yakınlaştır');
  },

  applyMode() {
    if (!this.ok) return;
    this.canvas.style.display = this.mode < 2 ? 'block' : 'none';
    document.body.classList.toggle('is3d', this.mode < 2);
    const b = document.getElementById('btnView');
    if (b) b.textContent = ['🎥', '👀', '🗺️'][this.mode];
  },

  /* ---------- malzemeler ---------- */
  // PBR malzeme (önbellekli): pürüzlülük, metaliklik
  std(color, rough = 0.8, metal = 0, extra) {
    const key = `${color}|${rough}|${metal}|${extra ? JSON.stringify(extra) : ''}`;
    if (!this.mats[key]) this.mats[key] = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: rough, metalness: metal }, extra || {}));
    return this.mats[key];
  },
  // dokulu malzeme; tile = dokunun kaç birimde bir tekrar ettiği
  tex(key, w, h, tile, opt = {}) {
    const rx = Math.max(1, Math.round(w / tile)), ry = Math.max(1, Math.round(h / tile));
    const k = `T|${key}|${rx}|${ry}|${JSON.stringify(opt)}`;
    if (this.mats[k]) return this.mats[k];
    const m = new THREE.MeshStandardMaterial(Object.assign({ map: Tex.rep(key, rx, ry), roughness: 0.85, metalness: 0 }, opt));
    if (key.startsWith('facade')) {
      m.emissiveMap = Tex.rep(key + ':mask', rx, ry);
      m.emissive = new THREE.Color('#ffcf8a');
      m.emissiveIntensity = 0;
      this.nightMats.push(m);
    }
    return (this.mats[k] = m);
  },
  glass() { return this.std('#20374d', 0.08, 0.6); },

  buildShared() {
    const G = this.geos;
    G.box = new THREE.BoxGeometry(1, 1, 1);
    G.cyl = new THREE.CylinderGeometry(1, 1, 1, 20);
    G.cyl8 = new THREE.CylinderGeometry(1, 1, 1, 8);
    G.taper = new THREE.CylinderGeometry(0.6, 1, 1, 10);
    G.cone = new THREE.ConeGeometry(1, 1, 16);
    G.sph = new THREE.SphereGeometry(1, 18, 12);
    G.wheel = new THREE.CylinderGeometry(1, 1, 1, 20).rotateX(Math.PI / 2);
    G.ring = new THREE.RingGeometry(0.94, 1, 72).rotateX(-Math.PI / 2);
    G.disc = new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2);
    G.torus = new THREE.TorusGeometry(1, 0.4, 10, 22).rotateX(Math.PI / 2);
    G.roof = roofGeo();
    const cab = new THREE.BoxGeometry(1, 1, 1), a = cab.attributes.position;
    for (let i = 0; i < a.count; i++) if (a.getY(i) > 0) { a.setX(i, a.getX(i) * 0.62); a.setZ(i, a.getZ(i) * 0.88); }
    cab.computeVertexNormals();
    G.cabin = cab;
    G.foliage = [0, 1, 2].map(k => jitterGeo(new THREE.IcosahedronGeometry(1, 1), 0.35, 11 + k));
    G.rock = jitterGeo(new THREE.IcosahedronGeometry(1, 1), 0.5, 99);
  },

  part(geo, mat, sx, sy, sz, x = 0, y = 0, z = 0, shadow = true) {
    const m = new THREE.Mesh(typeof geo === 'string' ? this.geos[geo] : geo, typeof mat === 'string' ? this.std(mat) : mat);
    m.scale.set(sx, sy, sz); m.position.set(x, y, z);
    m.castShadow = shadow; m.receiveShadow = true;
    return m;
  },

  // dört yanı dokulu kutu (taban y'de): wall = doku anahtarı ya da malzeme
  block(w, h, d, wall, tile, roof, x = 0, y = 0, z = 0) {
    const isKey = typeof wall === 'string';
    const mx = isKey ? this.tex(wall, d, h, tile) : wall;   // +x / -x yüzleri (genişlik = d)
    const mz = isKey ? this.tex(wall, w, h, tile) : wall;   // +z / -z yüzleri (genişlik = w)
    const mr = roof || this.tex('roof', w, d, 80);
    const m = new THREE.Mesh(this.geos.box, [mx, mx, mr, mr, mz, mz]);
    m.scale.set(w, h, d); m.position.set(x, y + h / 2, z);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  },

  textTexture(lines, opt = {}) {
    const c = document.createElement('canvas');
    const w = opt.w || 256, h = opt.h || 128;
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (opt.bg) {
      g.fillStyle = opt.bg; roundRectPath(g, 4, 4, w - 8, h - 8, opt.radius ?? 18); g.fill();
      if (opt.border) { g.strokeStyle = opt.border; g.lineWidth = 6; g.stroke(); }
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const n = lines.length;
    lines.forEach((ln, i) => {
      const fs = (opt.size || 54) * (i === 0 ? 1 : 0.62);
      g.font = `900 ${fs}px "Segoe UI", system-ui, sans-serif`;
      g.fillStyle = opt.color || '#fff';
      if (opt.stroke) { g.lineWidth = 8; g.strokeStyle = opt.stroke; g.strokeText(ln, w / 2, h * (i + 0.5) / n); }
      g.fillText(ln, w / 2, h * (i + 0.5) / n);
    });
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 4;
    return t;
  },

  label(lines, scale = 90, opt = {}) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.textTexture(lines, opt), transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    const w = opt.w || 256, h = opt.h || 128;
    sp.scale.set(scale, scale * h / w, 1);
    return sp;
  },

  // binaya asılı tabela (gece hafif ışıklı)
  sign(text, w, h, opt = {}) {
    const ph = Math.round(1024 * h / w);
    const map = this.textTexture([text], Object.assign({ w: 1024, h: ph, size: Math.round(ph * 0.6), bg: '#1b4332', color: '#ffffff', radius: 8 }, opt));
    const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.5, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0, transparent: true });
    this.nightMats.push(mat);
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  },

  /* ---------- araçlar ve karakter ---------- */
  makeTruck(mega, paint, ai = false) {
    const g = new THREE.Group(), inner = new THREE.Group();
    g.add(inner);
    const L = mega ? 1.1 : 1;
    const body = new THREE.MeshStandardMaterial({ color: paint, roughness: 0.42, metalness: 0.25 });
    const cab = this.std('#f1f3f5', 0.4, 0.2);
    const P = (geo, mat, sx, sy, sz, x, y, z) => { const m = this.part(geo, mat, sx, sy, sz, x, y, z); inner.add(m); return m; };
    const dark = this.std('#25282c', 0.7, 0.3), steel = this.std('#9aa0a6', 0.35, 0.8), rubber = this.std('#151515', 0.95);
    P('box', dark, 112 * L, 8, 30, -2, 14, 0);                                  // şasi
    // kabin
    P('box', cab, 30, 28, 46, 40 * L, 30, 0);
    P('box', cab, 26, 20, 44, 38 * L, 54, 0);
    P('box', this.glass(), 1, 16, 38, 51.2 * L, 54, 0);                          // ön cam
    P('box', this.glass(), 18, 13, 1, 39 * L, 55, 22.2);
    P('box', this.glass(), 18, 13, 1, 39 * L, 55, -22.2);
    P('box', this.std('#2b2f33', 0.5, 0.6), 2, 14, 30, 55.2 * L, 28, 0);       // ızgara
    for (let k = -2; k <= 2; k++) P('box', steel, 2.4, 1.2, 28, 55.6 * L, 28 + k * 2.6, 0);
    P('box', steel, 4, 6, 48, 57 * L, 13, 0);                                  // tampon
    const hl = this.std('#fff7d6', 0.2, 0, { emissive: '#fff1b8', emissiveIntensity: 1.2 });
    P('box', hl, 1.5, 6, 9, 56 * L, 24, 17); P('box', hl, 1.5, 6, 9, 56 * L, 24, -17);
    for (const s of [1, -1]) {                                                 // aynalar
      P('box', dark, 3, 2, 8, 50 * L, 52, s * 26);
      P('box', dark, 2, 12, 6, 50 * L, 50, s * 30);
    }
    P('cyl', steel, 6, 22, 6, 28 * L, 18, -18).rotation.z = Math.PI / 2;      // yakıt deposu
    const bar = P('box', new THREE.MeshStandardMaterial({ color: '#ff9f1c', roughness: 0.3, emissive: '#ff8c00', emissiveIntensity: 1 }), 8, 4, 30, 38 * L, 66, 0);
    // sıkıştırıcı kasa
    P('box', body, 68 * L, 50, 48, -14 * L, 45, 0);
    P('box', body, 64 * L, 6, 42, -14 * L, 73, 0);
    for (let k = 0; k < 4; k++) P('box', body, 3, 50, 49.4, (-40 + k * 17) * L, 45, 0);   // nervürler
    P('box', this.std('#ffd166', 0.3, 0.1, { emissive: '#ffd166', emissiveIntensity: 0.15 }), 68 * L, 4, 49.8, -14 * L, 30, 0);
    // arka hazne
    P('box', this.std('#3b3f44', 0.55, 0.4), 18, 46, 48, -56 * L, 40, 0);
    P('box', this.std('#0b0c0d', 0.9), 1, 22, 38, -65.2 * L, 32, 0);
    const tl = this.std('#c1121f', 0.3, 0, { emissive: '#ff1f1f', emissiveIntensity: 0.6 });
    P('box', tl, 1, 8, 6, -65.4 * L, 20, 19); P('box', tl, 1, 8, 6, -65.4 * L, 20, -19);
    // logo
    const logoMat = this.mats.truckLogo || (this.mats.truckLogo = new THREE.MeshStandardMaterial({ map: this.textTexture(['♻️'], { w: 128, h: 128, size: 96 }), transparent: true, roughness: 0.5 }));
    for (const s of [1, -1]) {
      const lg = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), logoMat);
      lg.position.set(-14 * L, 50, s * 25); if (s < 0) lg.rotation.y = Math.PI;
      inner.add(lg);
    }
    // tekerlekler
    const front = [], wheels = [];
    for (const [x, z] of [[34 * L, 22], [34 * L, -22], [-30 * L, 22], [-30 * L, -22], [-48 * L, 22], [-48 * L, -22]]) {
      const piv = new THREE.Group(); piv.position.set(x, 12, z);
      const spin = new THREE.Group(); piv.add(spin);
      spin.add(this.part('wheel', rubber, 12, 12, 10));
      spin.add(this.part('wheel', steel, 6.5, 6.5, 10.6));
      for (let k = 0; k < 3; k++) { const b = this.part('box', dark, 1.5, 11, 10.8); b.rotation.z = k * Math.PI / 3; spin.add(b); }
      inner.add(piv); wheels.push(spin);
      if (x > 0) front.push(piv);
      P('box', dark, 26, 3, 12, x, 25, z * 1.02);                              // çamurluk
    }
    if (mega) {
      P('box', steel, 6, 26, 54, 64 * L, 26, 0);
      for (const s of [1, -1]) {
        P('box', this.std('#d62828', 0.35, 0.3), 16, 28, 14, 71 * L, 26, s * 24);
        P('box', steel, 16, 28, 6, 71 * L, 26, s * 13);
      }
      P('cyl', this.std('#4cc9f0', 0.3, 0, { emissive: '#4cc9f0', emissiveIntensity: 0.8 }), 4, 2, 4, 64 * L, 44, 0);
    }
    inner.scale.setScalar(ai ? 1.05 : TRUCK_SCALE);
    g.userData = { body, front, wheels, bar };
    return g;
  },

  // o verilirse sıradan bir mahalle sakini (yelek/baret yok, saç var)
  // o: mahalle sakini · w: oyuncunun giydikleri (S.wear)
  makeWalker(o, w) {
    const g = new THREE.Group();
    const W = w || {}, coat = W.body === 'raincoat' ? '#ffd60a' : W.body === 'thermal' ? '#3d5a80' : null;
    const skin = this.std(o ? o.skin : '#e0ac84', 0.7), pants = this.std(o ? o.pants : '#24344d', 0.85);
    const vest = o ? this.std(o.shirt, 0.85) : coat ? this.std(coat, W.body === 'raincoat' ? 0.3 : 0.9, 0.05) : this.std('#ff8a00', 0.6, 0, { emissive: '#ff6a00', emissiveIntensity: 0.08 });
    const shoe = W.feet === 'sneakers' ? this.std('#f8f9fa', 0.6) : W.feet === 'boots' ? this.std('#6b4f3a', 0.8) : this.std('#2b2b2b', 0.9);
    const glove = W.hands === 'gloves' ? this.std('#e9c46a', 0.9) : this.std('#3a5a40', 0.9);
    const refl = this.std('#e9ecef', 0.25, 0.4, { emissive: '#ffffff', emissiveIntensity: 0.15 });
    const legs = [], arms = [];
    for (const z of [4.2, -4.2]) {
      const piv = new THREE.Group(); piv.position.set(0, 27, z);
      piv.add(this.part('box', pants, 6.5, 24, 6.5, 0, -12, 0));
      piv.add(this.part('box', shoe, 9, W.feet === 'boots' ? 9 : 4, 7, 1.5, W.feet === 'boots' ? -22.5 : -25, 0));   // ayakkabı / bot
      g.add(piv); legs.push(piv);
    }
    g.add(this.part('box', this.std('#3d5a80', 0.8), 9, 8, 16, 0, 29, 0));         // kalça
    g.add(this.part('box', vest, coat ? 12 : 10.5, 19, coat ? 18.5 : 17, 0, 42, 0));  // yelek / mont
    if (coat) g.add(this.part('box', vest, 12.4, 12, 18.6, 0, 28, 0));              // montun eteği
    if (W.body === 'raincoat') g.add(this.part('sph', vest, 7.4, 5, 7.4, -2.5, 58, 0)); // kapüşon
    if (W.back === 'backpack') {
      const bp = this.std('#2a9d8f', 0.8);
      g.add(this.part('box', bp, 8, 20, 14, -9.5, 42, 0));
      g.add(this.part('box', this.std('#264653', 0.8), 3, 8, 11, -14, 36, 0));
    }
    if (!o && !coat) {
      g.add(this.part('box', refl, 10.8, 2.4, 17.4, 0, 38, 0));
      g.add(this.part('box', refl, 10.8, 2.4, 17.4, 0, 45, 0));
    }
    for (const z of [11, -11]) {
      const piv = new THREE.Group(); piv.position.set(0, 50, z);
      piv.add(this.part('box', vest, 5.5, 10, 5.5, 0, -5, 0));
      piv.add(this.part('box', skin, 4.6, 9, 4.6, 0, -14, 0));
      piv.add(this.part('box', glove, W.hands === 'gloves' ? 6.2 : 5.2, W.hands === 'gloves' ? 6 : 4, W.hands === 'gloves' ? 6.2 : 5.2, 0, -20, 0)); // eldiven
      g.add(piv); arms.push(piv);
    }
    g.add(this.part('cyl', skin, 3, 3, 3, 0, 52.5, 0));
    g.add(this.part('sph', skin, 6.2, 7, 6.2, 0, 59, 0));
    if (o) {
      const hair = this.std(o.hair, 0.9);
      g.add(this.part('sph', hair, 6.6, 4.2, 6.6, -0.6, 62.5, 0));
      if (o.female) g.add(this.part('box', hair, 4, 12, 11, -4.5, 57, 0));
    } else if (W.head === 'cap') {
      const cap = this.std('#e63946', 0.8);
      g.add(this.part('sph', cap, 6.8, 4, 6.8, 0, 63, 0));                             // şapka
      g.add(this.part('box', cap, 8, 1, 9, 6, 62, 0));                                 // siper
    } else {
      g.add(this.part('sph', this.std('#ffd60a', 0.35, 0.1), 7, 4.4, 7, 0, 63.5, 0)); // baret
      g.add(this.part('cyl', this.std('#ffd60a', 0.35, 0.1), 7.8, 1, 7.8, 0.8, 62, 0));
      if (W.head === 'headlamp') {
        g.add(this.part('box', this.std('#222', 0.5), 3, 3.4, 4, 7.2, 63.6, 0));
        g.add(this.part('box', this.std('#fff3c4', 0.2, 0, { emissive: '#fff3c4', emissiveIntensity: 3 }), 0.8, 2.4, 3, 8.8, 63.6, 0));
      }
    }
    g.add(this.part('box', this.std('#111', 0.3), 1, 1.4, 2, 6, 60, 2.2));
    g.add(this.part('box', this.std('#111', 0.3), 1, 1.4, 2, 6, 60, -2.2));
    const tool = new THREE.Group(); g.add(tool);
    let umb = null;
    if (W.acc === 'umbrella') {
      // açık şemsiye: sağ elde, başın üstünde (yalnız yağmurda görünür)
      umb = new THREE.Group();
      const cc = W.umbColor || '#e63946';
      umb.add(this.part('cyl', this.std('#2b2d42', 0.4, 0.6), 0.8, 48, 0.8, 0, 24, 0));
      const can = new THREE.Mesh(new THREE.ConeGeometry(26, 11, 8, 1, true), this.std(cc, 0.55, 0, { side: THREE.DoubleSide, flatShading: true }));
      can.position.y = 50; can.castShadow = true; umb.add(can);
      const rim = new THREE.Mesh(new THREE.ConeGeometry(26.5, 2, 8, 1, true), this.std('#ffffff', 0.6, 0, { side: THREE.DoubleSide }));
      rim.position.y = 45; umb.add(rim);
      umb.add(this.part('sph', this.std('#2b2d42', 0.4), 1.4, 1.4, 1.4, 0, 56.5, 0));
      umb.position.set(4, 30, -7); umb.visible = false; g.add(umb);
    }
    g.userData = { legs, arms, tool, toolTier: -1, umb };
    return g;
  },

  setWalkerTool(g, tier) {
    const u = g.userData;
    if (u.toolTier === tier) return;
    u.toolTier = tier;
    while (u.tool.children.length) u.tool.remove(u.tool.children[0]);
    const T = u.tool, steel = this.std('#9aa0a6', 0.35, 0.8);
    if (tier < 0) return;
    if (tier === 0) {
      const t = new THREE.Group(); t.position.set(4, 30, 11);
      t.add(this.part('box', this.std('#c1121f', 0.5), 34, 1.6, 1.6, 14, 0, -0.8));
      t.add(this.part('box', steel, 34, 1.6, 1.6, 14, 0, 0.8));
      t.rotation.z = -0.45; T.add(t);
    } else {
      // tekerlekli çöp konteyneri (240 L)
      const col = tier === 2 ? '#3d5a80' : '#2d6a4f';
      T.add(this.part('box', this.std(col, 0.6, 0.05), 24, 34, 24, 30, 21, 0));
      T.add(this.part('box', this.std(col, 0.55, 0.05), 27, 3, 27, 30, 39.5, 0));
      T.add(this.part('box', this.std('#f1faee', 0.5), 1, 10, 10, 42.2, 26, 0));
      for (const z of [10, -10]) T.add(this.part('wheel', this.std('#151515', 0.9), 5, 5, 4, 22, 5, z));
      T.add(this.part('box', this.std('#2b2d31', 0.6), 2, 2, 26, 17, 40, 0));
      T.add(this.part('box', steel, 14, 1.6, 1.6, 10, 36, 10));
      T.add(this.part('box', steel, 14, 1.6, 1.6, 10, 36, -10));
      if (tier === 2) {
        T.add(this.part('cyl', steel, 7, 12, 7, 30, 46, 0));
        T.add(this.part('cyl', this.std('#4cc9f0', 0.3, 0, { emissive: '#4cc9f0', emissiveIntensity: 1 }), 4, 3, 4, 30, 53, 0));
        const hose = this.part('cyl', this.std('#2b2d31', 0.8), 2.5, 34, 2.5, 42, 30, 8);
        hose.rotation.z = 0.9; T.add(hose);
      }
    }
  },

  makeCar(color, van) {
    const g = new THREE.Group(), L = van ? 1.12 : 1;
    const paint = this.std(color, 0.32, 0.35), dark = this.std('#1d1f22', 0.8), glass = this.glass();
    g.add(this.part('box', paint, 58 * L, 12, 27, 0, 12, 0));
    if (van) {
      g.add(this.part('box', paint, 46, 18, 26, -6, 27, 0));
      g.add(this.part('box', glass, 1, 10, 22, 17.2, 28, 0));
      g.add(this.part('box', glass, 12, 8, 26.4, 10, 29, 0));
    } else {
      g.add(this.part('cabin', paint, 30, 12, 26, -4, 24, 0));
      g.add(this.part('cabin', glass, 30.6, 9, 26.4, -4, 24, 0));
    }
    for (const [x, z] of [[17, 13.5], [17, -13.5], [-17, 13.5], [-17, -13.5]]) {
      g.add(this.part('wheel', this.std('#111', 0.95), 7, 7, 5, x * L, 7, z));
      g.add(this.part('wheel', this.std('#b0b5ba', 0.3, 0.9), 3.8, 3.8, 5.4, x * L, 7, z));
    }
    g.add(this.part('box', dark, 3, 5, 28, 29.5 * L, 9, 0));
    g.add(this.part('box', dark, 3, 5, 28, -29.5 * L, 9, 0));
    const hl = this.std('#fff7d6', 0.2, 0, { emissive: '#fff1b8', emissiveIntensity: 1 });
    g.add(this.part('box', hl, 1, 3.5, 6, 29.2 * L, 15, 9), this.part('box', hl, 1, 3.5, 6, 29.2 * L, 15, -9));
    const tl = this.std('#9d0208', 0.3, 0, { emissive: '#ff0000', emissiveIntensity: 0.5 });
    g.add(this.part('box', tl, 1, 3.5, 6, -29.2 * L, 15, 9), this.part('box', tl, 1, 3.5, 6, -29.2 * L, 15, -9));
    return g;
  },

  makeDrone() {
    const g = new THREE.Group();
    g.add(this.part('box', this.std('#e9ecef', 0.4, 0.3), 14, 5, 14, 0, 0, 0));
    g.add(this.part('sph', this.std('#4cc9f0', 0.2, 0, { emissive: '#4cc9f0', emissiveIntensity: 0.8 }), 3, 2, 3, 0, -3, 0));
    const rotors = [];
    for (const [x, z] of [[11, 11], [-11, 11], [11, -11], [-11, -11]]) {
      const arm = this.part('box', this.std('#2b2d31', 0.6), 15, 1.5, 1.5, x / 2, 1, z / 2);
      arm.rotation.y = -Math.atan2(z, x); g.add(arm);
      g.add(this.part('cyl', this.std('#2b2d31', 0.6), 1.5, 4, 1.5, x, 3, z));
      const r = this.part('box', this.std('#adb5bd', 0.5, 0.2), 16, 0.6, 2, x, 5, z, false);
      g.add(r); rotors.push(r);
    }
    g.userData.rotors = rotors;
    return g;
  },

  /* ---------- çevre ---------- */
  makeTree(s, seed) {
    const r = mulberry32(seed), g = new THREE.Group();
    const bark = this.tex('bark', 10, 60, 30);
    if (r() < 0.28) {
      // çam
      g.add(this.part('taper', bark, s * 0.16, s * 1.2, s * 0.16, 0, s * 0.6, 0));
      const c = ['#1f5130', '#2a6339', '#24593a'][Math.floor(r() * 3)];
      for (let k = 0; k < 4; k++) g.add(this.part('cone', this.std(c, 0.9), s * (1 - k * 0.2), s * 1.1, s * (1 - k * 0.2), 0, s * (1.1 + k * 0.65), 0));
      return g;
    }
    g.add(this.part('taper', bark, s * 0.2, s * 1.5, s * 0.2, 0, s * 0.75, 0));
    const b1 = this.part('cyl8', bark, s * 0.07, s * 0.8, s * 0.07, s * 0.2, s * 1.4, 0); b1.rotation.z = -0.7; g.add(b1);
    const greens = ['#3e7d3a', '#4a8f3f', '#356f33', '#5a9a46'];
    const n = 5 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const a = r() * TAU, d = s * (0.25 + r() * 0.45), rr = s * (0.55 + r() * 0.35);
      const m = this.part(this.geos.foliage[k % 3], this.std(greens[Math.floor(r() * 4)], 0.95, 0, { flatShading: true }),
        rr, rr * 0.85, rr, Math.cos(a) * d, s * (1.7 + r() * 0.7), Math.sin(a) * d);
      m.rotation.y = r() * TAU; g.add(m);
    }
    return g;
  },

  makeLamp() {
    const g = new THREE.Group(), steel = this.std('#5c636a', 0.45, 0.7);
    g.add(this.part('cyl8', steel, 2.4, 150, 2.4, 0, 75, 0));
    g.add(this.part('cyl8', steel, 4.5, 6, 4.5, 0, 3, 0));
    g.add(this.part('box', steel, 34, 2.4, 2.4, 15, 148, 0));
    g.add(this.part('box', this.lampMat, 14, 3, 9, 30, 146, 0, false));
    return g;
  },

  // harita çevresindeki binalar; +x yüzü haritaya bakar
  makeHouse(seed, style) {
    const r = mulberry32(seed), g = new THREE.Group();
    if (style === 'house') {
      const walls = ['#efe6d6', '#dfd3c3', '#f2e8cf', '#e9edc9', '#cfd8dc'][Math.floor(r() * 5)];
      const roofC = ['#8d2f23', '#5c4033', '#495057', '#7f4f24'][Math.floor(r() * 4)];
      const w = 190 + r() * 60, d = 140 + r() * 40, h = (r() < 0.6 ? 2 : 1) * 64;
      g.add(this.block(d, h, w, `facade:${walls}:house`, 64));
      const roof = this.part('roof', this.tex(`shingle:${roofC}`, w, d, 50), d + 18, 70, w + 18, 0, h, 0);
      g.add(roof);
      g.add(this.part('box', this.std('#5c4033', 0.7), 2, 48, 24, d / 2 + 1, 24, 0));        // kapı
      g.add(this.part('box', this.std('#adb5bd', 0.9), 20, 4, 30, d / 2 + 10, 2, 0));       // basamak
      g.add(this.part('box', this.tex('brick:#9c4a33', 14, 60, 40), 14, 60, 14, -d * 0.2, h + 35, w * 0.25));
      // bahçe çiti
      const fence = this.std('#f8f9fa', 0.7);
      for (let k = -4; k <= 4; k++) g.add(this.part('box', fence, 2, 18, 2, d / 2 + 55, 9, k * (w / 8)));
      g.add(this.part('box', fence, 1.5, 3, w + 4, d / 2 + 55, 14, 0));
      return g;
    }
    if (style === 'hut') {
      const c = ['#ff8fab', '#8ecae6', '#ffd166', '#b5e48c'][Math.floor(r() * 4)];
      g.add(this.block(80, 70, 90, this.tex('wood', 80, 70, 40, { color: c }), 40));
      const roof = this.part('roof', this.std('#e9ecef', 0.8), 104, 38, 96, 0, 70, 0); g.add(roof);
      g.add(this.part('box', this.std('#5c4033', 0.7), 2, 44, 26, 41, 22, 0));
      return g;
    }
    if (style === 'containers') {
      const cols = ['#9d0208', '#1d3557', '#2a9d8f', '#e76f51', '#6c757d', '#f4a261'];
      const n = 3 + Math.floor(r() * 4);
      for (let k = 0; k < n; k++) {
        const c = cols[Math.floor(r() * 6)];
        const m = this.block(76, 80, 200, this.tex('metal:' + c, 200, 80, 40, { metalness: 0.4, roughness: 0.6 }), 40,
          this.std(c, 0.7, 0.4), ((k % 3) - 1) * 80, k < 3 ? 0 : 80, 0);
        m.rotation.y = (r() - 0.5) * 0.08; g.add(m);
      }
      return g;
    }
    // fabrika
    const w = 280 + r() * 120, d = 180 + r() * 60, h = 140 + r() * 60;
    g.add(this.block(d, h, w, 'metal:' + ['#c9ced6', '#adb5bd', '#8d99ae'][Math.floor(r() * 3)], 50));
    g.add(this.part('box', this.tex('rollup', 80, 90, 40), 2, 90, 80, d / 2 + 1, 45, 0));
    g.add(this.part('cyl', this.tex('brick:#8a3b2a', 60, 320, 60), 16, 320, 16, -d * 0.25, 160, w * 0.3));
    this.smokers.push([g, -d * 0.25, 325, w * 0.3, 'zone']);
    return g;
  },

  /* ---------- oyuncunun evi (dışarıdan) ---------- */
  makeMyHome() {
    const h = Home.pos(), tier = Game.S.home | 0, T = HOMES[tier], g = new THREE.Group();
    const W = T.W, D = T.D, H = T.H, P = (...a) => this.part(...a);
    g.position.set(h.x, 0, h.y + 85 - D / 2); // ön cephe hep aynı çizgide (kapı istemi orada)
    const front = D / 2;
    if (tier === 0) {
      // BARAKA: oluklu sac duvarlar, tek eğimli paslı çatı, tahta kapı, paletler
      g.add(this.block(W, H, D, 'metal:#8a8f87', 40));
      const roof = P('box', this.tex('metal:#9c6644', W + 30, D + 30, 40), W + 30, 4, D + 34, 0, H + 8, 0);
      roof.rotation.x = -0.14; g.add(roof);
      g.add(P('box', this.tex('wood', 34, 60, 40), 36, 60, 3, -20, 30, front + 1));
      g.add(P('box', this.std('#3a3a3a', 0.6, 0.5), 3, 3, 2, -6, 30, front + 3));
      g.add(P('box', this.std('#9cc3dc', 0.2, 0.1), 30, 22, 2, 38, 50, front + 1));            // pencere
      g.add(P('box', this.tex('wood', 34, 26, 30), 36, 3, 3, 38, 38, front + 2));
      for (let k = 0; k < 3; k++) g.add(P('box', this.tex('wood', 50, 40, 40), 46, 4, 40, -W / 2 - 34, 4 + k * 6, front - 20)); // paletler
      g.add(P('cyl', this.std('#2a6f97', 0.6, 0.4), 12, 34, 12, W / 2 + 22, 17, front - 14));     // varil
      g.add(P('box', this.std('#6c757d', 0.8), 6, 50, 6, W / 2 - 14, H + 30, -D / 4));             // soba borusu
      const sg = this.sign('🛖 BARAKAM', 60, 14, { bg: '#7f5539' }); sg.position.set(-20, 70, front + 2.5); g.add(sg);
    } else if (tier === 1) {
      // KÜÇÜK EV: tek katlı, kiremit çatı, küçük veranda
      g.add(this.block(W, H, D, 'facade:#e9c46a:house', 64));
      const roof = P('roof', this.tex('shingle:#9b2226', W, D, 50), D + 20, 62, W + 20, 0, H, 0);
      roof.rotation.y = Math.PI / 2; g.add(roof);
      g.add(P('box', this.std('#6b3e26', 0.6), 32, 54, 3, 0, 27, front + 1));
      g.add(P('box', this.tex('concrete:#c9c4b8', 90, 36, 60), 90, 4, 36, 0, 2, front + 18));
      g.add(P('box', this.tex('brick:#9c4a33', 14, 50, 40), 14, 50, 14, W / 2 - 40, H + 30, -10));
      const sg = this.sign('🏠 EVİM', 60, 16, { bg: '#2d6a4f' }); sg.position.set(0, 66, front + 2.5); g.add(sg);
      const fence = this.std('#f8f9fa', 0.7);
      for (let k = -5; k <= 5; k++) if (Math.abs(k) > 1) g.add(P('box', fence, 3, 20, 3, k * 22, 10, front + 80));
    } else {
      // MÜSTAKİL EV (ve büyütülmüş hali: VİLLA)
      const villa = tier >= 3;
      g.add(this.block(W, H, D, villa ? 'facade:#f8f4ec:house' : 'facade:#f2e8cf:house', 64));
      const roof = P('roof', this.tex(villa ? 'shingle:#3d405b' : 'shingle:#8d2f23', W, D, 50), D + 20, villa ? 70 : 80, W + 20, 0, H, 0);
      roof.rotation.y = Math.PI / 2; g.add(roof);
      g.add(P('box', this.tex('brick:#9c4a33', 16, 70, 40), 16, 70, 16, W / 4, H + 45, -20));
      g.add(P('box', this.std(villa ? '#2b2d42' : '#6b3e26', 0.6), villa ? 50 : 34, villa ? 70 : 56, 3, 0, villa ? 35 : 28, front + 1));
      g.add(P('sph', this.std('#d4a017', 0.3, 0.9), 1.6, 1.6, 1.6, 11, 28, front + 3));
      g.add(P('box', this.std('#ffffff', 0.7), 120, 5, 46, 0, villa ? 88 : 72, front + 22));
      for (const x of [-56, 56]) g.add(P('cyl8', this.std('#ffffff', 0.6), 3, villa ? 86 : 70, 3, x, villa ? 43 : 35, front + 42));
      g.add(P('box', this.tex('concrete:#c9c4b8', 120, 46, 60), 120, 4, 46, 0, 2, front + 22));
      const lamp = P('box', this.lampMat, 6, 8, 4, 30, 52, front + 3, false); g.add(lamp);
      const sg = this.sign(villa ? '🏰 VİLLAM' : '🏠 EVİM', 70, 18, { bg: villa ? '#3d405b' : '#2d6a4f' }); sg.position.set(0, villa ? 102 : 86, front + 45.5); g.add(sg);
      g.add(P('cyl8', this.std('#5c4033', 0.8), 2, 34, 2, 80, 17, front + 90));
      g.add(P('box', this.std('#d62828', 0.5, 0.3), 16, 12, 10, 80, 38, front + 90));
      const path = new THREE.Mesh(new THREE.PlaneGeometry(44, 90).rotateX(-Math.PI / 2), this.tex('concrete:#d6cfc0', 44, 90, 44));
      path.position.set(0, 1.2, front + 70); path.receiveShadow = true; g.add(path);
      const fence = this.std('#f8f9fa', 0.7);
      for (let k = -6; k <= 6; k++) if (Math.abs(k) > 1) g.add(P('box', fence, 3, 22, 3, k * 24, 11, front + 115));
      g.add(P('box', fence, 120, 3, 2, -96, 18, front + 115));
      g.add(P('box', fence, 120, 3, 2, 96, 18, front + 115));
      if (villa) {
        // havuz ve çitler
        const pool = new THREE.Mesh(new THREE.PlaneGeometry(130, 80).rotateX(-Math.PI / 2), this.std('#4cc9f0', 0.1, 0.2, { emissive: '#0077b6', emissiveIntensity: 0.15 }));
        pool.position.set(W / 2 + 110, 1.6, front - 30); g.add(pool);
        g.add(P('box', this.tex('concrete:#e9e4d8', 150, 100, 60), 150, 1.5, 100, W / 2 + 110, 0.8, front - 30));
        for (const x of [-W / 2 - 30, W / 2 + 190]) for (let z = -D / 2; z < front + 60; z += 34)
          g.add(P(this.geos.foliage[0], this.std('#2d6a4f', 0.95, 0, { flatShading: true }), 18, 22, 18, x, 16, z));
      }
    }
    const l = this.label([`${T.icon} ${T.name}`, T.kitchen ? 'Uyu · Kahve iç' : 'Uyu'], 90, { w: 300, h: 150, size: 56, bg: 'rgba(15,22,30,.8)' });
    l.position.y = H + 150; g.add(l);
    return g;
  },

  // EMLAK OFİSİ: iki katlı ofis, vitrinde ev ilanları, bahçede SATILIK tabelası
  makeEmlak() {
    const e = emlakPos(), g = new THREE.Group(), W = EMLAK.W, D = EMLAK.D, H = EMLAK.H, P = (...a) => this.part(...a);
    g.position.set(e.x, 0, e.y);
    const front = D / 2;
    g.add(this.block(W, H, D, 'concrete:#e3e6e8', 50, this.tex('roof', W, D, 80)));
    g.add(P('box', this.std('#1d3557', 0.6), W + 6, 8, D + 6, 0, H + 4, 0));                        // saçak
    g.add(P('box', this.std('#1d3557', 0.6), W + 2, 4, 2, 0, 46, front + 1));                         // kat bandı
    const glass = this.std('#9cd3f0', 0.08, 0.3, { emissive: '#ffe8b0', emissiveIntensity: 0.05 });
    g.add(P('box', glass, W - 50, 36, 2, 0, 22, front + 1));                                           // vitrin
    for (const x of [-W / 2 + 25, -20, 20, W / 2 - 25]) g.add(P('box', this.std('#343a40', 0.4, 0.6), 3, 38, 3, x, 22, front + 2));
    g.add(P('box', this.tex('wood', 30, 40, 40, { color: '#5a3420' }), 30, 40, 3, 0, 20, front + 2.5)); // kapı
    g.add(P('box', this.std('#d4a017', 0.3, 0.8), 1.2, 4, 1.2, 10, 20, front + 4.5));                  // kapı kolu
    // vitrindeki ilanlar (küçük ev resimli kartlar)
    const cards = ['#ffd166', '#a8dadc', '#f4a261', '#b7e4c7'];
    for (let k = 0; k < 4; k++) {
      const x = (k < 2 ? -W / 2 + 40 + k * 26 : W / 2 - 66 + (k - 2) * 26);
      g.add(P('box', this.std('#ffffff', 0.7), 20, 24, 0.6, x, 24, front + 2.3));
      g.add(P('box', this.std(cards[k], 0.7), 14, 9, 0.7, x, 27, front + 2.5));
      g.add(P('box', this.std('#e63946', 0.7), 14, 2, 0.7, x, 17, front + 2.5));
    }
    // üst kat pencereleri
    for (const x of [-55, 0, 55]) g.add(P('box', this.glass(), 30, 22, 1.5, x, 66, front + 1));
    const sg = this.sign('🏢 EMLAK OFİSİ', 130, 20, { bg: '#1d3557' }); sg.position.set(0, 52 + 10, front + 3.5); sg.position.y = 54; g.add(sg);
    sg.position.y = H - 4; sg.position.z = front + 3.5;
    // bahçede SATILIK tabelası
    const post = this.std('#6b4f3a', 0.8);
    g.add(P('box', post, 2, 34, 2, W / 2 + 26, 17, front + 30));
    g.add(P('box', post, 26, 2, 2, W / 2 + 15, 33, front + 30));
    const sat = this.sign('SATILIK', 26, 14, { bg: '#e63946' }); sat.position.set(W / 2 + 15, 24, front + 31.2); g.add(sat);
    g.add(P('box', this.tex('concrete:#cfd3d6', W + 30, 60, 60), W + 30, 3, 50, 0, 1.5, front + 25)); // kaldırım
    const l = this.label(['🏢 Emlak'], 85, { w: 320, h: 96, size: 58, bg: 'rgba(15,22,30,.8)' });
    l.position.y = H + 60; g.add(l);
    return g;
  },

  // MARKET: geniş vitrin camları, çizgili tente, alışveriş arabaları
  makeMarket() {
    const m = marketPos(), g = new THREE.Group(), W = MARKET.W, D = MARKET.D, H = MARKET.H, P = (...a) => this.part(...a);
    g.position.set(m.x, 0, m.y);
    const front = D / 2;
    g.add(this.block(W, H, D, 'brick:#b5654a', 50, this.tex('roof', W, D, 80)));
    g.add(P('box', this.std('#f8f9fa', 0.6), W + 6, 12, D + 6, 0, H + 6, 0));                       // parapet
    const glass = this.std('#9cd3f0', 0.08, 0.3, { emissive: '#ffe8b0', emissiveIntensity: 0.05 });
    g.add(P('box', glass, W - 60, 56, 2, 0, 34, front + 1));                                           // vitrin
    for (let x = -W / 2 + 30; x <= W / 2 - 30 + 1; x += (W - 60) / 5) g.add(P('box', this.std('#495057', 0.4, 0.6), 4, 58, 4, x, 34, front + 2));
    g.add(P('box', this.std('#343a40', 0.3, 0.5), 44, 62, 3, 0, 31, front + 2.5));                   // otomatik kapı
    g.add(P('box', glass, 38, 56, 1, 0, 31, front + 4.2));
    for (let k = 0; k < 8; k++) {                                                                      // çizgili tente
      const seg = P('box', this.std(k % 2 ? '#ffffff' : '#2a9d8f', 0.8), (W - 20) / 8, 3, 34, -W / 2 + 10 + (k + 0.5) * (W - 20) / 8, 70, front + 16);
      seg.rotation.x = 0.3; g.add(seg);
    }
    const sg = this.sign('🛒 MARKET', 150, 26, { bg: '#e63946' }); sg.position.set(0, H - 16, front + 3.5); g.add(sg);
    g.add(P('box', this.tex('concrete:#cfd3d6', W + 40, 70, 60), W + 40, 3, 70, 0, 1.5, front + 35)); // kaldırım
    // kapının iki yanında çiçek saksıları, sağda bank
    const pot = this.std('#c9733d', 0.8), soil = this.std('#5b3a29', 1);
    const flow = ['#ff6b6b', '#ffd166', '#f78fb3', '#ffffff'];
    for (const sx of [-1, 1]) {
      const pg = new THREE.Group();
      pg.add(P('box', pot, 40, 12, 14, 0, 6, 0)); pg.add(P('box', soil, 36, 1, 10, 0, 12.2, 0));
      for (let k = 0; k < 7; k++) {
        pg.add(P('sph', this.std('#2d6a4f', 0.9), 4, 4, 4, -15 + k * 5, 14, (k % 2 ? 2 : -2)));
        pg.add(P('sph', this.std(flow[k % flow.length], 0.6), 2.2, 2.2, 2.2, -15 + k * 5, 17.5, (k % 2 ? 2 : -2)));
      }
      pg.position.set(sx * 48, 3, front + 12); g.add(pg);
    }
    const bench = new THREE.Group(), wd = this.std('#8d5a3b', 0.8), ir = this.std('#343a40', 0.5, 0.6);
    bench.add(P('box', wd, 44, 2, 12, 0, 10, 0)); bench.add(P('box', wd, 44, 9, 2, 0, 16, -6));
    for (const x of [-18, 18]) bench.add(P('box', ir, 2, 10, 12, x, 5, 0));
    bench.position.set(W / 2 - 40, 3, front + 18); g.add(bench);
    const l = this.label(['🛒 Market'], 90, { w: 320, h: 96, size: 58, bg: 'rgba(15,22,30,.8)' });
    l.position.y = H + 70; g.add(l);
    return g;
  },

  /* ---------- ev içi (sanal koordinatlarda) ---------- */
  buildRoom() {
    if (this.room) { this.scene.remove(this.room); this.room = null; }
    Home.applyRoom('home');
    const tier = Game.S.home | 0;
    const g = new THREE.Group(), R = ROOM, x0 = R.x0, y0 = R.y0;
    const at = (o, x, y, a = 0) => { o.position.x = x0 + x; o.position.z = y0 + y; o.rotation.y = -a; g.add(o); return o; };
    const P = (geo, mat, sx, sy, sz, x, y, z) => this.part(geo, mat, sx, sy, sz, x, y, z);
    const WH = tier === 0 ? 100 : 120;
    // zemin: barakada kaba tahta, evlerde parke
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(R.w, R.h).rotateX(-Math.PI / 2),
      tier === 0 ? this.tex('wood', R.w, R.h, 110, { roughness: 0.9, color: '#9c7b5b' }) : this.tex('wood', R.w, R.h, 70, { roughness: 0.55 }));
    floor.position.set(x0 + R.w / 2, 0.5, y0 + R.h / 2); floor.receiveShadow = true; g.add(floor);
    // duvarlar (güneyde kapı boşluğu)
    const wall = tier === 0 ? this.tex('metal:#8a8f87', 200, WH, 40) : this.std(['', '#f4e3c1', '#e9dfcc', '#f8f4ec'][tier], 0.9);
    const base = this.std(tier === 3 ? '#3d405b' : '#7f5539', 0.6);
    const wallBox = (x, y, w, d) => { at(P('box', wall, w, WH, d, 0, WH / 2, 0), x, y); at(P('box', base, w + 1, 8, d + 1, 0, 4, 0), x, y); };
    wallBox(R.w / 2, -6, R.w + 24, 12);
    wallBox(-6, R.h / 2, 12, R.h);
    wallBox(R.w + 6, R.h / 2, 12, R.h);
    const gapW = 90, side = (R.w - gapW) / 2;
    wallBox(side / 2, R.h + 6, side, 12);
    wallBox(R.w - side / 2, R.h + 6, side, 12);
    at(P('box', wall, gapW, 20, 12, 0, WH - 10, 0), R.w / 2, R.h + 6);
    // KAPI: kasa + kapalı kanat + kol + paspas (içeriden görünür)
    const doorH = WH - 22, frame = this.std(tier === 0 ? '#6b4f3a' : '#f8f9fa', 0.6);
    for (const dx of [-gapW / 2 + 3, gapW / 2 - 3]) at(P('box', frame, 6, doorH, 16, 0, doorH / 2, 0), R.w / 2 + dx, R.h + 6);
    at(P('box', frame, gapW, 6, 16, 0, doorH + 1, 0), R.w / 2, R.h + 6);
    const leaf = tier === 0 ? this.tex('wood', 80, doorH, 40, { color: '#a47148' }) : this.std(['', '#8d5524', '#6b3e26', '#2b2d42'][tier], 0.55);
    at(P('box', leaf, gapW - 12, doorH - 2, 5, 0, doorH / 2, 0), R.w / 2, R.h + 8);
    if (tier > 0) for (const yy of [doorH * 0.3, doorH * 0.72]) at(P('box', this.std('#000000', 0.6), gapW - 30, doorH * 0.32, 1, 0, yy, 0), R.w / 2, R.h + 5.2).material = this.std(['', '#7a4a1f', '#5a3420', '#22243a'][tier], 0.5);
    at(P('sph', this.std('#d4a017', 0.25, 0.9), 2.6, 2.6, 2.6, 0, doorH * 0.48, 0), R.w / 2 + gapW / 2 - 18, R.h + 4);
    at(P('box', this.std(tier === 0 ? '#bc6c25' : '#6c757d', 0.95), 70, 1.5, 34, 0, 1.3, 0), R.w / 2, R.h - 22);
    // TAVAN: yalnızca alttan görünür (yukarıdaki "oyuncak ev" kamerası içini görmeye devam eder)
    const ceilMat = tier === 0 ? this.tex('metal:#7a7f78', R.w, R.h, 40, { side: THREE.BackSide }) : this.std(tier === 3 ? '#fffaf0' : '#f8f9fa', 0.95, 0, { side: THREE.BackSide });
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(R.w + 24, R.h + 24).rotateX(-Math.PI / 2), ceilMat);
    ceil.position.set(x0 + R.w / 2, WH, y0 + R.h / 2); g.add(ceil);
    this.beams = [];
    if (tier > 0) for (let x = 80; x < R.w; x += 160) this.beams.push(at(P('box', this.std('#e9ecef', 0.8), 6, 6, R.h, 0, WH - 3, 0), x, R.h / 2)); // tavan kirişleri (yalnızca 1. şahısta)
    // kuzey penceresi (gece/gündüz rengi değişir)
    this.roomWin = new THREE.MeshBasicMaterial({ color: '#8ecae6', toneMapped: false });
    const ww = tier === 0 ? 70 : 150;
    at(P('box', this.roomWin, ww, tier === 0 ? 40 : 60, 1, 0, 70, 0), R.w / 2 - 60, 0.5);
    at(P('box', this.std('#ffffff', 0.6), ww + 8, 6, 6, 0, tier === 0 ? 48 : 38, 0), R.w / 2 - 60, 3);
    // tavan lambası (barakada çıplak ampul)
    const bulb = this.std('#fff3c4', 0.3, 0, { emissive: '#ffd27a', emissiveIntensity: 1.2 });
    at(P('cyl', this.std('#222', 0.6), 0.6, 22, 0.6, 0, WH - 11, 0), R.w / 2, R.h / 2);
    at(P('sph', bulb, 5, 6, 5, 0, WH - 26, 0), R.w / 2, R.h / 2);
    if (tier >= 2) at(P('cone', this.std('#d4a373', 0.7, 0, { side: THREE.DoubleSide }), 18, 12, 18, 0, WH - 20, 0), R.w / 2, R.h / 2);

    if (tier === 0) {
      // BARAKA: yer yatağı, battaniye, sandık + mum, kova
      const bed = new THREE.Group();
      bed.add(P('box', this.std('#d6ccc2', 0.95), 120, 8, 70, 0, 4, 0));
      bed.add(P('box', this.std('#6a994e', 0.95), 80, 3, 72, 18, 9, 0));
      bed.add(P('box', this.std('#f1faee', 0.9), 22, 6, 40, -44, 11, 0));
      at(bed, 90, 100);
      const crate = new THREE.Group();
      crate.add(P('box', this.tex('wood', 40, 40, 40, { color: '#b08968' }), 44, 34, 44, 0, 17, 0));
      crate.add(P('cyl', this.std('#fefae0', 0.6), 2.5, 9, 2.5, 6, 39, 4));
      crate.add(P('sph', this.std('#ffb703', 0.4, 0, { emissive: '#ff9f1c', emissiveIntensity: 2 }), 1.6, 3, 1.6, 6, 45, 4));
      at(crate, R.w * 0.55, R.h * 0.45);
      at(P('cyl', this.std('#6c757d', 0.5, 0.6), 10, 20, 10, 0, 10, 0), R.w - 40, 40);
      at(P('box', this.std('#bc6c25', 0.9), 60, 2, 40, 0, 1.4, 0), R.w * 0.55, R.h * 0.75);  // paspas
    } else {
      // halı
      const rug = new THREE.Mesh(new THREE.PlaneGeometry(180, 120).rotateX(-Math.PI / 2), this.std(tier === 3 ? '#9b2226' : '#9d4edd', 0.95));
      at(rug, R.w * 0.53, R.h * 0.52).position.y = 1.2;
      // yatak (sol üst)
    const bed = new THREE.Group();
    bed.add(P('box', this.tex('wood', 120, 80, 60), 130, 18, 84, 0, 9, 0));
    bed.add(P('box', this.std('#f8f9fa', 0.8), 124, 10, 78, 0, 23, 0));
    bed.add(P('box', this.std('#3a86ff', 0.85), 84, 4, 80, 18, 29, 0));
    for (const z of [-18, 18]) bed.add(P('box', this.std('#ffffff', 0.85), 22, 8, 30, -46, 31, z));
    bed.add(P('box', this.tex('wood', 10, 50, 40), 6, 50, 84, -66, 25, 0));
    at(bed, 85, 95);
    const ns = new THREE.Group();
    ns.add(P('box', this.tex('wood', 30, 30, 30), 30, 28, 30, 0, 14, 0));
    ns.add(P('cyl', this.std('#2b2d31', 0.6), 2, 14, 2, 0, 35, 0));
    ns.add(P('cone', this.std('#ffe8b0', 0.6, 0, { emissive: '#ffd27a', emissiveIntensity: 0.8 }), 9, 10, 9, 0, 45, 0));
    at(ns, 30, 170);
    // masa + sandalyeler
    const table = new THREE.Group(), wood = this.tex('wood', 80, 60, 60);
    table.add(P('box', wood, 90, 4, 60, 0, 40, 0));
    for (const [x, z] of [[-40, -25], [40, -25], [-40, 25], [40, 25]]) table.add(P('box', wood, 4, 38, 4, x, 19, z));
    table.add(P('cyl', this.std('#e63946', 0.4), 6, 10, 6, 10, 47, 5));
    at(table, R.w * 0.53, R.h * 0.43);
    for (const [x, y, a] of [[R.w * 0.53, R.h * 0.43 - 55, Math.PI / 2], [R.w * 0.53, R.h * 0.43 + 55, -Math.PI / 2]]) {
      const ch = new THREE.Group();
      ch.add(P('box', wood, 26, 3, 26, 0, 24, 0));
      for (const [cx, cz] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) ch.add(P('box', wood, 3, 24, 3, cx, 12, cz));
      ch.add(P('box', wood, 3, 30, 26, -12, 40, 0));
      at(ch, x, y, a);
    }
    // mutfak tezgahı + kahve makinesi (sağ üst)
    const k = new THREE.Group();
    k.add(P('box', this.std('#f1f3f5', 0.5), 110, 42, 46, 0, 21, 0));
    k.add(P('box', this.std('#495057', 0.4, 0.3), 114, 4, 50, 0, 44, 0));
    k.add(P('box', this.std('#2b2d31', 0.35, 0.6), 18, 26, 16, -20, 59, 0));
    k.add(P('box', this.std('#e63946', 0.3, 0, { emissive: '#ff0000', emissiveIntensity: 1 }), 2, 2, 1, -14, 64, 8.5));
    k.add(P('cyl', this.std('#ffffff', 0.4), 4, 7, 4, -20, 50, 6));
    k.add(P('box', this.std('#adb5bd', 0.3, 0.8), 40, 4, 26, 30, 47, 0));
    at(k, R.w - 65, 35);
    // buzdolabı, dolap
    at(P('box', this.std('#dee2e6', 0.35, 0.4), 44, 110, 40, 0, 55, 0), R.w - 30, 110);
    const wr = new THREE.Group();
    wr.add(P('box', this.tex('wood', 50, 120, 50), 44, 110, 70, 0, 55, 0));
    wr.add(P('box', this.std('#d4a017', 0.3, 0.9), 2, 12, 2, -23, 55, 6));
    wr.add(P('box', this.std('#d4a017', 0.3, 0.9), 2, 12, 2, -23, 55, -6));
    if (tier >= 2) at(wr, R.w - 30, R.h - 140);
      if (tier >= 2) {
    // kanepe + televizyon
    const sofa = new THREE.Group(), fab = this.std('#457b9d', 0.95);
    sofa.add(P('box', fab, 110, 18, 44, 0, 14, 0));
    sofa.add(P('box', fab, 110, 30, 12, 0, 30, -18));
    for (const x of [-52, 52]) sofa.add(P('box', fab, 10, 26, 44, x, 20, 0));
    at(sofa, 150, R.h - 80);
    const tv = new THREE.Group();
    tv.add(P('box', this.tex('wood', 80, 20, 40), 90, 26, 30, 0, 13, 0));
    tv.add(P('box', this.std('#111111', 0.3, 0.4), 80, 46, 4, 0, 52, -6));
    this.tvMat = new THREE.MeshBasicMaterial({ color: '#4cc9f0', toneMapped: false });
    tv.add(P('box', this.tvMat, 74, 40, 1, 0, 52, -3.6));
    at(tv, 150, R.h - 178, 0).rotation.y = Math.PI;
    // bitki
    const pl = new THREE.Group();
    pl.add(P('cyl', this.std('#bc6c25', 0.8), 9, 18, 9, 0, 9, 0));
    for (let i = 0; i < 4; i++) pl.add(P(this.geos.foliage[i % 3], this.std('#40916c', 0.9, 0, { flatShading: true }), 12, 14, 12, (i - 1.5) * 5, 30 + i * 4, (i % 2) * 6));
    at(pl, R.w - 150, R.h - 35);
      }
      if (tier >= 3) {
        // VİLLA: şömine, kitaplık
        const fp = new THREE.Group();
        fp.add(P('box', this.tex('brick:#8d5524', 90, 80, 40), 90, 80, 30, 0, 40, 0));
        fp.add(P('box', this.std('#111', 0.9), 50, 34, 4, 0, 22, 14));
        fp.add(P('cone', this.std('#ff7b00', 0.4, 0, { emissive: '#ff5400', emissiveIntensity: 2 }), 12, 18, 6, 0, 16, 12));
        fp.add(P('box', this.std('#f8f4ec', 0.6), 100, 5, 36, 0, 82, 0));
        at(fp, R.w * 0.5, 16);
        const bs = new THREE.Group(), cols = ['#e63946', '#457b9d', '#2a9d8f', '#f4a261', '#6d597a'];
        bs.add(P('box', this.tex('wood', 30, 100, 40), 30, 100, 70, 0, 50, 0));
        for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) bs.add(P('box', this.std(cols[(r + k) % 5], 0.8), 18, 16, 6, 6, 12 + r * 24, -26 + k * 10));
        at(bs, 16, R.h * 0.55);
      }
    }
    // ışık
    this.roomLight = new THREE.PointLight(tier === 0 ? 0xffc47a : 0xffe2b8, tier === 0 ? 0.8 : 1.1, 700 + tier * 100, 1.2);
    this.roomLight.position.set(x0 + R.w / 2, WH - 30, y0 + R.h / 2);
    g.add(this.roomLight);
    // etiketler
    const sp = Home.spots();
    const labs = [['😴 Yatak', sp.bed], ['🚪 Çıkış', sp.exit]];
    if (HOMES[tier].kitchen) labs.push(['☕ Kahve', sp.coffee]);
    for (const [txt, q] of labs) {
      const l = this.label([txt], 70, { w: 256, h: 80, size: 46, bg: 'rgba(15,22,30,.78)' });
      l.position.set(q.x, Math.min(105, WH - 12), q.y - (txt.includes('Çıkış') ? -10 : 30)); g.add(l);
    }
    // dış görünmesin: odanın etrafı koyu zemin
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2400).rotateX(-Math.PI / 2), this.std('#2b2d31', 1));
    dark.position.set(x0 + R.w / 2, 0.2, y0 + R.h / 2); g.add(dark);
    this.room = g;
    this.scene.add(g);
    Home.applyRoom(); // şu anki odaya geri dön
  },

  /* ---------- market içi ---------- */
  buildMarketRoom() {
    const g = new THREE.Group(), R = MARKET_ROOM, x0 = R.x0, y0 = R.y0, WH = 130;
    const at = (o, x, y, a = 0) => { o.position.x = x0 + x; o.position.z = y0 + y; o.rotation.y = -a; g.add(o); return o; };
    const P = (geo, mat, sx, sy, sz, x, y, z) => this.part(geo, mat, sx, sy, sz, x, y, z);
    // karo zemin
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(R.w, R.h).rotateX(-Math.PI / 2), this.tex('concrete:#e9ecef', R.w, R.h, 50, { roughness: 0.35 }));
    floor.position.set(x0 + R.w / 2, 0.5, y0 + R.h / 2); floor.receiveShadow = true; g.add(floor);
    const wall = this.std('#f8f9fa', 0.85), stripe = this.std('#e63946', 0.6);
    const wallBox = (x, y, w, d) => { at(P('box', wall, w, WH, d, 0, WH / 2, 0), x, y); at(P('box', stripe, w + 1, 10, d + 1, 0, 95, 0), x, y); };
    wallBox(R.w / 2, -6, R.w + 24, 12); wallBox(-6, R.h / 2, 12, R.h); wallBox(R.w + 6, R.h / 2, 12, R.h);
    const gapW = 100, side = (R.w - gapW) / 2;
    wallBox(side / 2, R.h + 6, side, 12); wallBox(R.w - side / 2, R.h + 6, side, 12);
    at(P('box', wall, gapW, 20, 12, 0, WH - 10, 0), R.w / 2, R.h + 6);
    // otomatik cam kapı
    const glass = this.std('#9cd3f0', 0.08, 0.3, { transparent: true, opacity: 0.45 });
    this.mDoors = [-24, 24].map(dx => ({ m: at(P('box', glass, 46, WH - 24, 3, 0, (WH - 24) / 2, 0), R.w / 2 + dx, R.h + 8), dx, o: 0 }));
    at(P('box', this.std('#495057', 0.4, 0.6), gapW, 4, 14, 0, WH - 22, 0), R.w / 2, R.h + 6);
    // tavan + ışık panelleri
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(R.w + 24, R.h + 24).rotateX(-Math.PI / 2), this.std('#f1f3f5', 0.95, 0, { side: THREE.BackSide }));
    ceil.position.set(x0 + R.w / 2, WH, y0 + R.h / 2); g.add(ceil);
    this.mBeams = [];
    for (const x of [150, 360, 570]) for (const y of [120, 330]) this.mBeams.push(at(P('box', this.std('#ffffff', 0.2, 0, { emissive: '#ffffff', emissiveIntensity: 1 }), 80, 2, 30, 0, WH - 2, 0), x, y));
    // raflar (renkli ürünler) — insan boyunda (~1.8 m)
    const cols = ['#e63946', '#f4a261', '#2a9d8f', '#457b9d', '#ffd166', '#8338ec', '#06d6a0', '#ef476f'], rr = mulberry32(5);
    for (const x of [170, 330]) {
      const sh = new THREE.Group(), metal = this.std('#adb5bd', 0.4, 0.6);
      sh.add(P('box', metal, 24, 40, 170, 0, 20, 0));
      for (let lvl = 0; lvl < 4; lvl++) for (let k = 0; k < 9; k++) for (const side of [-1, 1]) {
        sh.add(P('box', this.std(cols[Math.floor(rr() * cols.length)], 0.6), 5, 5 + rr() * 3, 14, side * 14, 4 + lvl * 9.5 + 3, -72 + k * 18));
      }
      at(sh, x, 250);
    }
    // içecek dolapları (sol duvar)
    for (const y of [90, 170, 250, 330]) {
      const f = new THREE.Group();
      f.add(P('box', this.std('#dee2e6', 0.4, 0.4), 30, 44, 76, 0, 22, 0));
      f.add(P('box', this.std('#bde0fe', 0.1, 0.1, { emissive: '#a2d2ff', emissiveIntensity: 0.6 }), 1, 38, 66, 15.5, 23, 0));
      for (let k = 0; k < 4; k++) f.add(P('box', this.std(cols[k * 2], 0.5), 2, 6, 60, 14, 6 + k * 9.5, 0));
      at(f, 18, y);
    }
    // kasa tezgahı (~1 m)
    const cnt = new THREE.Group();
    cnt.add(P('box', this.tex('wood', 200, 22, 60), 180, 21, 30, 0, 10.5, 0));
    cnt.add(P('box', this.std('#343a40', 0.3, 0.3), 182, 2, 32, 0, 22, 0));
    cnt.add(P('box', this.std('#212529', 0.4, 0.5), 16, 10, 12, 50, 28, -4));
    cnt.add(P('box', this.std('#7cff9b', 0.2, 0, { emissive: '#38b000', emissiveIntensity: 1.2 }), 12, 6, 1, 50, 30, 2.5));
    cnt.add(P('box', this.std('#495057', 0.5, 0.3), 40, 1, 24, -50, 23.5, 0)); // bant
    at(cnt, R.w / 2, 80);
    // kuyumcu vitrini (~1 m, cam üst)
    const jc = new THREE.Group();
    jc.add(P('box', this.tex('wood', 60, 40, 40, { color: '#5a3420' }), 34, 14, 170, 0, 7, 0));
    jc.add(P('box', this.std('#cfe8ff', 0.05, 0.2, { transparent: true, opacity: 0.35 }), 34, 9, 170, 0, 18.5, 0));
    jc.add(P('box', this.std('#3c1518', 0.9), 30, 1, 166, 0, 14.5, 0)); // kadife
    for (let k = 0; k < 8; k++) jc.add(P('sph', this.std(k % 2 ? '#ffd23f' : '#e9ecef', 0.2, 0.9, { emissive: k % 2 ? '#a67c00' : '#888', emissiveIntensity: 0.5 }), 2.4, 2.4, 2.4, 0, 16.5, -70 + k * 20));
    at(jc, R.w - 80, R.h / 2);
    // çalışanlar ve müşteriler
    const mk = (o, x, y, a, extra = {}) => {
      const m = this.makeWalker(o); m.scale.setScalar(WALK_SCALE); at(m, x, y, a);
      return Object.assign({ m, x, y, a, base: a }, extra);
    };
    this.mNpc = {
      cashier: mk({ skin: '#e0ac69', pants: '#22223b', shirt: '#e63946', hair: '#2b1d0e', female: true }, R.w / 2, 48, Math.PI / 2, { name: 'Kasiyer Elif' }),
      jeweler: mk({ skin: '#c68642', pants: '#2b2d42', shirt: '#6c584c', hair: '#9a9a9a' }, R.w - 40, R.h / 2, Math.PI, { name: 'Kuyumcu Hasan Usta' }),
      clerk: mk({ skin: '#f1c27d', pants: '#1d3557', shirt: '#e63946', hair: '#4a2c1a' }, 250, 180, 0, { name: 'Reyon görevlisi', walk: { x0: 250, x1: 250, y0: 160, y1: 340 } }),
    };
    // kasiyerin yeleği (kırmızı tişört + market logosu yok; basitçe boyunda yaka kartı)
    this.mNpc.cashier.m.add(this.part('box', this.std('#ffffff', 0.5), 1, 4, 3, 5, 44, 2));
    // tabelalar
    const sp = Home.mspots();
    for (const [txt, q, h] of [['🛒 Kasa · Alışveriş', sp.shop, 110], ['💍 Kuyumcu', sp.sell, 110], ['🚪 Çıkış', sp.exit, 100]]) {
      const l = this.label([txt], txt.length > 10 ? 130 : 80, { w: txt.length > 10 ? 480 : 300, h: 80, size: 42, bg: 'rgba(15,22,30,.78)' });
      l.position.set(q.x, h, q.y - 30); g.add(l);
    }
    for (const [x, y] of [[R.w * 0.3, R.h * 0.5], [R.w * 0.7, R.h * 0.5]]) {
      const L = new THREE.PointLight(0xffffff, 0.9, 700, 1.2); L.position.set(x0 + x, WH - 20, y0 + y); g.add(L);
    }
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2400).rotateX(-Math.PI / 2), this.std('#2b2d31', 1));
    dark.position.set(x0 + R.w / 2, 0.2, y0 + R.h / 2); g.add(dark);
    g.visible = false;
    this.mroom = g;
    this.scene.add(g);
  },

  // market çalışanının başında konuşma baloncuğu
  say(id, text, dur = 3.5) {
    const n = this.mNpc && this.mNpc[id];
    if (!n || !this.mroom) return;
    if (n.bubble) { this.mroom.remove(n.bubble); n.bubble.material.map.dispose(); n.bubble.material.dispose(); }
    const w = Math.max(300, Math.min(900, 30 + text.length * 24));
    const b = this.label([text], w * (this.mode === 1 ? 0.2 : 0.3), { w, h: 96, size: 40, bg: 'rgba(255,255,255,.96)', color: '#1b1b1b', border: '#1b1b1b', radius: 40 });
    b.renderOrder = 10; b.material.depthTest = false;
    this.mroom.add(b);
    n.bubble = b; n.bubbleT = dur; n.talkT = dur;
  },
  /* ---------- market müşterileri: kapıdan girer, rafları gezer, kasada öder, çıkar ---------- */
  newShopper(seedStage) {
    const pick = a => a[Math.floor(Math.random() * a.length)], R = MARKET_ROOM;
    const o = { shirt: pick(NPC.shirts), pants: pick(NPC.pants), skin: pick(NPC.skins), hair: pick(NPC.hairs), female: Math.random() < 0.5 };
    const kid = Math.random() < 0.12;
    const m = this.makeWalker(o);
    m.scale.setScalar(WALK_SCALE * (kid ? 0.72 : 1));
    // elinde alışveriş sepeti
    if (!kid && Math.random() < 0.75) {
      const bk = new THREE.Group(), bc = this.std(pick(['#e63946', '#457b9d', '#2a9d8f', '#ffbe0b']), 0.6);
      bk.add(this.part('box', bc, 9, 6, 7, 0, 0, 0));
      bk.add(this.part('box', this.std(pick(NPC.shirts), 0.7), 6, 3, 5, 0, 3.5, 0));
      bk.position.set(3, 26, 13); m.add(bk);
    }
    this.mroom.add(m);
    // yol: kapı → koridor → raf önünde dur → (bazen bir raf daha) → kasa → kapı
    const aisles = [92, 250, 410, 520], A = pick(aisles), B = pick(aisles);
    const door = { x: R.w / 2 + (Math.random() - 0.5) * 40, y: R.h + 30 };
    const path = [
      { x: door.x, y: R.h - 50 },
      { x: A, y: 365 },
      { x: A, y: 175 + Math.random() * 150, wait: 2 + Math.random() * 4, face: A === 92 ? Math.PI : A === 250 ? (Math.random() < 0.5 ? 0 : Math.PI) : A === 410 ? Math.PI : 0 },
    ];
    if (Math.random() < 0.5 && B !== A) path.push({ x: A, y: 365 }, { x: B, y: 365 }, { x: B, y: 175 + Math.random() * 150, wait: 1.5 + Math.random() * 3, face: B === 92 ? Math.PI : 0 });
    const qx = R.w / 2 + 30 + (Math.random() - 0.5) * 30;
    path.push({ x: B !== A && path.length > 3 ? B : A, y: 140 }, { x: qx, y: 120, wait: 2.5 + Math.random() * 2, face: -Math.PI / 2, pay: true },
      { x: 470, y: 150 }, { x: 470, y: 365 }, { x: door.x, y: R.h - 50 }, { x: door.x, y: R.h + 30, gone: true });
    const s = { m, x: door.x, y: R.h + 10, a: -Math.PI / 2, path, i: 0, w: 0, step: 0, kid, spd: 40 + Math.random() * 15 };
    if (seedStage) { const k = Math.min(path.length - 3, 1 + Math.floor(Math.random() * 3)); s.i = k; s.x = path[k - 1].x; s.y = path[k - 1].y; }
    this.mShop.push(s);
  },
  updateShoppers(dt, t) {
    const R = MARKET_ROOM;
    this.mShopT = (this.mShopT || 0) - dt;
    if (this.mShopT <= 0 && this.mShop.length < 6) { this.mShopT = 3 + Math.random() * 6; this.newShopper(false); }
    for (const s of this.mShop) {
      const u = s.m.userData, q = s.path[s.i];
      let moving = false;
      if (s.w > 0) {
        s.w -= dt;
        if (q && q.face !== undefined) s.a = lerpAngle(s.a, q.face, 0.12);
        if (s.w <= 0) s.i++;
      } else if (q) {
        const dx = q.x - s.x, dy = q.y - s.y, d = Math.hypot(dx, dy);
        if (d < 3) {
          if (q.gone) { s.dead = true; continue; }
          if (q.wait) {
            s.w = q.wait;
            if (q.pay && (!this.payT || t - this.payT > 6)) { this.payT = t; this.say('cashier', ['Teşekkürler, iyi günler! 🙂', 'Poşet ister misiniz?', 'Kartla mı nakit mi?', 'Yine bekleriz! 👋'][Math.floor(Math.random() * 4)], 2.6); }
          } else s.i++;
        } else {
          const v = Math.min(d, s.spd * dt);
          s.x += dx / d * v; s.y += dy / d * v; s.a = lerpAngle(s.a, Math.atan2(dy, dx), 0.25); moving = true;
        }
      }
      s.step += moving ? dt * 9 : 0;
      const sw = moving ? Math.sin(s.step) * 0.6 : 0;
      u.legs[0].rotation.z = sw; u.legs[1].rotation.z = -sw;
      u.arms[0].rotation.z = -sw * 0.7; u.arms[1].rotation.z = (s.w > 0 && q && !q.pay ? -1.2 : sw * 0.7); // rafa uzanır
      s.m.position.set(R.x0 + s.x, moving ? Math.abs(Math.sin(s.step)) * 1.2 : 0, R.y0 + s.y);
      s.m.rotation.y = -s.a;
    }
    for (const s of this.mShop) if (s.dead) this.mroom.remove(s.m);
    this.mShop = this.mShop.filter(s => !s.dead);
  },
  updateMarketNpcs(dt, t) {
    if (!this.mNpc) return;
    const p = Game.player, R = MARKET_ROOM;
    if (!this.mShop) { this.mShop = []; for (let k = 0; k < 3; k++) this.newShopper(true); }
    this.updateShoppers(dt, t);
    // otomatik kapı: biri yaklaşınca kayarak açılır
    const near = (x, y) => Math.abs(x - R.w / 2) < 70 && Math.abs(y - R.h) < 70;
    const open = near(p.x - R.x0, p.y - R.y0) || this.mShop.some(s => near(s.x, s.y));
    for (const d of this.mDoors || []) {
      d.o = lerp(d.o, open ? 1 : 0, 1 - Math.exp(-dt * 6));
      d.m.position.x = R.x0 + R.w / 2 + d.dx + Math.sign(d.dx) * 44 * d.o;
    }
    for (const k in this.mNpc) {
      const n = this.mNpc[k], u = n.m.userData;
      let moving = false;
      if (n.walk && !(n.talkT > 0)) {
        // raflar arasında gidip gelir, arada durup rafa bakar
        n.pause = (n.pause || 0) - dt;
        if (n.pause <= 0) {
          const ty = n.dir ? n.walk.y1 : n.walk.y0, dy = ty - n.y;
          if (Math.abs(dy) < 3) { n.dir = !n.dir; n.pause = 1.5 + Math.random() * 2.5; n.a = n.dir ? Math.PI / 2 : -Math.PI / 2; n.a += k === 'clerk' ? 0 : 0; }
          else { n.y += Math.sign(dy) * Math.min(Math.abs(dy), 45 * dt); n.a = Math.sign(dy) > 0 ? Math.PI / 2 : -Math.PI / 2; moving = true; }
        } else n.a = lerpAngle(n.a, k === 'clerk' ? Math.PI : 0, 0.1); // rafa dön
      }
      if (n.talkT > 0) { n.talkT -= dt; n.a = lerpAngle(n.a, Math.atan2(p.y - (R.y0 + n.y), p.x - (R.x0 + n.x)), 0.15); }
      else if (!n.walk) n.a = lerpAngle(n.a, n.base, 0.05);
      n.step = (n.step || 0) + (moving ? dt * 9 : 0);
      const sw = moving ? Math.sin(n.step) * 0.6 : 0;
      u.legs[0].rotation.z = sw; u.legs[1].rotation.z = -sw;
      // konuşurken el sallar
      u.arms[0].rotation.z = n.talkT > 0 ? -2.6 + Math.sin(t * 10) * 0.35 : -sw * 0.7;
      u.arms[1].rotation.z = sw * 0.7;
      n.m.position.set(R.x0 + n.x, moving ? Math.abs(Math.sin(n.step)) * 1.2 : 0, R.y0 + n.y);
      n.m.rotation.y = -n.a;
      if (n.bubble) {
        n.bubbleT -= dt;
        n.bubble.position.set(R.x0 + n.x, 58 + Math.sin(t * 3) * 1.5, R.y0 + n.y);
        n.bubble.material.opacity = Math.min(1, n.bubbleT * 3);
        if (n.bubbleT <= 0) { this.mroom.remove(n.bubble); n.bubble.material.map.dispose(); n.bubble.material.dispose(); n.bubble = null; }
      }
    }
  },

  // komşu kapılarının önündeki çöp poşetleri (hazırsa görünür)
  buildBags() {
    if (this.bagGroup) this.scene.remove(this.bagGroup);
    const grp = this.bagGroup = new THREE.Group();
    // gerçek çöp poşeti: şişkin gövde, büzülmüş boyun, sarı bağcık (~0.7 m)
    if (!this.bagGeo) {
      const prof = [[0, 0], [5.5, 0.3], [7.6, 2.5], [8.2, 6], [7.6, 9.5], [5.6, 12.2], [2.4, 14], [1.1, 15], [1.6, 16.3], [2.2, 17.6], [0, 18]];
      const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 14);
      this.bagGeo = jitterGeo(g.toNonIndexed(), 0.16, 21);
    }
    const mat = this.std('#1d1f22', 0.28, 0.05), tie = this.std('#ffd166', 0.6), lid = this.std('#2a9d8f', 0.6);
    this.bags = [];
    for (const h of World.ring) {
      if (!h.ok) continue;
      const b = new THREE.Group();
      const b1 = new THREE.Mesh(this.bagGeo, mat); b1.castShadow = true; b.add(b1);
      const b2 = new THREE.Mesh(this.bagGeo, mat); b2.scale.set(0.85, 0.8, 0.85); b2.position.set(11, 0, 5); b2.rotation.set(0, 1.3, 0.08); b2.castShadow = true; b.add(b2);
      b.add(this.part('torus', tie, 1.6, 1.6, 1.6, 0, 15.2, 0));
      b.add(this.part('torus', tie, 1.4, 1.4, 1.4, 11, 12.3, 5));
      // kapının yanına, yola bakan tarafa koy
      const dx = h.x - h.door.x, dy = h.y - h.door.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
      b.position.set(h.door.x - uy * 34 + ux * 6, 0, h.door.y + ux * 34 + uy * 6);
      b.rotation.y = Math.random() * Math.PI;
      grp.add(b); this.bags.push([b, h]);
    }
    this.scene.add(grp);
  },

  updateRoom(t, night) {
    if (!this.room) return;
    this.room.visible = Home.inside && Home.where === 'home';
    if (this.mroom) this.mroom.visible = Home.inside && Home.where === 'market';
    if (this.bags) for (const [b, h] of this.bags) b.visible = h.ready && !Home.inside;
    if (this.mBeams) for (const b of this.mBeams) b.visible = this.mode === 1;
    if (Home.inside && Home.where === 'market') this.updateMarketNpcs(Math.min(0.1, t - (this._mt || t)), t);
    this._mt = t;
    if (!Home.inside || Home.where !== 'home') return;
    for (const b of this.beams || []) b.visible = this.mode === 1;
    this.roomWin.color.set(night > 0.5 ? '#16213e' : Weather.rain > 0.5 ? '#8d99ae' : '#8ecae6');
    if (this.tvMat) this.tvMat.color.setHSL((t * 0.05) % 1, 0.5, 0.45 + 0.1 * Math.sin(t * 7));
    this.roomLight.intensity = Home.inside ? 0.9 + night * 0.6 : 0;
  },

  /* ---------- statik sahne (istasyon) ---------- */
  buildStatic() {
    const S = this.scene;
    this.lampMat = new THREE.MeshStandardMaterial({ color: '#fff3c4', roughness: 0.3, emissive: '#ffd27a', emissiveIntensity: 0 });
    // dünya dışı zemin
    this.outer = new THREE.Mesh(new THREE.PlaneGeometry(22000, 22000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#3f7a37', roughness: 1 }));
    this.outer.position.set(WORLD.w / 2, -1, WORLD.h / 2);
    this.outer.receiveShadow = true;
    S.add(this.outer);

    // Geri dönüşüm merkezi: araçla altına girilen büyük sundurma
    const st = new THREE.Group(), steel = this.std('#6c757d', 0.4, 0.75), green = this.std('#2d6a4f', 0.5, 0.3);
    st.position.set(STATION.x, 0, STATION.y);
    const floor = new THREE.Mesh(this.geos.disc, this.tex('concrete:#b8bcb9', 240, 240, 100));
    floor.scale.setScalar(STATION.r + 18); floor.position.y = 0.8; floor.receiveShadow = true; st.add(floor);
    st.add(this.part('box', this.std('#495057', 0.5, 0.6), 120, 2, 56, 0, 1.5, 0));     // kantar
    for (let k = -5; k <= 5; k++) st.add(this.part('box', this.std(k % 2 ? '#ffd60a' : '#111111', 0.6), 6, 2.2, 4, k * 11, 1.6, 30, false));
    for (const [x, z] of [[-95, -75], [95, -75], [-95, 75], [95, 75]]) {
      st.add(this.part('box', steel, 9, 150, 9, x, 75, z));
      st.add(this.part('box', this.std('#ffd60a', 0.5), 11, 18, 11, x, 9, z));
    }
    st.add(this.part('box', this.tex('metal:#dfe3e6', 220, 175, 40, { metalness: 0.4, roughness: 0.5 }), 220, 8, 175, 0, 154, 0));
    for (let k = -2; k <= 2; k++) st.add(this.part('box', steel, 4, 10, 170, k * 45, 145, 0));
    st.add(this.part('box', green, 226, 22, 4, 0, 160, 89));
    st.add(this.part('box', green, 226, 22, 4, 0, 160, -89));
    st.add(this.part('box', green, 4, 22, 180, 112, 160, 0));
    st.add(this.part('box', green, 4, 22, 180, -112, 160, 0));
    for (const [ry, z] of [[0, 91.3], [Math.PI, -91.3]]) {
      const sg = this.sign('♻  GERİ DÖNÜŞÜM MERKEZİ', 200, 18, { bg: '#1b4332' });
      sg.position.set(0, 160, z); sg.rotation.y = ry; st.add(sg);
    }
    for (const x of [-50, 0, 50]) st.add(this.part('box', this.lampMat, 30, 2, 6, x, 148, 0, false));
    const logo = this.label(['♻️'], 70, { w: 128, h: 128, size: 100 });
    logo.position.set(0, 205, 0); st.add(logo);
    this.stationSign = logo;
    // büyük ayrıştırma konteynerleri
    const kinds = [['#ffbe0b', 'PLASTİK'], ['#8d99ae', 'METAL'], ['#38b000', 'CAM'], ['#3a86ff', 'KAĞIT']];
    kinds.forEach(([c, n], i) => {
      const a = i < 2 ? 0 : Math.PI, z = (i % 2 ? 1 : -1) * 34;
      const cg = new THREE.Group();
      cg.add(this.part('box', this.std(c, 0.55, 0.3), 46, 34, 30, 0, 17, 0));
      cg.add(this.part('box', this.std(c, 0.5, 0.3), 50, 4, 32, 0, 35, 0));
      const lb = this.sign(n, 34, 8, { bg: '#ffffff', color: '#111111' }); lb.position.set(0, 20, 15.3); cg.add(lb);
      cg.position.set(Math.cos(a) * 132, 0, z); cg.rotation.y = -(a + Math.PI / 2);
      st.add(cg);
    });
    // uzaktan görünen ışık sütunu
    const beam = new THREE.Mesh(this.geos.cyl, new THREE.MeshBasicMaterial({ color: '#7cff9b', transparent: true, opacity: 0.1, depthWrite: false, fog: false, toneMapped: false }));
    beam.scale.set(12, 1400, 12); beam.position.set(0, 860, 0);
    st.add(beam);
    this.sellRing = new THREE.Mesh(this.geos.ring, new THREE.MeshBasicMaterial({ color: '#7cff9b', transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    this.sellRing.scale.setScalar(STATION.r); this.sellRing.position.y = 3;
    st.add(this.sellRing);
    S.add(st);

    // toplama halkası
    this.ringMesh = new THREE.Mesh(this.geos.ring, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false }));
    this.ringMesh.position.y = 2;
    S.add(this.ringMesh);
    this.ringFill = new THREE.Mesh(this.geos.disc, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.05, depthWrite: false }));
    this.ringFill.position.y = 1.5;
    S.add(this.ringFill);

    // farlar
    this.head = new THREE.SpotLight(0xfff1c4, 0, 1000, 0.5, 0.5, 1.2);
    S.add(this.head); S.add(this.head.target);
    this.walkLight = new THREE.PointLight(0xfff1c4, 0, 320, 1.5);
    S.add(this.walkLight);

    this.buildRoom();
    this.buildMarketRoom();
    this.buildTrashModels();
    this.smokeMat = new THREE.SpriteMaterial({ map: Tex.smoke(), transparent: true, depthWrite: false });
  },

  // çöpler: her tür tek bir köşe renkli model + InstancedMesh (tek çizim çağrısı)
  buildTrashModels() {
    // ölçü: oyun birimi (1 m ≈ 21 birim, insan ≈ 40). Çöpler görünür olsun diye gerçeğin ~1.6 katı.
    const G = this.geos, C = (geo, color, s, p, r) => ({ geo, color, s, p, r });
    // yatık döner gövde (şişe, kutu): profil [yarıçap, boy] listesi, x ekseni boyunca uzanır
    const lathe = (pts, seg = 16) => {
      const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
      g.rotateZ(-Math.PI / 2); return g;
    };
    const L = (pts, color, x, y, sz = 1) => C(lathe(pts), color, [1, 1, sz], [x, y, 0]);
    // plastik şişe (0.5 L), yarı ezik
    const bottleBody = [[0, 0], [1.6, 0.05], [1.75, 0.4], [1.75, 6.2], [1.45, 7.3], [0.72, 8.4], [0.68, 9.4], [0, 9.4]];
    // cam şişe (bira), uzun boyunlu
    const glassBody = [[0, 0], [1.85, 0.05], [1.95, 0.5], [1.95, 6.8], [1.6, 8.1], [0.8, 9.2], [0.72, 11.6], [0.85, 11.9], [0, 11.9]];
    const crumple = jitterGeo(new THREE.IcosahedronGeometry(1, 2), 0.5, 3);
    const sheet = jitterGeo(new THREE.BoxGeometry(1, 1, 1, 6, 1, 4), 0.25, 5);
    const defs = {
      paper: { parts: [
        C(crumple, '#f3efe2', [2.5, 2.1, 2.4], [-1.2, 2.0, -0.6]),
        C(sheet, '#e9e4d4', [6.5, 0.25, 4.6], [2.2, 0.2, 1.4], [0, 0.5, 0.06]),
        C(G.box, '#9aa0a6', [4.4, 0.05, 0.35], [2.0, 0.36, 0.6], [0, 0.5, 0.06]),
        C(G.box, '#9aa0a6', [4.4, 0.05, 0.35], [2.4, 0.36, 1.6], [0, 0.5, 0.06]),
      ], rough: 0.95 },
      bottle: { parts: [
        L(bottleBody, '#a8dcf5', -4.7, 1.75, 0.82),
        C(G.cyl, '#1d4ed8', [0.82, 1.2, 0.82], [5.3, 1.75, 0], [0, 0, Math.PI / 2]),
        C(G.cyl, '#e63946', [1.8, 3.0, 1.52], [-1.2, 1.75, 0], [0, 0, Math.PI / 2]),
        C(G.cyl, '#ffffff', [1.81, 0.5, 1.53], [-1.2, 1.75, 0], [0, 0, Math.PI / 2]),
      ], rough: 0.12, opacity: 0.9 },
      can: { parts: [
        C(G.cyl, '#d62828', [1.55, 5.2, 1.55], [0, 1.55, 0], [0, 0, Math.PI / 2]),
        C(G.cyl, '#ced4da', [1.4, 0.35, 1.4], [2.75, 1.55, 0], [0, 0, Math.PI / 2]),
        C(G.cyl, '#ced4da', [1.4, 0.35, 1.4], [-2.75, 1.55, 0], [0, 0, Math.PI / 2]),
        C(G.cyl, '#f8f9fa', [1.57, 1.0, 1.57], [0.6, 1.55, 0], [0, 0, Math.PI / 2]),
        C(G.box, '#adb5bd', [0.1, 0.5, 0.9], [2.95, 2.1, 0]),
      ], rough: 0.3, metal: 0.6 },
      glass: { parts: [
        L(glassBody, '#2d8a52', -6, 1.95),
        C(G.cyl, '#d4a017', [0.92, 0.5, 0.92], [6.1, 1.95, 0], [0, 0, Math.PI / 2]),
        C(G.cyl, '#f1e3c2', [1.97, 3.0, 1.97], [-2.4, 1.95, 0], [0, 0, Math.PI / 2]),
        C(G.cyl, '#f1e3c2', [0.82, 1.2, 0.82], [2.4, 1.95, 0], [0, 0, Math.PI / 2]),
      ], rough: 0.08, opacity: 0.88, metal: 0.1 },
      cardboard: { parts: [
        C(G.box, '#c08a56', [13, 8.5, 10], [0, 4.25, 0]),
        C(G.box, '#b07a48', [13, 0.25, 4.6], [0, 9.6, 6.6], [-1.0, 0, 0]),      // açık kapak
        C(G.box, '#b07a48', [13, 0.25, 4.6], [0, 9.6, -6.6], [1.0, 0, 0]),
        C(G.box, '#e8d3a6', [13.05, 2.0, 0.1], [0, 6.5, 5.03]),                  // bant
        C(G.box, '#3d3d3d', [2.4, 1.2, 0.1], [-3.5, 3.5, 5.03]),                 // yazı
        C(G.box, '#3d3d3d', [1.4, 1.2, 0.1], [-0.6, 3.5, 5.03]),
      ], rough: 0.95 },
      scrap: { parts: [
        C(G.box, '#8d99ae', [11, 0.35, 6.5], [0, 0.6, 0], [0.08, 0.3, 0.1]),                     // sac
        C(G.cyl8, '#6c584c', [0.9, 13, 0.9], [0.5, 1.6, -2.5], [0, 0.4, Math.PI / 2]),            // paslı boru
        C(G.box, '#9c6644', [5, 0.5, 1.6], [-2.5, 1.8, 2.4], [0.3, -0.5, 0.2]),                   // köşebent
        C(G.cyl, '#adb5bd', [2.2, 1.2, 2.2], [3.6, 1.3, 2.0], [0.2, 0, 0.3]),                     // dişli
        C(G.box, '#5c677d', [3, 2.4, 3], [-4, 1.4, -1], [0.3, 0.6, 0.2]),
      ], rough: 0.55, metal: 0.7 },
      ewaste: { parts: [
        C(G.box, '#2b2d42', [10, 1.0, 6.5], [0, 0.6, 0], [0, 0.25, 0]),                          // kırık laptop tabanı
        C(G.box, '#3a3d5c', [9.6, 0.2, 6.0], [0, 1.15, 0], [0, 0.25, 0]),
        C(G.box, '#1b1b1b', [10, 6.2, 0.5], [-1.3, 3.6, -3.6], [-0.35, 0.25, 0]),                // ekran kapağı
        C(G.box, '#4cc9f0', [8.6, 5.0, 0.1], [-1.25, 3.7, -3.3], [-0.35, 0.25, 0]),              // çatlak ekran
        C(G.box, '#1b5e20', [4.5, 0.3, 3], [5.5, 0.3, 3.5], [0, -0.4, 0]),                       // devre kartı
        C(G.box, '#d4a017', [3.5, 0.1, 0.3], [5.5, 0.5, 3.0], [0, -0.4, 0]),
        C(G.cyl8, '#111111', [0.3, 7, 0.3], [4.0, 0.3, -1.5], [0, 0.9, Math.PI / 2]),             // kablo
      ], rough: 0.4, metal: 0.3, emissive: 0.12 },
      gold: { parts: [
        C(jitterGeo(new THREE.IcosahedronGeometry(1, 1), 0.35, 7), '#ffd23f', [2.6, 2.0, 2.4], [0, 1.8, 0]),
        C(jitterGeo(new THREE.IcosahedronGeometry(1, 1), 0.35, 8), '#f4c430', [1.6, 1.3, 1.5], [2.8, 1.2, 1.2]),
        C(jitterGeo(new THREE.IcosahedronGeometry(1, 0), 0.3, 9), '#ffe066', [1.1, 0.9, 1.1], [-2.4, 0.9, 1.6]),
      ], rough: 0.2, metal: 1, emissive: 0.25 },
    };
    this.trashInst = {};
    for (const k in TRASH_TYPES) {
      const d = defs[k] || defs.paper;
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: d.rough, metalness: d.metal || 0, transparent: !!d.opacity, opacity: d.opacity || 1 });
      if (d.emissive) { mat.emissive = new THREE.Color(TRASH_TYPES[k].color); mat.emissiveIntensity = d.emissive; }
      const im = new THREE.InstancedMesh(mergeParts(d.parts), mat, 700);
      im.castShadow = true; im.receiveShadow = false;
      im.count = 0; im.frustumCulled = false;
      this.scene.add(im);
      this.trashInst[k] = im;
    }
    this._d = new THREE.Object3D();
  },

  /* ---------- bölge (zemin dokusu + dekorlar + çevre binaları) ---------- */
  buildZone() {
    const S = this.scene;
    if (this.zoneGroup) S.remove(this.zoneGroup);
    if (this.groundTex) this.groundTex.dispose();
    this.smokers = this.smokers.filter(s => s[4] !== 'zone');
    const z = Game.zone, D = World.deco;
    const grp = this.zoneGroup = new THREE.Group();
    this.lampGlows = [];

    // 2D zemini (yollar, çimen, su...) dokuya çiz; dama desenini kaldır, gren ve doğal lekeler ekle
    const c = document.createElement('canvas');
    const gk = Math.min(1, 3072 / Math.max(WORLD.w, WORLD.h)); // GPU belleği için doku boyutunu sınırla
    c.width = Math.round(WORLD.w * gk); c.height = Math.round(WORLD.h * gk);
    const g = c.getContext('2d');
    g.scale(gk, gk);
    const saved = World.deco, savedZone = World.zone;
    World.deco = Object.assign({}, saved, { trees: [], bushes: [], benches: [], rocks: [], umbrellas: [], cars: [], tires: [], barrels: [], bins: [], cones: [] });
    World.zone = Object.assign({}, savedZone, { ground2: savedZone.ground });
    World.drawGround(g, 0, 0, WORLD.w, WORLD.h, 0);
    World.deco = saved; World.zone = savedZone;
    const rr = mulberry32(77);
    for (let i = 0; i < 90; i++) {
      const x = rr() * WORLD.w, y = rr() * WORLD.h, r = 80 + rr() * 220;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, rr() < 0.5 ? 'rgba(0,30,0,.10)' : 'rgba(255,255,200,.08)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.globalAlpha = 0.35;
    g.fillStyle = g.createPattern(Tex.grain().image, 'repeat');
    g.fillRect(0, 0, WORLD.w, WORLD.h);
    g.globalAlpha = 1;
    const tex = this.groundTex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.w, WORLD.h).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
    ground.position.set(WORLD.w / 2, 0, WORLD.h / 2);
    ground.receiveShadow = true;
    grp.add(ground);
    this.outer.material.color.set(z.edge);
    this.skyTint = z.deco === 'plant' ? '#c9d3dc' : z.deco === 'junk' ? '#dde3e8' : '#ffffff';

    const add = (o, x, y, a = 0) => { o.position.x = x; o.position.z = y; o.rotation.y = -a; grp.add(o); return o; };
    const P = (geo, mat, sx, sy, sz, x, y, zz) => this.part(geo, mat, sx, sy, sz, x, y, zz);
    for (const [x, y, s] of D.trees || []) add(this.makeTree(s * 2.1, (x * 7 + y) | 0), x, y);
    for (const [x, y, r] of D.bushes || []) {
      const b = new THREE.Group();
      for (let k = 0; k < 3; k++) b.add(P(this.geos.foliage[k], this.std(['#3f8f3a', '#4d9e45', '#367a33'][k], 0.95, 0, { flatShading: true }), r * 0.8, r * 0.65, r * 0.8, (k - 1) * r * 0.5, r * 0.5, (k % 2) * r * 0.3));
      b.scale.setScalar(1.35); add(b, x, y);
    }
    for (const [x, y, a] of D.benches || []) {
      const b = new THREE.Group(), wood = this.tex('wood', 60, 20, 60), iron = this.std('#2b2d31', 0.5, 0.6);
      for (let k = 0; k < 3; k++) b.add(P('box', wood, 60, 2.5, 5, 0, 16, -6 + k * 6));
      for (let k = 0; k < 2; k++) b.add(P('box', wood, 60, 5, 2.5, 0, 24 + k * 7, -10));
      for (const sx of [-25, 25]) { b.add(P('box', iron, 2.5, 16, 18, sx, 8, -1)); b.add(P('box', iron, 2.5, 18, 2.5, sx, 24, -11)); }
      b.scale.setScalar(0.72); add(b, x, y, a);
    }
    for (const [x, y, r, col, a] of D.umbrellas || []) {
      const u = new THREE.Group();
      u.add(P('cyl8', this.std('#dee2e6', 0.4, 0.5), 1.5, 80, 1.5, 0, 40, 0));
      for (let k = 0; k < 8; k++) {
        const key = 'umb' + k;
        const geo = this.geos[key] || (this.geos[key] = new THREE.ConeGeometry(1, 1, 4, 1, true, k * TAU / 8, TAU / 8));
        const seg = P(geo, this.std(k % 2 ? col[0] : col[1], 0.8, 0, { side: THREE.DoubleSide }), r * 1.2, 22, r * 1.2, 0, 86, 0);
        u.add(seg);
      }
      u.add(P('box', this.tex('wood', 40, 20, 40), 30, 3, 56, 32, 8, 0));
      add(u, x, y, a);
    }
    for (const [x, y, r] of D.rocks || []) add(P(this.geos.rock, this.std('#9c8f80', 0.95, 0, { flatShading: true }), r, r * 0.7, r, 0, r * 0.35, 0), x, y, x);
    const rust = this.std('#7f5539', 0.9, 0.4);
    for (const [x, y, a, col] of D.cars || []) {
      const car = this.makeCar(col, false);
      car.scale.set(1.6, 1.45, 1.6);
      car.rotation.z = 0.05;
      car.traverse(o => { if (o.isMesh && o.material.metalness >= 0.89) o.material = rust; });
      add(car, x, y, a);
    }
    for (const [x, y, n] of D.tires || []) {
      for (let k = 0; k < n; k++) add(P('torus', this.std('#1b1b1b', 0.95), 17, 15, 17, 0, 7 + k * 13, 0), x + k * 2, y);
    }
    for (const [x, y, col] of D.barrels || []) {
      const b = new THREE.Group();
      b.add(P('cyl', this.std(col, 0.55, 0.5), 13, 38, 13, 0, 19, 0));
      for (const h of [8, 30]) b.add(P('cyl', this.std(col, 0.5, 0.6), 13.6, 2, 13.6, 0, h, 0));
      b.scale.setScalar(0.8); add(b, x, y);
    }
    for (const [x, y, col] of D.bins || []) {
      const b = new THREE.Group();
      b.add(P('box', this.std(col, 0.55, 0.1), 28, 38, 28, 0, 19, 0));
      b.add(P('box', this.std(col, 0.5, 0.1), 31, 4, 31, 0, 40, 0));
      add(b, x, y);
    }
    for (const [x, y, horiz, len] of D.conveyors || []) {
      const b = new THREE.Group(), steel = this.std('#6c757d', 0.4, 0.7);
      b.add(P('box', steel, len, 6, 42, 0, 22, 0));
      b.add(P('box', this.std('#1d1f22', 0.9), len - 6, 2, 36, 0, 26, 0));
      for (let k = -len / 2 + 20; k < len / 2; k += 50) { b.add(P('box', steel, 4, 22, 4, k, 11, 18)); b.add(P('box', steel, 4, 22, 4, k, 11, -18)); }
      add(b, x, y, horiz ? 0 : Math.PI / 2);
    }
    for (const [x, y] of D.cones || []) {
      const cn = new THREE.Group();
      cn.add(P('box', this.std('#ff7b00', 0.7), 18, 2, 18, 0, 1, 0));
      cn.add(P('cone', this.std('#ff7b00', 0.6), 8, 28, 8, 0, 15, 0));
      cn.add(P('cyl', this.std('#ffffff', 0.4, 0, { emissive: '#ffffff', emissiveIntensity: 0.2 }), 5.4, 4, 5.4, 0, 16, 0));
      cn.scale.setScalar(0.62); add(cn, x, y);
    }
    // turbo pedleri: parlayan oklar
    this.padMeshes = [];
    for (const pd of World.pads) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(70, 40).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: this.textTexture(['»»»'], { w: 256, h: 128, size: 120, color: '#4cc9f0' }), transparent: true, depthWrite: false, toneMapped: false }));
      m.position.set(pd.x, 1.5, pd.y); m.rotation.y = -pd.a;
      grp.add(m); this.padMeshes.push(m);
    }
    // sokak lambaları
    const H = ROADS.h, V = ROADS.v, off = ROADS.half + 18;
    const glowMat = new THREE.SpriteMaterial({ map: Tex.glow(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.lampGlowMat = glowMat;
    const lampAt = (x, y, a) => {
      add(this.makeLamp(), x, y, a);
      const gl = new THREE.Sprite(glowMat);
      gl.scale.set(110, 110, 1);
      gl.position.set(x + Math.cos(a) * 30, 140, y + Math.sin(a) * 30);
      grp.add(gl); this.lampGlows.push(gl);
    };
    for (let x = 60; x < WORLD.w; x += 260) {
      if (Math.abs(x - V.x) < 120 || Math.abs(x + 130 - V.x) < 120) continue;
      lampAt(x, H.y - off, Math.PI / 2); lampAt(x + 130, H.y + off, -Math.PI / 2);
    }
    for (let y = World.roadTop + 80; y < WORLD.h; y += 260) {
      if (Math.abs(y - H.y) < 120 || Math.abs(y + 130 - H.y) < 120) continue;
      lampAt(V.x - off, y, 0); lampAt(V.x + off, y + 130, Math.PI);
    }
    // harita çevresindeki binalar (mahalle / sahil kulübeleri / konteyner yığınları / fabrikalar)
    for (const h of World.ring) add(this.makeHouse(h.seed, h.style), h.x, h.y, h.a);
    this.buildBags();
    grp.add(this.makeMyHome());
    grp.add(this.makeMarket());
    grp.add(this.makeEmlak());
    // sahil: su yüzeyi
    if (z.deco === 'beach') {
      const wl = Math.max(0, z.spawnTop - 40);
      const water = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.w + 14000, wl + 7000).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: '#1f8fc4', roughness: 0.12, metalness: 0.3, transparent: true, opacity: 0.88 }));
      water.position.set(WORLD.w / 2, 3, wl - (wl + 7000) / 2);
      grp.add(water); this.water = water;
    } else this.water = null;
    this.bakeStatic(grp);
    S.add(grp);
    this.facKey = '';
    this.snapNext = true;
  },

  /* ---------- tesis ---------- */
  buildFacility() {
    const S = this.scene, F = Game.S.facility;
    if (this.facGroup) S.remove(this.facGroup);
    this.smokers = this.smokers.filter(s => s[4] !== 'fac');
    const grp = this.facGroup = new THREE.Group();
    const P = (geo, mat, sx, sy, sz, x, y, z) => this.part(geo, mat, sx, sy, sz, x, y, z);
    if (!F.owned) {
      const sg = new THREE.Group(), post = this.tex('wood', 6, 60, 30);
      sg.add(P('box', post, 4, 60, 4, 0, 30, -30));
      sg.add(P('box', post, 4, 60, 4, 0, 30, 30));
      const bd = this.sign('SATILIK ARSA · ' + money(FACILITY.landCost), 90, 30, { bg: '#fefae0', color: '#6b4226' });
      bd.position.set(1, 70, 0); bd.rotation.y = Math.PI / 2; sg.add(bd);
      const bk = this.sign('SATILIK ARSA · ' + money(FACILITY.landCost), 90, 30, { bg: '#fefae0', color: '#6b4226' });
      bk.position.set(-1, 70, 0); bk.rotation.y = -Math.PI / 2; sg.add(bk);
      sg.position.set(STATION.x + 150, 0, STATION.y - 160);
      sg.rotation.y = -Math.PI / 2;
      grp.add(sg);
      S.add(grp); return;
    }
    const yard = new THREE.Mesh(this.geos.disc, this.tex('concrete:#9aa0a3', 700, 700, 120));
    yard.scale.setScalar(FACILITY.yardRadius); yard.position.set(STATION.x, 0.6, STATION.y); yard.receiveShadow = true;
    grp.add(yard);
    // çit
    const N = 90, posts = new THREE.InstancedMesh(this.geos.box, this.std('#6c757d', 0.45, 0.7), N), m4 = new THREE.Matrix4();
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      if (Math.abs(angleDiff(a, Math.PI / 3)) < 0.14) { m4.makeScale(0, 0, 0); posts.setMatrixAt(i, m4); continue; } // giriş
      m4.compose(new THREE.Vector3(STATION.x + Math.cos(a) * FACILITY.yardRadius, 22, STATION.y + Math.sin(a) * FACILITY.yardRadius),
        new THREE.Quaternion(), new THREE.Vector3(3, 44, 3));
      posts.setMatrixAt(i, m4);
    }
    posts.castShadow = true;
    grp.add(posts);
    const railGeo = new THREE.TorusGeometry(FACILITY.yardRadius, 1, 4, 120, TAU - 0.3).rotateX(Math.PI / 2).rotateY(-(Math.PI / 3 + 0.15));
    for (const h of [14, 28, 42]) { const r = new THREE.Mesh(railGeo, this.std('#adb5bd', 0.4, 0.7)); r.position.set(STATION.x, h, STATION.y); grp.add(r); }

    const steel = this.std('#6c757d', 0.4, 0.75), dark = this.std('#25282c', 0.8, 0.2);
    const roll = (g, w, h, x, z) => g.add(P('box', this.tex('rollup', w, h, 40), 1.5, h, w, x, h / 2, z));
    for (const b of FACILITY.buildings) {
      const lv = F.lv[b.id], [x, y] = plotPos(b);
      const g = new THREE.Group();
      g.position.set(x, 0, y);
      g.rotation.y = -Math.atan2(STATION.y - y, STATION.x - x); // +x istasyona bakar
      if (lv <= 0) {
        g.add(P('box', this.tex('concrete:#c9ccc9', 110, 110, 60), 110, 2, 120, 0, 1, 0));
        for (const [px, pz] of [[-55, -60], [55, -60], [-55, 60], [55, 60]]) g.add(P('cyl8', this.std('#ff7b00', 0.6), 2, 20, 2, px, 10, pz));
        const l = this.label([b.icon, money(bldCost(b, 0))], 70, { w: 220, h: 170, size: 74, color: '#fff', stroke: 'rgba(0,0,0,.65)' });
        l.position.y = 50; g.add(l);
        grp.add(g); continue;
      }
      const H = (base) => base * 1.35 + lv * 5;
      let top = 120;
      switch (b.id) {
        case 'sorter': {
          g.add(this.block(100, H(100), 105, 'metal:#d0d5db', 45));
          roll(g, 60, 70, 50.8, 0);
          g.add(P('box', dark, 90, 8, 30, 95, 26, 0));                         // bant
          for (let k = 0; k < 3; k++) g.add(P('box', steel, 4, 22, 30, 70 + k * 25, 11, 0));
          top = H(100); break;
        }
        case 'granule': {
          g.add(this.block(95, H(95), 105, 'metal:#cfe1d8', 45));
          roll(g, 50, 60, 48.3, 25);
          for (const z of [-38]) {
            g.add(P('cyl', this.std('#e9ecef', 0.35, 0.6), 16, 60, 16, 70, 70, z));
            const cn = P('cone', this.std('#e9ecef', 0.35, 0.6), 16, 26, 16, 70, 27, z); cn.rotation.x = Math.PI; g.add(cn);
            g.add(P('box', steel, 3, 40, 3, 60, 20, z + 12)); g.add(P('box', steel, 3, 40, 3, 80, 20, z - 12));
          }
          g.add(P('cyl', steel, 6, 50, 6, -25, H(95) + 25, 40));
          this.smokers.push([g, -25, H(95) + 52, 40, 'fac']);
          top = H(95); break;
        }
        case 'smelter': {
          g.add(this.block(95, H(90), 105, 'brick:#8a3b2a', 70));
          g.add(P('box', this.std('#2b2d31', 0.8), 1.5, 40, 46, 48, 20, 0));
          g.add(P('box', this.std('#ff7b00', 0.4, 0, { emissive: '#ff5a00', emissiveIntensity: 2.2 }), 1, 22, 34, 48.8, 14, 0, false));
          g.add(P('cyl', this.tex('brick:#7a3324', 60, 260, 60), 13, 260, 13, -20, 130, 25));
          g.add(P('cyl', this.std('#2b2d31', 0.7), 14, 8, 14, -20, 262, 25));
          this.smokers.push([g, -20, 268, 25, 'fac']);
          top = H(90); break;
        }
        case 'press': {
          g.add(this.block(100, H(85), 105, 'metal:#a9b4c2', 45));
          roll(g, 60, 64, 50.8, 0);
          for (let k = 0; k < 2 + Math.min(4, lv); k++) {
            g.add(P('box', this.std(k % 2 ? '#c49a6c' : '#8fb0c8', 0.95), 28, 22, 28, 75 + (k % 2) * 30, 11 + Math.floor(k / 4) * 22, -48 + ((k >> 1) % 2) * 30));
          }
          top = H(85); break;
        }
        case 'ewaste': {
          g.add(this.block(95, H(110), 105, 'facade:#dee2e6:office', 64));
          g.add(P('box', this.glass(), 1.5, 40, 36, 48.2, 20, 0));
          g.add(P('cyl', steel, 5, 40, 5, -30, H(110) + 20, -40));
          this.smokers.push([g, -30, H(110) + 42, -40, 'fac']);
          top = H(110); break;
        }
        case 'garage': {
          g.add(this.block(105, H(100), 110, 'metal:#e9c46a', 45));
          for (const z of [-35, 0, 35]) roll(g, 30, 70, 53.3, z);
          g.add(P('box', this.std('#f4a261', 0.6, 0.2), 6, 10, 112, 53.5, H(100) - 10, 0));
          top = H(100); break;
        }
        case 'silo': {
          const n = Math.min(4, 2 + Math.floor(lv / 3)), hh = 200 + lv * 6;
          for (let k = 0; k < n; k++) {
            const zz = (k - (n - 1) / 2) * 44;
            g.add(P('cyl', this.std('#d9dee3', 0.3, 0.7), 20, hh, 20, 0, hh / 2, zz));
            g.add(P('cone', this.std('#c3c9ce', 0.3, 0.7), 21, 16, 21, 0, hh + 8, zz));
            for (let r = 0; r < 4; r++) g.add(P('cyl', this.std('#adb5bd', 0.4, 0.7), 20.6, 2, 20.6, 0, 30 + r * hh / 4, zz));
          }
          g.add(P('box', steel, 10, 6, (n - 1) * 44 + 20, 0, hh + 10, 0));
          top = hh + 20; break;
        }
        case 'qc': {
          g.add(this.block(80, H(105), 105, 'facade:#bfd7ea:office', 64));
          const arch = new THREE.Group(); arch.position.x = 70;
          arch.add(P('box', steel, 6, 50, 6, 0, 25, 22)); arch.add(P('box', steel, 6, 50, 6, 0, 25, -22));
          arch.add(P('box', steel, 6, 6, 50, 0, 50, 0));
          const laser = P('box', this.std('#ff006e', 0.3, 0, { emissive: '#ff006e', emissiveIntensity: 2 }), 1, 2, 40, 0, 25, 0);
          laser.castShadow = false; arch.add(laser); g.userData.laser = laser;
          g.add(arch);
          g.add(P('box', dark, 90, 6, 24, 70, 4, 0));
          top = H(105); break;
        }
        case 'solar': {
          const n = Math.min(12, 3 + lv);
          for (let k = 0; k < n; k++) {
            const px = ((k % 4) - 1.5) * 42, pz = (Math.floor(k / 4) - 1) * 34;
            const pn = P('box', this.tex('solar', 38, 24, 38, { roughness: 0.25, metalness: 0.5 }), 38, 1.5, 24, px, 16, pz);
            pn.rotation.z = 0.5; g.add(pn);
            g.add(P('box', steel, 2, 14, 2, px - 6, 7, pz)); g.add(P('box', steel, 2, 20, 2, px + 6, 10, pz));
          }
          top = 30; break;
        }
      }
      // çatı üstü klimalar (seviye arttıkça)
      if (!['silo', 'solar'].includes(b.id)) for (let k = 0; k < Math.min(3, lv >> 2); k++) g.add(P('box', this.std('#ced4da', 0.5, 0.5), 18, 12, 18, -30 + k * 26, top + 6, -40));
      const l = this.label([`${b.icon} Sv.${lv}`], 70, { w: 256, h: 96, size: 56, bg: 'rgba(15,22,30,.82)' });
      l.position.y = top + 50;
      g.add(l);
      grp.add(g);
    }
    S.add(grp);
  },

  /* ---------- nesne havuzu ---------- */
  // Sabit (hareket etmeyen) parçaları malzemeye göre tek mesh'te birleştir: geniş haritada
  // yüzlerce ev/ağaç/lamba binlerce çizim çağrısı yerine birkaç düzine çağrıyla çizilir.
  bakeStatic(root) {
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), m = new THREE.Matrix4();
    const buckets = new Map();
    root.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || !o.visible || o === this.water || Array.isArray(o.material) || o.material.transparent) return;
      const ga = o.geometry.attributes;
      if (!ga.normal) return;
      const attrs = ['position', 'normal'].concat(ga.uv ? ['uv'] : [], ga.color ? ['color'] : []);
      const key = `${o.material.uuid}|${attrs}|${o.castShadow}|${o.receiveShadow}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, b = { mat: o.material, attrs, cast: o.castShadow, recv: o.receiveShadow, items: [] });
      b.items.push(o);
    });
    let merged = 0;
    for (const b of buckets.values()) {
      if (b.items.length < 2) continue;
      const arrays = {}, sizes = {};
      for (const a of b.attrs) arrays[a] = [];
      for (const o of b.items) {
        m.multiplyMatrices(inv, o.matrixWorld);
        const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        g.applyMatrix4(m);
        const flip = m.determinant() < 0; // aynalanmış parçalarda üçgen yönünü düzelt
        for (const a of b.attrs) {
          const src = g.attributes[a], n = sizes[a] = src.itemSize, arr = src.array, out = arrays[a];
          if (!flip) for (let i = 0; i < src.count * n; i++) out.push(arr[i]);
          else for (let v = 0; v < src.count; v += 3) for (const k of [0, 2, 1]) for (let c = 0; c < n; c++) out.push(arr[(v + k) * n + c]);
        }
        g.dispose();
        o.parent.remove(o);
        merged++;
      }
      const geo = new THREE.BufferGeometry();
      for (const a of b.attrs) geo.setAttribute(a, new THREE.Float32BufferAttribute(arrays[a], sizes[a]));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, b.mat);
      mesh.castShadow = b.cast; mesh.receiveShadow = b.recv;
      root.add(mesh);
    }
    this.bakeInfo = { merged, buckets: buckets.size };
  },

  // çöp atan sakinin başındaki ❗ işareti
  flagMat() {
    if (this.mats.flag) return this.mats.flag;
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#ff3b55'; g.beginPath(); g.arc(32, 32, 28, 0, TAU); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 4; g.stroke();
    g.fillStyle = '#fff'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', 32, 35);
    const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding;
    return (this.mats.flag = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, toneMapped: false }));
  },

  sync(list, make, update) {
    const seen = this.seen;
    for (const o of list) {
      if (o.dead) continue;
      let m = this.meshes.get(o);
      if (!m) { m = make(o); this.meshes.set(o, m); this.scene.add(m); }
      seen.add(o);
      update(m, o);
    }
  },

  glowMat(glow) {
    const k = 'g_' + glow;
    if (!this.mats[k]) {
      const tex = new THREE.CanvasTexture(Sprites.glow[glow]);
      this.mats[k] = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
    }
    return this.mats[k];
  },

  /* ---------- kamera ---------- */
  // fareyle bakış: dx/dy piksel
  look(dx, dy, k = 0.0032) {
    k *= Settings.lookK(); dy *= Settings.lookY();
    if (!this.active || (Home.inside && this.mode !== 1)) return;
    if (Game.isVehicle()) { this.lookOff = (this.lookOff || 0) + dx * k; this.lookIdle = 0; }
    else this.yaw += dx * k;
    this.pitch = clamp(this.pitch + dy * k, -1.2, 1.3);
  },

  updateCamera(dt) {
    const G = Game, p = G.player, veh = G.isVehicle(), cam = this.camera;
    if (this.snapNext && !Home.inside) { this.yaw = p.angle; this.lookOff = 0; }
    if (veh) {
      // araçta kamera kamyonu takip eder; fareyle etrafa bakınca bir süre sonra arkaya döner
      this.lookIdle = (this.lookIdle || 0) + dt;
      if (this.lookIdle > 1.3) this.lookOff = lerpAngle(this.lookOff || 0, 0, 1 - Math.exp(-dt * 2.5));
      const rate = this.snapNext ? 1 : 1 - Math.exp(-dt * 4.5);
      this.yaw = lerpAngle(this.yaw, p.angle + (this.lookOff || 0), rate);
    }
    const fx = Math.cos(this.yaw), fy = Math.sin(this.yaw);
    const [sx, sy] = FX.offset();
    if (Home.inside && this.mode !== 1) {
      // ev içi: tavansız "oyuncak ev" kamerası
      const k = Math.max(0.8, ROOM.w / 620);
      const cx = clamp(p.x, ROOM.x0 + ROOM.w * 0.3, ROOM.x0 + ROOM.w * 0.7);
      const want = new THREE.Vector3(cx, 430 * k, ROOM.y0 + ROOM.h + 250 * k);
      if (this.snapNext) cam.position.copy(want); else cam.position.lerp(want, 1 - Math.exp(-dt * 5));
      cam.lookAt(cx, 0, ROOM.y0 + ROOM.h * 0.48);
      this.yaw = -Math.PI / 2;
    } else if (this.mode === 1) {
      const pt = clamp(this.pitch, -1.2, 1.2);
      const fwd = veh ? 46 * TRUCK_SCALE : 4, h = (veh ? 60 * TRUCK_SCALE : 37) + (veh ? 0 : p.z || 0);
      cam.position.set(p.x + fx * fwd + sx * 0.3, h + sy * 0.3, p.y + fy * fwd);
      const c = Math.cos(pt) * 300;
      cam.lookAt(cam.position.x + fx * c, cam.position.y - Math.sin(pt) * 300, cam.position.z + fy * c);
    } else {
      const pt = clamp(this.pitch, -0.05, 1.3);
      const D = (veh ? 340 : 150) * this.zoom, th = (veh ? 45 : 30) + (p.z || 0);
      let hd = Math.cos(pt) * D;
      const want = new THREE.Vector3(p.x - fx * hd, Math.max(10, th + Math.sin(pt) * D), p.y - fy * hd);
      // kamera binanın içine girmesin: oyuncudan kameraya doğru ilerle, ilk binada dur
      const blk = G.facBlockers.concat(World.blockers.filter(b => b.r >= 55)); // tesis, ev ve market duvarları
      if (blk.length) {
        for (let k = 1; k <= 14; k++) {
          const f = k / 14, x = p.x - fx * hd * f, y = p.y - fy * hd * f;
          if (blk.some(b => (x - b.x) ** 2 + (y - b.y) ** 2 < (b.r + 26) ** 2)) {
            const ff = Math.max(0.25, (k - 1) / 14);
            want.set(p.x - fx * hd * ff, Math.max(10, th + Math.sin(pt) * D * ff), p.y - fy * hd * ff);
            break;
          }
        }
      }
      if (this.snapNext) cam.position.copy(want);
      else cam.position.lerp(want, 1 - Math.exp(-dt * 14));
      cam.position.x += sx; cam.position.y += sy;
      // ekran ortası (nişangah) karakterin biraz önündeki zemine denk gelsin
      const ah = veh ? 160 : 85;
      cam.lookAt(p.x + fx * ah, veh ? 20 : 8, p.y + fy * ah);
    }
    this.snapNext = false;
  },

  pick(sx, sy) {
    if (!this.ok) return [0, 0];
    const v = new THREE.Vector2((sx / window.innerWidth) * 2 - 1, -(sy / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(v, this.camera);
    const out = new THREE.Vector3(), r = this.raycaster.ray;
    if (r.direction.y < -0.02 && r.intersectPlane(this.groundPlane, out)) {
      if (Math.hypot(out.x - Game.player.x, out.z - Game.player.y) < 1600) return [out.x, out.z];
    }
    const l = Math.hypot(r.direction.x, r.direction.z) || 1;
    return [Game.player.x + (r.direction.x / l) * 1200, Game.player.y + (r.direction.z / l) * 1200];
  },

  // dünya noktası → ekran [x, y, piksel/birim] (arkadaysa null)
  project(x, h, y) {
    const v = this._pv || (this._pv = new THREE.Vector3());
    v.set(x, h, y);
    const d = v.distanceTo(this.camera.position);
    v.project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    const W = window.innerWidth, H = window.innerHeight;
    const k = H / (2 * Math.tan((this.camera.fov * Math.PI) / 360) * d);
    return [(v.x + 1) * W / 2, (1 - v.y) * H / 2, k];
  },

  // bacalardan yükselen duman
  updateSmoke(dt) {
    this.smokeT -= dt;
    if (this.smokeT <= 0 && this.smokers.length) {
      this.smokeT = 0.2 / (this.busy || 1);
      const v = new THREE.Vector3();
      for (const [g, x, h, z] of this.smokers) {
        if (!g.parent || Math.random() < 0.35) continue;
        v.set(x, h, z); g.localToWorld(v);
        if (Math.hypot(v.x - Game.player.x, v.z - Game.player.y) > 2400) continue;
        let s = this.smoke.find(q => !q.visible);
        if (!s) {
          if (this.smoke.length > 100) continue;
          s = new THREE.Sprite(this.smokeMat.clone()); this.smoke.push(s); this.scene.add(s);
        }
        s.visible = true; s.position.copy(v); s.userData.t = 0; s.userData.vx = 12 + Math.random() * 10;
      }
    }
    for (const s of this.smoke) {
      if (!s.visible) continue;
      const u = s.userData; u.t += dt;
      if (u.t > 5) { s.visible = false; continue; }
      s.position.y += dt * 38; s.position.x += dt * u.vx;
      const sc = 30 + u.t * 26; s.scale.set(sc, sc, 1);
      s.material.opacity = 0.55 * (1 - u.t / 5);
      s.material.rotation += dt * 0.3;
    }
  },

  /* ---------- her kare ---------- */
  render() {
    const G = Game, S = G.S, t = G.time, p = G.player;
    if (this.canvas.style.display !== 'block') this.canvas.style.display = 'block';
    const dt = clamp(t - this.lastT, 0, 0.1); this.lastT = t;
    if (this.zoneKey !== World.deco) { this.zoneKey = World.deco; this.buildZone(); }
    const fk = S.facility.owned + '|' + Object.values(S.facility.lv).join(',');
    if (fk !== this.facKey) { this.facKey = fk; this.buildFacility(); }

    // gökyüzü, sis ve ışık (gece / yağmur)
    const night = clamp(Weather.dark / WEATHER.nightDark, 0, 1), rain = Weather.rain;
    const tint = new THREE.Color(this.skyTint || '#ffffff').lerp(new THREE.Color('#8a96a3'), rain * 0.75).lerp(new THREE.Color('#121a3a'), night * 0.92);
    if (Weather.flash > 0) tint.lerp(new THREE.Color('#ffffff'), Weather.flash * 0.7);
    this.sky.material.color.copy(tint);
    const fogC = new THREE.Color('#cfe8f3').multiply(tint);
    this.scene.fog.color.copy(fogC);
    this.renderer.setClearColor(fogC);
    this.scene.fog.near = 1200 - rain * 600; this.scene.fog.far = 4600 - rain * 2000 - night * 1300;
    this.sky.position.copy(this.camera.position);
    this.hemi.intensity = 0.75 - night * 0.55 - rain * 0.2 + Weather.flash * 1.2;
    this.sun.intensity = Math.max(0.06, 2.0 - night * 1.9 - rain * 1.1);
    this.sun.color.set(night > 0.5 ? '#9db4ff' : '#fff0d6');
    this.sun.position.set(p.x + 520, 1100, p.y + 380);
    this.sun.target.position.set(p.x, 0, p.y);
    this.stationLight.intensity = night * 2.2;
    this.facLight.intensity = S.facility.owned ? night * 1.6 : 0;
    for (const m of this.nightMats) m.emissiveIntensity = night * 1.1;
    this.lampMat.emissiveIntensity = 0.1 + night * 2.5;
    if (this.lampGlowMat) this.lampGlowMat.opacity = night;
    for (const gl of this.lampGlows) gl.visible = night > 0.05;

    this.updateCamera(dt);

    // oyuncu
    const eq = EQUIPMENT[S.eqTier], veh = !!eq.vehicle, mega = eq.kind === 'mega';
    const Wr = S.wear, pk = veh ? (mega ? 'mega' : 'truck') : 'walk|' + [Wr.head, Wr.body, Wr.hands, Wr.feet, Wr.back, Wr.acc].join();
    if (this.playerKind !== pk) {
      if (this.playerMesh) this.scene.remove(this.playerMesh);
      this.playerMesh = veh ? this.makeTruck(mega, G.truckBody(mega)) : this.makeWalker(null, S.wear);
      this.playerKind = pk;
      this.scene.add(this.playerMesh);
    }
    const pm = this.playerMesh;
    pm.position.set(p.x, 0, p.y);
    pm.rotation.y = -p.angle;
    pm.visible = this.mode !== 1;
    if (veh) {
      const u = pm.userData;
      u.body.color.set(G.truckBody(mega));
      for (const w of u.front) w.rotation.y = -p.steer * 0.5;
      for (const w of u.wheels) w.rotation.z -= (p.spd * dt) / 12;
      u.bar.material.emissiveIntensity = 0.4 + 0.8 * (Math.sin(t * 12) > 0 ? 1 : 0);
      pm.position.y = p.moving ? Math.sin(t * 30) * 0.4 : 0;
      this.head.intensity = night * 3.2;
      const hx = Math.cos(p.angle), hy = Math.sin(p.angle);
      this.head.position.set(p.x + hx * 75, 34, p.y + hy * 75);
      this.head.target.position.set(p.x + hx * 450, 0, p.y + hy * 450);
      this.walkLight.intensity = 0;
    } else {
      pm.scale.setScalar(WALK_SCALE);
      this.setWalkerTool(pm, Home.inside ? -1 : S.eqTier);
      const run = G.sprinting && p.moving;
      const sw = p.moving ? Math.sin(p.step * 1.2) * (run ? 1.05 : 0.65) : 0;
      const u = pm.userData;
      pm.rotation.z = lerp(pm.rotation.z, run ? -0.22 : 0, 0.2); // koşarken öne eğil
      u.legs[0].rotation.z = sw; u.legs[1].rotation.z = -sw;
      const cart = S.eqTier > 0 && !Home.inside;
      u.arms[0].rotation.z = cart ? -1.0 : -sw * (run ? 1.1 : 0.8); u.arms[1].rotation.z = cart ? -1.0 : sw * (run ? 1.1 : 0.8);
      const air = p.z || 0;
      pm.position.y = air + (p.moving && air <= 0 ? Math.abs(Math.sin(p.step * 1.2)) * 1.6 : 0);
      if (air > 0) { u.legs[0].rotation.z = 0.5; u.legs[1].rotation.z = -0.3; u.arms[0].rotation.z = u.arms[1].rotation.z = -2.2; }
      if (u.umb) {
        u.umb.visible = !Home.inside && Weather.rain > 0.3 && this.mode !== 1;
        if (u.umb.visible) u.arms[1].rotation.z = -0.85; // şemsiyeyi tutan kol
      }
      this.head.intensity = 0;
      this.walkLight.intensity = Home.inside ? 0 : night * (Wear.on('headlamp') ? 3.2 : 1.5);
      this.walkLight.position.set(p.x, 80, p.y);
    }

    // toplama halkası
    const r = G.stats.reach;
    this.ringMesh.position.x = this.ringFill.position.x = p.x;
    this.ringMesh.position.z = this.ringFill.position.z = p.y;
    this.ringMesh.scale.setScalar(r); this.ringFill.scale.setScalar(r);
    const full = S.bagCount >= G.stats.capacity;
    this.ringMesh.material.color.set(full ? '#ff5d73' : G.collectLevel > 0 ? '#7cff9b' : '#ffffff');
    this.ringMesh.material.opacity = 0.3 + G.collectLevel * 0.3;
    this.ringMesh.visible = this.ringFill.visible = !Home.inside;
    this.updateRoom(t, night);

    // istasyon ve animasyonlar
    this.stationSign.material.rotation = Math.sin(t * 1.5) * 0.15;
    this.stationSign.position.y = 205 + Math.sin(t * 2) * 5;
    this.sellRing.material.opacity = G.sell.active ? 0.6 + 0.3 * Math.sin(t * 10) : G.inStation ? 0.35 : 0;
    if (this.padMeshes) for (const m of this.padMeshes) m.material.opacity = 0.55 + 0.45 * Math.sin(t * 6);
    if (this.water) this.water.position.y = 3 + Math.sin(t * 1.6) * 1.5;
    if (this.facGroup) for (const g of this.facGroup.children) if (g.userData.laser) g.userData.laser.position.y = 25 + Math.sin(t * 4) * 18;
    this.updateSmoke(dt);

    // dinamik nesneler
    this.seen = new Set();
    this.sync(G.cars, c => { const m = this.makeCar(c.color, c.van); m.scale.setScalar(1.5); return m; }, (m, c) => { m.position.set(c.x, 0, c.y); m.rotation.y = -c.angle; });
    this.sync(G.trucks, () => { const m = this.makeTruck(false, '#f4a261', true); m.scale.setScalar(1.15); return m; }, (m, tr) => {
      m.position.set(tr.x, 0, tr.y); m.rotation.y = -tr.angle;
      m.userData.bar.material.emissiveIntensity = 0.4 + 0.8 * (Math.sin(t * 12) > 0 ? 1 : 0);
      for (const w of m.userData.wheels) w.rotation.z -= ((tr.spd || 0) * dt) / 12;
    });
    const far2n = 2600 * 2600;
    this.sync(G.npcs.filter(n => (n.x - p.x) ** 2 + (n.y - p.y) ** 2 < far2n), n => {
      if (n.umb === undefined) n.umb = Math.random() < 0.65 ? NPC.shirts[Math.floor(Math.random() * NPC.shirts.length)] : null;
      const m = this.makeWalker(n, n.umb ? { acc: 'umbrella', umbColor: n.umb } : null); m.scale.setScalar(WALK_SCALE * (n.kid ? 0.72 : 1));
      const f = new THREE.Sprite(this.flagMat()); f.scale.set(26, 26, 1); f.position.y = 92; m.add(f); m.userData.flag = f;
      return m;
    }, (m, n) => {
      m.position.set(n.x, n.moving ? Math.abs(Math.sin(n.step * 1.2)) * 1.2 : 0, n.y); m.rotation.y = -n.angle;
      const u = m.userData, sw = n.moving ? Math.sin(n.step * 1.2) * 0.6 : 0;
      u.legs[0].rotation.z = sw; u.legs[1].rotation.z = -sw;
      u.arms[0].rotation.z = n.throwT > 0 ? 1.6 * (n.throwT / 0.6) : -sw * 0.7; u.arms[1].rotation.z = sw * 0.7;
      u.flag.visible = n.flag > 0 && !(n.sayT > 0);
      // konuşma baloncuğu
      if (n.sayT > 0) {
        if (u.bubTxt !== n.sayText) {
          if (u.bub) { m.remove(u.bub); u.bub.material.map.dispose(); u.bub.material.dispose(); }
          const w = Math.max(300, Math.min(900, 30 + n.sayText.length * 24));
          const b = this.label([n.sayText], w * 0.26 / m.scale.x, { w, h: 96, size: 40, bg: 'rgba(255,255,255,.96)', color: '#1b1b1b', border: '#1b1b1b', radius: 40 });
          b.material.depthTest = false; b.renderOrder = 10;
          m.add(b); u.bub = b; u.bubTxt = n.sayText;
        }
        u.bub.position.y = 96 + Math.sin(t * 3) * 2; u.bub.material.opacity = Math.min(1, n.sayT * 3); u.bub.visible = true;
      } else if (u.bub) u.bub.visible = false;
      if (n.talkT > 0) u.arms[0].rotation.z = -2.6 + Math.sin(t * 10) * 0.35; // el sallar
      if (u.umb) { u.umb.visible = Weather.rain > 0.3; if (u.umb.visible && !(n.throwT > 0)) u.arms[1].rotation.z = -0.85; }
      if (n.flag > 0) u.flag.position.y = 92 + Math.sin(t * 6) * 4;
    });
    this.sync(G.drones, () => this.makeDrone(), (m, d) => {
      m.position.set(d.x, 70 + Math.sin(t * 3 + (d.ph || 0)) * 5, d.y);
      m.rotation.z = clamp(-(d.vx || 0) / 600, -0.3, 0.3); m.rotation.x = clamp((d.vy || 0) / 600, -0.3, 0.3);
      for (const rr of m.userData.rotors) rr.rotation.y += dt * 45;
    });
    for (const [o, m] of this.meshes) if (!this.seen.has(o)) { this.scene.remove(m); this.meshes.delete(o); }

    // çöpler: her tür için tek InstancedMesh
    for (const k in this.trashInst) this.trashInst[k].count = 0;
    let ng = 0;
    const D = this._d, cx = p.x, cy = p.y, far2 = 2000 * 2000;
    for (const tr of G.trash) {
      if (tr.dead) continue;
      const dx = tr.x - cx, dy = tr.y - cy;
      if (dx * dx + dy * dy > far2) continue;
      const age = t - tr.born;
      if (age < 0) continue;
      const tt = TRASH_TYPES[tr.type], im = this.trashInst[tr.type];
      if (im.count >= 700) continue;
      if (tt.lifetime && tr.life < 5 && tr.state === 0 && Math.sin(t * 18) < 0) continue;
      let sc = (age < 0.4 ? Math.max(0.01, easeOutBack(age / 0.4)) : 1);
      let h = 0;
      if (tr.state === 1) {
        sc *= tr.fsc; h = 12 + Math.sin(Math.min(1, tr.flyT / 0.7) * Math.PI) * 40;
        D.rotation.set(tr.rot * 0.7, tr.rot, tr.rot * 0.5);
      } else {
        D.rotation.set(0, tr.wob * TAU + (tt.rare ? t * 1.2 : 0), 0);
        if (tt.rare) h = 4 + Math.sin(t * 3 + tr.wob * 10) * 3;
      }
      D.position.set(tr.x, h, tr.y);
      D.scale.setScalar(sc);
      D.updateMatrix();
      im.setMatrixAt(im.count++, D.matrix);
      if (tt.rare && tr.state === 0) {
        let gs = this.glowPool[ng];
        if (!gs) { gs = new THREE.Sprite(this.glowMat(tt.glow)); this.glowPool.push(gs); this.scene.add(gs); }
        ng++;
        if (gs.material !== this.glowMat(tt.glow)) gs.material = this.glowMat(tt.glow);
        const R = tt.size * 2.1 * (1 + 0.18 * Math.sin(t * 5 + tr.wob * 10));
        gs.scale.set(R, R, 1); gs.position.set(tr.x, 6 + h, tr.y); gs.visible = true;
      }
    }
    for (const k in this.trashInst) this.trashInst[k].instanceMatrix.needsUpdate = true;
    for (let i = ng; i < this.glowPool.length; i++) this.glowPool[i].visible = false;

    this.renderer.render(this.scene, this.camera);
  },
};

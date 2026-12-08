'use strict';
/* =========================================================
 *  3D GÖRÜNÜM — Three.js ile oyun dünyasının 3 boyutlu çizimi
 *  Oyun mantığı aynen 2D koordinatlarda çalışır:
 *    dünya (x, y)  →  three (x, yükseklik, y)
 *    2D açı a      →  rotation.y = -a   (modeller +x yönüne bakar)
 *  Kamera modları: 0 = 3. şahıs (arkadan), 1 = 1. şahıs (kabin), 2 = klasik 2D
 * ========================================================= */
const VIEW_NAMES = ['🎥 3. Şahıs', '👀 1. Şahıs', '🗺️ 2D Üstten'];

const View3D = {
  ok: false, mode: 0,
  renderer: null, scene: null, camera: null, canvas: null,
  yaw: 0, zoom: 1, lastT: 0, snapNext: true,
  zoneKey: null, facKey: '', meshes: new Map(),
  trashPool: [], glowPool: [],
  mats: {}, geos: {},

  get active() { return this.ok && this.mode < 2; },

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
      this.renderer = r;
    } catch (e) {
      console.warn('WebGL yok, 2D moda geçiliyor', e);
      this.mode = 2; return;
    }
    this.ok = true;
    const S = this.scene = new THREE.Scene();
    S.fog = new THREE.Fog(0x8ecae6, 900, 2700);
    this.camera = new THREE.PerspectiveCamera(60, 1, 4, 6000);
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    // ışıklar
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x445533, 0.8);
    S.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xfff2d6, 0.95);
    sun.castShadow = true;
    const small = Math.min(window.innerWidth, window.innerHeight) < 600;
    sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    const sc = sun.shadow.camera;
    sc.left = -650; sc.right = 650; sc.top = 650; sc.bottom = -650; sc.near = 10; sc.far = 2500;
    sun.shadow.bias = -0.0008;
    S.add(sun); S.add(sun.target);
    this.stationLight = new THREE.PointLight(0xfff0c0, 0, 700, 1.6);
    this.stationLight.position.set(STATION.x, 140, STATION.y);
    S.add(this.stationLight);
    this.facLight = new THREE.PointLight(0xffd9a0, 0, 900, 1.6);
    this.facLight.position.set(STATION.x, 220, STATION.y);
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
    this.camera.fov = w < h ? 72 : 60;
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

  /* ---------- ortak geometri ve malzemeler ---------- */
  mat(color, opt = {}) {
    const key = color + JSON.stringify(opt);
    if (!this.mats[key]) this.mats[key] = new THREE.MeshLambertMaterial(Object.assign({ color }, opt));
    return this.mats[key];
  },

  buildShared() {
    const G = this.geos;
    G.box = new THREE.BoxGeometry(1, 1, 1);
    G.cyl = new THREE.CylinderGeometry(1, 1, 1, 14);
    G.cone = new THREE.ConeGeometry(1, 1, 12);
    G.sph = new THREE.SphereGeometry(1, 14, 10);
    G.ico = new THREE.IcosahedronGeometry(1, 0);
    G.wheel = new THREE.CylinderGeometry(1, 1, 1, 14).rotateX(Math.PI / 2);
    G.ring = new THREE.RingGeometry(0.94, 1, 64).rotateX(-Math.PI / 2);
    G.disc = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
    G.torus = new THREE.TorusGeometry(1, 0.38, 8, 16).rotateX(Math.PI / 2);
  },

  part(geo, color, sx, sy, sz, x = 0, y = 0, z = 0, opt) {
    const m = new THREE.Mesh(this.geos[geo], typeof color === 'object' ? color : this.mat(color, opt));
    m.scale.set(sx, sy, sz); m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  },

  textTexture(lines, opt = {}) {
    const c = document.createElement('canvas');
    const w = opt.w || 256, h = opt.h || 128;
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (opt.bg) {
      g.fillStyle = opt.bg; roundRectPath(g, 4, 4, w - 8, h - 8, 18); g.fill();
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
    return t;
  },

  label(lines, scale = 90, opt = {}) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.textTexture(lines, opt), transparent: true, depthWrite: false, fog: false }));
    const w = opt.w || 256, h = opt.h || 128;
    sp.scale.set(scale, scale * h / w, 1);
    return sp;
  },

  /* ---------- modeller ---------- */
  makeTruck(mega, paint) {
    const g = new THREE.Group(), L = mega ? 1.15 : 1;
    const body = new THREE.MeshLambertMaterial({ color: paint });
    g.add(this.part('box', '#2b2d31', 104 * L, 12, 38, 0, 16, 0));                // şasi
    g.add(this.part('box', body, 64 * L, 42, 42, -16 * L, 43, 0));               // sıkıştırıcı kasa
    g.add(this.part('box', '#f1f1f1', 30, 34, 42, 36 * L, 39, 0));               // kabin
    g.add(this.part('box', '#1d3557', 2, 15, 36, 51.2 * L, 45, 0));              // ön cam
    g.add(this.part('box', '#1d3557', 18, 12, 1, 38 * L, 45, 21.2));             // yan camlar
    g.add(this.part('box', '#1d3557', 18, 12, 1, 38 * L, 45, -21.2));
    g.add(this.part('box', '#ffd166', 1, 6, 9, 51.5 * L, 26, 14, { emissive: '#ffd166', emissiveIntensity: 0.6 }));
    g.add(this.part('box', '#ffd166', 1, 6, 9, 51.5 * L, 26, -14, { emissive: '#ffd166', emissiveIntensity: 0.6 }));
    g.add(this.part('box', '#d62828', 1, 5, 7, -52 * L, 24, 15, { emissive: '#d62828', emissiveIntensity: 0.5 }));
    g.add(this.part('box', '#d62828', 1, 5, 7, -52 * L, 24, -15, { emissive: '#d62828', emissiveIntensity: 0.5 }));
    const stripe = this.part('box', '#ffffff', 64 * L, 4, 43, -16 * L, 30, 0);
    g.add(stripe);
    const beacon = this.part('box', '#ff9f1c', 8, 5, 14, 36 * L, 59, 0, { emissive: '#ff9f1c', emissiveIntensity: 0.9 });
    g.add(beacon);
    // ♻️ yan logo
    const logoMat = new THREE.MeshBasicMaterial({ map: this.textTexture(['♻️'], { w: 128, h: 128, size: 96 }), transparent: true });
    for (const s of [1, -1]) {
      const lg = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), logoMat);
      lg.position.set(-16 * L, 46, s * 21.3); if (s < 0) lg.rotation.y = Math.PI;
      g.add(lg);
    }
    const front = [];
    for (const [x, z] of [[32 * L, 21], [32 * L, -21], [-28 * L, 21], [-28 * L, -21], [-44 * L, 21], [-44 * L, -21]]) {
      const piv = new THREE.Group(); piv.position.set(x, 11, z);
      piv.add(this.part('wheel', '#1b1b1b', 11, 11, 8));
      piv.add(this.part('wheel', '#9aa0a6', 5, 5, 8.6));
      g.add(piv);
      if (x > 0) front.push(piv);
    }
    if (mega) {
      g.add(this.part('box', '#6c757d', 6, 22, 50, 62 * L, 26, 0));
      g.add(this.part('box', '#e63946', 14, 26, 14, 68 * L, 26, 22));
      g.add(this.part('box', '#e63946', 14, 26, 14, 68 * L, 26, -22));
      g.add(this.part('box', '#adb5bd', 14, 26, 6, 68 * L, 26, 12));
      g.add(this.part('box', '#adb5bd', 14, 26, 6, 68 * L, 26, -12));
    }
    g.userData = { body, front, beacon };
    return g;
  },

  makeWalker() {
    const g = new THREE.Group();
    const legs = [];
    for (const z of [5, -5]) {
      const piv = new THREE.Group(); piv.position.set(0, 18, z);
      piv.add(this.part('box', '#264653', 6, 18, 6, 0, -9, 0));
      g.add(piv); legs.push(piv);
    }
    g.add(this.part('box', '#2a9d8f', 12, 20, 18, 0, 28, 0));       // yelek
    g.add(this.part('box', '#ffd166', 12.4, 3, 18.4, 0, 30, 0));    // reflektör şerit
    g.add(this.part('sph', '#f4c095', 7.5, 7.5, 7.5, 0, 45, 0));    // kafa
    g.add(this.part('cyl', '#ff9f1c', 8.5, 3, 8.5, 0, 51, 0));      // şapka
    g.add(this.part('box', '#ff9f1c', 8, 1.5, 12, 6, 50, 0));       // siper
    const tool = new THREE.Group(); g.add(tool);
    g.userData = { legs, tool, toolTier: -1 };
    return g;
  },

  setWalkerTool(g, tier) {
    const u = g.userData;
    if (u.toolTier === tier) return;
    u.toolTier = tier;
    while (u.tool.children.length) u.tool.remove(u.tool.children[0]);
    const T = u.tool;
    if (tier === 0) {
      T.add(this.part('box', '#c1121f', 26, 2, 2, 16, 26, 10));
      T.add(this.part('box', '#c1121f', 26, 2, 2, 16, 26, 13));
    } else {
      // el arabası (çöp konteyneri)
      T.add(this.part('box', tier === 2 ? '#577590' : '#38b000', 26, 26, 26, 28, 22, 0));
      T.add(this.part('box', '#2b2d31', 28, 3, 28, 28, 36, 0));
      for (const z of [12, -12]) T.add(this.part('wheel', '#1b1b1b', 5, 5, 4, 34, 5, z));
      T.add(this.part('box', '#6c757d', 12, 2, 2, 10, 30, 8));
      T.add(this.part('box', '#6c757d', 12, 2, 2, 10, 30, -8));
      if (tier === 2) {
        T.add(this.part('cyl', '#adb5bd', 6, 22, 6, 28, 48, 0));
        T.add(this.part('cyl', '#4cc9f0', 4, 4, 4, 28, 60, 0, { emissive: '#4cc9f0', emissiveIntensity: 0.8 }));
      }
    }
  },

  makeCar(color, van) {
    const g = new THREE.Group(), L = van ? 1.2 : 1;
    g.add(this.part('box', color, 50 * L, 14, 26, 0, 12, 0));
    g.add(this.part('box', van ? color : '#e9ecef', (van ? 34 : 24) * L, 12, 23, van ? -5 : -3, 25, 0));
    g.add(this.part('box', '#1d3557', 1, 9, 21, (van ? 12 : 9.5) * L, 25, 0));
    for (const [x, z] of [[15, 13], [15, -13], [-15, 13], [-15, -13]]) g.add(this.part('wheel', '#111', 6, 6, 4, x * L, 6, z));
    g.add(this.part('box', '#fff3b0', 1, 4, 6, 25 * L, 14, 8, { emissive: '#fff3b0', emissiveIntensity: 0.7 }));
    g.add(this.part('box', '#fff3b0', 1, 4, 6, 25 * L, 14, -8, { emissive: '#fff3b0', emissiveIntensity: 0.7 }));
    const brake = this.mat('#d00000', { emissive: '#ff0000', emissiveIntensity: 0.2 });
    const b1 = this.part('box', brake, 1, 4, 6, -25 * L, 14, 8), b2 = this.part('box', brake, 1, 4, 6, -25 * L, 14, -8);
    g.add(b1, b2);
    return g;
  },

  makeDrone() {
    const g = new THREE.Group();
    g.add(this.part('box', '#4cc9f0', 14, 6, 14, 0, 0, 0, { emissive: '#4cc9f0', emissiveIntensity: 0.25 }));
    const rotors = [];
    for (const [x, z] of [[10, 10], [-10, 10], [10, -10], [-10, -10]]) {
      g.add(this.part('box', '#2b2d31', 2, 2, 2, x, 3, z));
      const r = this.part('box', '#dee2e6', 14, 0.8, 2, x, 5, z);
      g.add(r); rotors.push(r);
    }
    g.userData.rotors = rotors;
    return g;
  },

  /* ---------- statik sahne (istasyon, gökyüzü) ---------- */
  buildStatic() {
    const S = this.scene;
    // dünya dışı zemin
    this.outer = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#3f7a37' }));
    this.outer.position.set(WORLD.w / 2, -1, WORLD.h / 2);
    this.outer.receiveShadow = true;
    S.add(this.outer);

    // Geri dönüşüm istasyonu
    const st = new THREE.Group();
    st.position.set(STATION.x, 0, STATION.y);
    st.add(this.part('cyl', '#d8e2dc', STATION.r, 4, STATION.r, 0, 2, 0));
    st.add(this.part('box', '#2d6a4f', 120, 56, 80, 0, 30, -10));
    st.add(this.part('box', '#1b4332', 128, 8, 88, 0, 62, -10));
    st.add(this.part('box', '#081c15', 50, 30, 2, 0, 26, 31));                 // kapı
    const bins = ['#3a86ff', '#ffbe0b', '#38b000'];
    bins.forEach((c, i) => {
      st.add(this.part('box', c, 20, 26, 20, (i - 1) * 28, 13, 52));
      st.add(this.part('box', '#ffffff', 21, 3, 21, (i - 1) * 28, 27, 52));
    });
    const sign = this.label(['♻️'], 70, { w: 128, h: 128, size: 100 });
    sign.position.set(0, 110, -10); st.add(sign);
    this.stationSign = sign;
    const name = this.label(['GERİ DÖNÜŞÜM'], 120, { w: 512, h: 96, size: 52, bg: 'rgba(27,67,50,.92)', border: '#7cff9b' });
    name.position.set(0, 76, 32); st.add(name);
    // uzaktan görünen ışık sütunu
    const beam = new THREE.Mesh(this.geos.cyl, new THREE.MeshBasicMaterial({ color: '#7cff9b', transparent: true, opacity: 0.13, depthWrite: false, fog: false }));
    beam.scale.set(14, 900, 14); beam.position.set(0, 450, -10);
    st.add(beam);
    this.sellRing = new THREE.Mesh(this.geos.ring, new THREE.MeshBasicMaterial({ color: '#7cff9b', transparent: true, opacity: 0.0, depthWrite: false }));
    this.sellRing.scale.setScalar(STATION.r); this.sellRing.position.y = 5;
    st.add(this.sellRing);
    S.add(st);

    // toplama halkası
    this.ringMesh = new THREE.Mesh(this.geos.ring, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.45, depthWrite: false }));
    this.ringMesh.position.y = 2;
    S.add(this.ringMesh);
    this.ringFill = new THREE.Mesh(this.geos.disc, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.07, depthWrite: false }));
    this.ringFill.position.y = 1.5;
    S.add(this.ringFill);

    // far
    this.head = new THREE.SpotLight(0xfff1c4, 0, 900, 0.5, 0.5, 1.2);
    S.add(this.head); S.add(this.head.target);
    this.walkLight = new THREE.PointLight(0xfff1c4, 0, 320, 1.5);
    S.add(this.walkLight);
  },

  /* ---------- bölge (zemin dokusu + dekorlar) ---------- */
  buildZone() {
    const S = this.scene;
    if (this.zoneGroup) { S.remove(this.zoneGroup); this.zoneGroup.traverse(o => { if (o.geometry && !Object.values(this.geos).includes(o.geometry)) o.geometry.dispose(); }); }
    if (this.groundTex) this.groundTex.dispose();
    const z = Game.zone, D = World.deco;
    const grp = this.zoneGroup = new THREE.Group();

    // 2D zemini (yollar, çimen, su, yağ lekeleri...) bir dokuya çiz; uzun nesneleri 3D'de ayrıca kuracağız
    const c = document.createElement('canvas');
    const K = 1;
    c.width = WORLD.w * K; c.height = WORLD.h * K;
    const g = c.getContext('2d');
    g.scale(K, K);
    const saved = World.deco;
    World.deco = Object.assign({}, saved, { trees: [], bushes: [], benches: [], rocks: [], umbrellas: [], cars: [], tires: [], barrels: [], bins: [], cones: [] });
    World.drawGround(g, 0, 0, WORLD.w, WORLD.h, 0);
    World.deco = saved;
    const tex = this.groundTex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.w, WORLD.h).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex }));
    ground.position.set(WORLD.w / 2, 0, WORLD.h / 2);
    ground.receiveShadow = true;
    grp.add(ground);
    this.outer.material.color.set(z.edge);
    this.skyBase = new THREE.Color(z.deco === 'plant' ? '#9fb3c8' : z.deco === 'junk' ? '#b7c4cf' : '#8ecae6');

    const add = (o, x, y, a = 0) => { o.position.x = x; o.position.z = y; o.rotation.y = -a; grp.add(o); return o; };
    const P = (geo, color, sx, sy, sz, x, y, z, opt) => this.part(geo, color, sx, sy, sz, x, y, z, opt);
    for (const [x, y, s] of D.trees || []) {
      const t = new THREE.Group();
      t.add(P('cyl', '#7f5539', s * 0.18, s * 1.1, s * 0.18, 0, s * 0.55, 0));
      t.add(P('sph', '#3a7d44', s * 0.95, s * 0.85, s * 0.95, 0, s * 1.45, 0));
      t.add(P('sph', '#4c9a52', s * 0.65, s * 0.6, s * 0.65, s * 0.25, s * 1.95, s * 0.1));
      add(t, x, y);
    }
    for (const [x, y, r] of D.bushes || []) add(P('sph', '#3f8f3a', r, r * 0.75, r, 0, r * 0.5, 0), x, y);
    for (const [x, y, a] of D.benches || []) {
      const b = new THREE.Group();
      b.add(P('box', '#a0522d', 56, 4, 18, 0, 14, 0));
      b.add(P('box', '#a0522d', 56, 14, 3, 0, 24, -9));
      for (const sx of [-24, 24]) b.add(P('box', '#495057', 3, 14, 16, sx, 7, 0));
      add(b, x, y, a);
    }
    for (const [x, y, r, col, a] of D.umbrellas || []) {
      const u = new THREE.Group();
      u.add(P('cyl', '#dee2e6', 1.5, 62, 1.5, 0, 31, 0));
      u.add(P('cone', col[0], r, 16, r, 0, 66, 0));
      u.add(P('cone', col[1], r * 0.45, 17, r * 0.45, 0, 67, 0));
      add(u, x, y, a);
    }
    for (const [x, y, r] of D.rocks || []) add(P('ico', '#9c8f80', r, r * 0.7, r, 0, r * 0.4, 0), x, y, x);
    for (const [x, y, a, col] of D.cars || []) {
      const car = this.makeCar(col, false);
      car.scale.set(1.6, 1.3, 1.6);
      car.rotation.z = 0.06;
      add(car, x, y, a);
    }
    for (const [x, y, n] of D.tires || []) {
      for (let k = 0; k < n; k++) add(P('torus', '#1b1b1b', 18, 16, 18, 0, 7 + k * 12, 0), x + k * 2, y);
    }
    for (const [x, y, col] of D.barrels || []) {
      add(P('cyl', col, 13, 34, 13, 0, 17, 0), x, y);
    }
    for (const [x, y, col] of D.bins || []) {
      const b = new THREE.Group();
      b.add(P('box', col, 26, 32, 26, 0, 16, 0));
      b.add(P('box', '#2b2d31', 28, 3, 28, 0, 33, 0));
      add(b, x, y);
    }
    for (const [x, y, horiz, len] of D.conveyors || []) {
      const b = new THREE.Group();
      b.add(P('box', '#495057', len, 10, 40, 0, 18, 0));
      b.add(P('box', '#212529', len - 6, 2, 34, 0, 24, 0));
      for (let k = -len / 2 + 20; k < len / 2; k += 50) b.add(P('box', '#6c757d', 4, 14, 36, k, 7, 0));
      add(b, x, y, horiz ? 0 : Math.PI / 2);
    }
    for (const [x, y] of D.cones || []) {
      const cn = new THREE.Group();
      cn.add(P('box', '#ff7b00', 18, 2, 18, 0, 1, 0));
      cn.add(P('cone', '#ff7b00', 8, 26, 8, 0, 14, 0));
      cn.add(P('cyl', '#ffffff', 5.2, 4, 5.2, 0, 15, 0));
      add(cn, x, y);
    }
    // turbo pedleri: parlayan oklar
    this.padMeshes = [];
    for (const pd of World.pads) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(70, 40).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: this.textTexture(['»»»'], { w: 256, h: 128, size: 120, color: '#4cc9f0' }), transparent: true, depthWrite: false }));
      m.position.set(pd.x, 1.5, pd.y); m.rotation.y = -pd.a;
      grp.add(m); this.padMeshes.push(m);
    }
    // sahil: su yüzeyi
    if (z.deco === 'beach') {
      const wl = Math.max(0, z.spawnTop - 40);
      const water = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.w + 9000, wl + 4500).rotateX(-Math.PI / 2),
        new THREE.MeshLambertMaterial({ color: '#2a9fd6', transparent: true, opacity: 0.85 }));
      water.position.set(WORLD.w / 2, 3, wl - (wl + 4500) / 2);
      grp.add(water); this.water = water;
    } else this.water = null;
    S.add(grp);
    this.facKey = '';
    this.snapNext = true;
  },

  /* ---------- tesis ---------- */
  buildFacility() {
    const S = this.scene, F = Game.S.facility;
    if (this.facGroup) S.remove(this.facGroup);
    const grp = this.facGroup = new THREE.Group();
    const P = (geo, color, sx, sy, sz, x, y, z, opt) => this.part(geo, color, sx, sy, sz, x, y, z, opt);
    if (!F.owned) {
      const sg = new THREE.Group();
      sg.add(P('box', '#6b4226', 4, 50, 4, 0, 25, 0));
      const l = this.label(['SATILIK ARSA', money(FACILITY.landCost)], 90, { w: 320, h: 160, size: 48, bg: '#fefae0', color: '#6b4226', border: '#6b4226' });
      l.position.y = 70; sg.add(l);
      sg.position.set(STATION.x + 150, 0, STATION.y - 120);
      grp.add(sg);
      S.add(grp); return;
    }
    const yard = new THREE.Mesh(this.geos.disc, this.mat('#9aa5ad'));
    yard.scale.setScalar(FACILITY.yardRadius); yard.position.set(STATION.x, 0.6, STATION.y); yard.receiveShadow = true;
    grp.add(yard);
    // çit
    const N = 72, postGeo = this.geos.box, postMat = this.mat('#6c757d');
    const posts = new THREE.InstancedMesh(postGeo, postMat, N);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      if (Math.abs(angleDiff(a, Math.PI / 2)) < 0.12) { m4.makeScale(0, 0, 0); posts.setMatrixAt(i, m4); continue; } // giriş
      m4.compose(new THREE.Vector3(STATION.x + Math.cos(a) * FACILITY.yardRadius, 14, STATION.y + Math.sin(a) * FACILITY.yardRadius),
        new THREE.Quaternion(), new THREE.Vector3(3, 28, 3));
      posts.setMatrixAt(i, m4);
    }
    posts.castShadow = true;
    grp.add(posts);
    const railGeo = new THREE.TorusGeometry(FACILITY.yardRadius, 1.2, 4, 96).rotateX(Math.PI / 2);
    for (const h of [12, 24]) { const r = new THREE.Mesh(railGeo, this.mat('#adb5bd')); r.position.set(STATION.x, h, STATION.y); grp.add(r); }

    const COL = { sorter: '#457b9d', granule: '#2a9d8f', smelter: '#9d0208', press: '#6c757d', ewaste: '#7209b7', garage: '#e76f51', silo: '#adb5bd', qc: '#3a86ff', solar: '#1d3557' };
    this.smokers = [];
    for (const b of FACILITY.buildings) {
      const lv = F.lv[b.id], [x, y] = plotPos(b);
      const g = new THREE.Group();
      g.position.set(x, 0, y);
      g.rotation.y = -Math.atan2(STATION.y - y, STATION.x - x); // istasyona bak
      if (lv <= 0) {
        g.add(P('box', '#ced4da', 80, 2, 70, 0, 1, 0));
        const l = this.label([b.icon, money(bldCost(b, 0))], 60, { w: 200, h: 160, size: 70, color: '#fff', stroke: 'rgba(0,0,0,.6)' });
        l.position.y = 40; g.add(l);
        grp.add(g); continue;
      }
      const c = COL[b.id] || '#577590', hgt = 40 + lv * 4;
      if (b.id === 'silo') {
        for (let k = 0; k < Math.min(4, 1 + Math.floor(lv / 3)); k++) {
          g.add(P('cyl', c, 18, 70 + lv * 5, 18, (k - 1.5) * 34, (70 + lv * 5) / 2, 0));
          g.add(P('cone', '#dee2e6', 19, 12, 19, (k - 1.5) * 34, 76 + lv * 5, 0));
        }
      } else if (b.id === 'solar') {
        const n = Math.min(12, 2 + lv);
        for (let k = 0; k < n; k++) {
          const pn = P('box', c, 34, 2, 22, ((k % 4) - 1.5) * 38, 14, (Math.floor(k / 4) - 1) * 30, { emissive: '#4361ee', emissiveIntensity: 0.15 });
          pn.rotation.z = 0.45; g.add(pn);
          g.add(P('box', '#adb5bd', 2, 12, 2, ((k % 4) - 1.5) * 38, 6, (Math.floor(k / 4) - 1) * 30));
        }
      } else if (b.id === 'garage') {
        g.add(P('box', c, 90, 46, 80, 0, 23, 0));
        g.add(P('box', '#343a40', 4, 34, 60, -45, 17, 0));
        g.add(P('box', '#f4a261', 96, 6, 86, 0, 49, 0));
      } else {
        g.add(P('box', c, 82, hgt, 66, 0, hgt / 2, 0));
        g.add(P('box', '#343a40', 88, 5, 72, 0, hgt + 2, 0));
        if (b.id === 'smelter' || b.id === 'granule' || b.id === 'ewaste') {
          g.add(P('cyl', '#495057', 7, 40, 7, 22, hgt + 20, 18));
          this.smokers.push([g, 22, hgt + 42, 18]);
        }
        if (b.id === 'qc') {
          const laser = P('box', '#ff006e', 1, 40, 60, -42, 25, 0, { emissive: '#ff006e', emissiveIntensity: 1 });
          laser.castShadow = false; g.add(laser); g.userData.laser = laser;
        }
        if (b.id === 'smelter') g.add(P('box', '#ff7b00', 1, 14, 24, -41.5, 12, 0, { emissive: '#ff7b00', emissiveIntensity: 1 }));
        // bant istasyona doğru
        g.add(P('box', '#212529', 60, 6, 18, -70, 4, 0));
      }
      const l = this.label([`${b.icon} Sv.${lv}`], 70, { w: 256, h: 96, size: 56, bg: 'rgba(15,22,30,.8)' });
      l.position.y = (b.id === 'silo' ? 100 + lv * 5 : b.id === 'solar' ? 50 : hgt + 34);
      g.add(l);
      grp.add(g);
    }
    S.add(grp);
  },

  /* ---------- nesne havuzu ---------- */
  sync(key, list, make, update) {
    const seen = this.seen;
    for (const o of list) {
      if (o.dead) continue;
      let m = this.meshes.get(o);
      if (!m) { m = make(o); this.meshes.set(o, m); m.userData.kind = key; this.scene.add(m); }
      seen.add(o);
      update(m, o);
    }
  },

  trashMat(type) {
    const k = 't_' + type;
    if (!this.mats[k]) {
      const tex = new THREE.CanvasTexture(Sprites.cache[type].c);
      tex.encoding = THREE.sRGBEncoding;
      this.mats[k] = new THREE.SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.05 });
    }
    return this.mats[k];
  },
  glowMat(glow) {
    const k = 'g_' + glow;
    if (!this.mats[k]) {
      const tex = new THREE.CanvasTexture(Sprites.glow[glow]);
      this.mats[k] = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    }
    return this.mats[k];
  },

  /* ---------- kamera ---------- */
  updateCamera(dt) {
    const G = Game, p = G.player, veh = G.isVehicle(), cam = this.camera;
    let target = p.angle;
    // yürürken durunca kamera yönünü koru
    if (!veh && !p.moving) target = this.yaw;
    const rate = this.snapNext ? 1 : 1 - Math.exp(-dt * (veh ? 4.5 : this.mode === 1 ? 9 : 3));
    this.yaw = lerpAngle(this.yaw, target, rate);
    const fx = Math.cos(this.yaw), fy = Math.sin(this.yaw);
    const [sx, sy] = FX.offset();
    if (this.mode === 1) {
      const fwd = veh ? 40 : 6, h = veh ? 66 : 47;
      const want = new THREE.Vector3(p.x + fx * fwd, h, p.y + fy * fwd);
      cam.position.copy(want);
      cam.position.x += sx * 0.4; cam.position.y += sy * 0.4;
      cam.lookAt(p.x + fx * 300, h - 75, p.y + fy * 300);
    } else {
      const dist = (veh ? 250 : 165) * this.zoom, h = (veh ? 145 : 115) * this.zoom;
      const want = new THREE.Vector3(p.x - fx * dist, h, p.y - fy * dist);
      if (this.snapNext) cam.position.copy(want);
      else cam.position.lerp(want, 1 - Math.exp(-dt * 8));
      cam.position.x += sx; cam.position.y += sy;
      cam.lookAt(p.x + fx * 70, veh ? 30 : 24, p.y + fy * 70);
    }
    this.snapNext = false;
  },

  pick(sx, sy) {
    if (!this.ok) return [0, 0];
    const v = new THREE.Vector2((sx / window.innerWidth) * 2 - 1, -(sy / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(v, this.camera);
    const out = new THREE.Vector3();
    const r = this.raycaster.ray;
    if (r.direction.y < -0.02 && r.intersectPlane(this.groundPlane, out)) {
      const d = Math.hypot(out.x - Game.player.x, out.z - Game.player.y);
      if (d < 1600) return [out.x, out.z];
    }
    // ufkun üstü: bakılan yönde uzak bir nokta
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

  /* ---------- her kare ---------- */
  render() {
    const G = Game, S = G.S, t = G.time, p = G.player;
    const dt = clamp(t - this.lastT, 0, 0.1); this.lastT = t;
    if (this.zoneKey !== World.deco) { this.zoneKey = World.deco; this.buildZone(); }
    const fk = S.facility.owned + '|' + Object.values(S.facility.lv).join(',');
    if (fk !== this.facKey) { this.facKey = fk; this.buildFacility(); }

    // gökyüzü, sis ve ışık (gece / yağmur)
    const night = clamp(Weather.dark / WEATHER.nightDark, 0, 1), rain = Weather.rain;
    const sky = this.skyBase.clone().lerp(new THREE.Color('#6c7a89'), rain * 0.7).lerp(new THREE.Color('#0b1026'), night);
    if (Weather.flash > 0) sky.lerp(new THREE.Color('#e6f0ff'), Weather.flash * 0.6);
    this.renderer.setClearColor(sky);
    this.scene.fog.color.copy(sky);
    this.scene.fog.near = 700 - rain * 350; this.scene.fog.far = 2700 - rain * 1100 - night * 600;
    this.hemi.intensity = 0.82 - night * 0.62 - rain * 0.2 + Weather.flash * 0.8;
    this.sun.intensity = Math.max(0.03, 0.95 - night * 0.9 - rain * 0.45);
    this.sun.color.set(night > 0.5 ? '#9db4ff' : '#fff2d6');
    this.sun.position.set(p.x + 420, 900, p.y + 260);
    this.sun.target.position.set(p.x, 0, p.y);
    this.stationLight.intensity = night * 1.6;
    this.facLight.intensity = S.facility.owned ? night * 1.2 : 0;

    this.updateCamera(dt);

    // oyuncu
    const eq = EQUIPMENT[S.eqTier], veh = !!eq.vehicle, mega = eq.kind === 'mega';
    const pk = veh ? (mega ? 'mega' : 'truck') : 'walk';
    if (this.playerKind !== pk) {
      if (this.playerMesh) this.scene.remove(this.playerMesh);
      this.playerMesh = veh ? this.makeTruck(mega, G.truckBody(mega)) : this.makeWalker();
      this.playerKind = pk;
      this.scene.add(this.playerMesh);
    }
    const pm = this.playerMesh;
    pm.position.set(p.x, 0, p.y);
    pm.rotation.y = -p.angle;
    pm.visible = !(this.mode === 1);
    if (veh) {
      pm.userData.body.color.set(G.truckBody(mega));
      for (const w of pm.userData.front) w.rotation.y = -p.steer * 0.5;
      pm.userData.beacon.material.emissiveIntensity = 0.5 + 0.5 * Math.sin(t * 12);
      pm.position.y = p.moving ? Math.sin(t * 30) * 0.4 : 0;
      // farlar
      this.head.intensity = night * 2.6;
      this.head.position.set(p.x + Math.cos(p.angle) * 52, 30, p.y + Math.sin(p.angle) * 52);
      this.head.target.position.set(p.x + Math.cos(p.angle) * 400, 0, p.y + Math.sin(p.angle) * 400);
      this.walkLight.intensity = 0;
    } else {
      this.setWalkerTool(pm, S.eqTier);
      const sw = p.moving ? Math.sin(p.step * 1.2) * 0.6 : 0;
      pm.userData.legs[0].rotation.z = sw; pm.userData.legs[1].rotation.z = -sw;
      pm.position.y = p.moving ? Math.abs(Math.sin(p.step * 1.2)) * 2 : 0;
      this.head.intensity = 0;
      this.walkLight.intensity = night * 1.3;
      this.walkLight.position.set(p.x, 70, p.y);
    }

    // toplama halkası
    const r = G.stats.radius;
    this.ringMesh.position.x = this.ringFill.position.x = p.x;
    this.ringMesh.position.z = this.ringFill.position.z = p.y;
    this.ringMesh.scale.setScalar(r); this.ringFill.scale.setScalar(r);
    const full = S.bagCount >= G.stats.capacity;
    this.ringMesh.material.color.set(full ? '#ff5d73' : G.collectLevel > 0 ? '#7cff9b' : '#ffffff');
    this.ringMesh.material.opacity = 0.35 + G.collectLevel * 0.3;

    // istasyon
    this.stationSign.material.rotation = Math.sin(t * 1.5) * 0.15;
    this.stationSign.position.y = 110 + Math.sin(t * 2) * 4;
    this.sellRing.material.opacity = G.sell.active ? 0.6 + 0.3 * Math.sin(t * 10) : G.inStation ? 0.35 : 0;
    if (this.padMeshes) for (const m of this.padMeshes) m.material.opacity = 0.55 + 0.45 * Math.sin(t * 6);
    if (this.water) this.water.position.y = 3 + Math.sin(t * 1.6) * 1.5;
    if (this.facGroup) this.facGroup.traverse(o => { if (o.userData.laser) o.userData.laser.position.y = 25 + Math.sin(t * 4) * 14; });

    // dinamik nesneler
    this.seen = new Set();
    this.sync('car', G.cars, c => this.makeCar(c.color, c.van), (m, c) => {
      m.position.set(c.x, 0, c.y); m.rotation.y = -c.angle;
    });
    this.sync('truck', G.trucks, () => { const m = this.makeTruck(false, '#f4a261'); m.scale.setScalar(0.82); return m; }, (m, tr) => {
      m.position.set(tr.x, 0, tr.y); m.rotation.y = -tr.angle;
      m.userData.beacon.material.emissiveIntensity = 0.5 + 0.5 * Math.sin(t * 12);
    });
    this.sync('drone', G.drones, () => this.makeDrone(), (m, d) => {
      m.position.set(d.x, 70 + Math.sin(t * 3 + (d.ph || 0)) * 5, d.y);
      for (const rr of m.userData.rotors) rr.rotation.y += dt * 40;
    });
    for (const [o, m] of this.meshes) if (!this.seen.has(o)) { this.scene.remove(m); this.meshes.delete(o); }

    // çöpler (sprite havuzu)
    let n = 0, ng = 0;
    const cx = p.x, cy = p.y, far2 = 1900 * 1900;
    for (const tr of G.trash) {
      if (tr.dead) continue;
      const dx = tr.x - cx, dy = tr.y - cy;
      if (dx * dx + dy * dy > far2) continue;
      const age = t - tr.born;
      if (age < 0) continue;
      const tt = TRASH_TYPES[tr.type], box = Sprites.cache[tr.type].box;
      let sp = this.trashPool[n];
      if (!sp) { sp = new THREE.Sprite(this.trashMat(tr.type)); this.trashPool.push(sp); this.scene.add(sp); }
      n++;
      if (sp.material !== this.trashMat(tr.type)) sp.material = this.trashMat(tr.type);
      let sc = age < 0.4 ? Math.max(0.01, easeOutBack(age / 0.4)) : 1;
      let h;
      if (tr.state === 1) { sc *= tr.fsc; h = 30 + Math.sin(Math.min(1, tr.flyT / 0.7) * Math.PI) * 45; }
      else h = box * 0.32 + (tt.rare ? 6 + Math.sin(t * 3 + tr.wob * 10) * 4 : 0);
      const s = box * 0.95 * sc;
      sp.scale.set(s, s, 1);
      sp.position.set(tr.x, h, tr.y);
      sp.material.rotation = 0;
      sp.visible = !(tt.lifetime && tr.life < 5 && tr.state === 0 && Math.sin(t * 18) < 0);
      if (tt.rare && tr.state === 0) {
        let gs = this.glowPool[ng];
        if (!gs) { gs = new THREE.Sprite(this.glowMat(tt.glow)); this.glowPool.push(gs); this.scene.add(gs); }
        ng++;
        if (gs.material !== this.glowMat(tt.glow)) gs.material = this.glowMat(tt.glow);
        const R = tt.size * 5 * (1 + 0.18 * Math.sin(t * 5 + tr.wob * 10));
        gs.scale.set(R, R, 1); gs.position.set(tr.x, h, tr.y); gs.visible = true;
      }
    }
    for (let i = n; i < this.trashPool.length; i++) this.trashPool[i].visible = false;
    for (let i = ng; i < this.glowPool.length; i++) this.glowPool[i].visible = false;

    this.renderer.render(this.scene, this.camera);
  },
};

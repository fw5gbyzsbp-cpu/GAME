'use strict';
/* =========================================================
 *  AYARLAR — ses, grafik, parlaklık, fare (tarayıcıda saklanır)
 * ========================================================= */
const Settings = {
  KEY: 'copAvcisi.settings',
  d: { vol: 80, amb: 60, quality: 'high', bright: 100, fov: 60, sens: 100, invertY: false },
  v: null,

  load() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(this.KEY)) || {}; } catch (e) { s = {}; }
    this.v = Object.assign({}, this.d, s);
    // zayıf cihazlarda ilk açılışta orta kalite
    if (!('quality' in s) && Math.min(window.innerWidth, window.innerHeight) < 600) this.v.quality = 'med';
  },
  save() { try { localStorage.setItem(this.KEY, JSON.stringify(this.v)); } catch (e) { /* yok say */ } },
  set(k, val) { this.v[k] = val; this.apply(k); this.save(); },

  // fare hassasiyeti çarpanı (Y ekseni ters çevrilebilir)
  lookK() { return this.v.sens / 100; },
  lookY() { return this.v.invertY ? -1 : 1; },

  apply(only) {
    const v = this.v, all = !only;
    if (all || only === 'vol' || only === 'amb') { Sfx.setVolume(v.vol / 100); Sfx.setAmbient(v.amb / 100); }
    if (!View3D.ok) {
      const c = document.getElementById('game'); if (c) c.style.filter = v.bright === 100 ? '' : `brightness(${v.bright / 100})`;
      return;
    }
    const r = View3D.renderer;
    if (all || only === 'bright') {
      r.toneMappingExposure = v.bright / 100;
    }
    if (all || only === 'fov') View3D.resize();
    if (all || only === 'quality') {
      const dpr = window.devicePixelRatio || 1, q = v.quality;
      r.setPixelRatio(q === 'low' ? Math.min(dpr, 1) * 0.7 : q === 'med' ? Math.min(dpr, 1) : Math.min(dpr, 1.75));
      const sun = View3D.sun, size = q === 'high' ? 2048 : 1024;
      sun.castShadow = q !== 'low';
      if (sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.set(size, size);
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      }
      View3D.resize();
    }
  },

  /* ---------- panel ---------- */
  open() {
    Input.unlock && Input.unlock();
    const v = this.v, el = document.getElementById('settings');
    const slider = (k, label, min, max, step, unit = '%') =>
      `<label class="set-row"><span>${label}</span><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${v[k]}"><b data-out="${k}">${v[k]}${unit}</b></label>`;
    const q = ['low', 'med', 'high'], qn = { low: 'Düşük', med: 'Orta', high: 'Yüksek' };
    document.getElementById('settingsBody').innerHTML = `
      <div class="set-sec">🔊 Ses</div>
      ${slider('vol', 'Genel ses', 0, 100, 5)}
      ${slider('amb', 'Yağmur / ortam', 0, 100, 5)}
      <div class="set-sec">🖥️ Grafik</div>
      <div class="set-row"><span>Kalite</span><div class="seg">${q.map(k => `<button data-q="${k}" class="${v.quality === k ? 'on' : ''}">${qn[k]}</button>`).join('')}</div></div>
      <small class="set-note">Düşük: gölge yok, daha az piksel (en akıcı) · Yüksek: keskin gölgeler</small>
      ${slider('bright', 'Parlaklık (gama)', 50, 160, 5)}
      ${slider('fov', 'Görüş açısı (FOV)', 50, 90, 1, '°')}
      <div class="set-sec">🖱️ Fare</div>
      ${slider('sens', 'Fare hassasiyeti', 20, 300, 10)}
      <label class="set-row"><span>Yukarı-aşağıyı ters çevir</span><input type="checkbox" data-c="invertY" ${v.invertY ? 'checked' : ''}></label>
      <div class="set-btns"><button class="btn ghost" id="setReset">Varsayılana dön</button><button class="btn" id="setClose">Tamam</button></div>`;
    const body = document.getElementById('settingsBody');
    body.querySelectorAll('input[type=range]').forEach(inp => inp.addEventListener('input', () => {
      const k = inp.dataset.k, n = +inp.value;
      body.querySelector(`[data-out="${k}"]`).textContent = n + (k === 'fov' ? '°' : '%');
      this.set(k, n);
      if (k === 'vol') Sfx.pop && Sfx.pop();
    }));
    body.querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => {
      this.set('quality', b.dataset.q);
      body.querySelectorAll('[data-q]').forEach(x => x.classList.toggle('on', x === b));
    }));
    body.querySelector('[data-c="invertY"]').addEventListener('change', e => this.set('invertY', e.target.checked));
    document.getElementById('setReset').addEventListener('click', () => { this.v = Object.assign({}, this.d); this.apply(); this.save(); this.open(); });
    document.getElementById('setClose').addEventListener('click', () => this.close());
    el.classList.remove('hidden');
    this.isOpen = true;
  },
  close() { document.getElementById('settings').classList.add('hidden'); this.isOpen = false; },
  toggle() { this.isOpen ? this.close() : this.open(); },
};
Settings.load();

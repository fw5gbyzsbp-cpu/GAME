'use strict';
/* =========================================================
 *  GİRDİ — fare/dokunmatik takip + WASD/ok tuşları
 * ========================================================= */
const Input = {
  sx: 0, sy: 0,
  inside: false,
  down: false,
  keys: {},
  keyMode: true,          // hareket yalnızca klavye (ve dokunmatik joystick) ile
  jumpQueued: false,
  joy: { x: 0, y: 0, id: null },
  pointerType: 'mouse',
  MOVE_KEYS: { KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] },

  init(canvas) {
    // Fare: 3D'de etrafa bakmak (kilitli imleç ya da sürükleme) + tıklayarak toplamak. Karakteri yürütmez.
    this.canvas = canvas;
    const lookable = () => View3D.active && !(Home.inside && View3D.mode !== 1);
    const center = () => [window.innerWidth / 2, window.innerHeight / 2];
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      document.body.classList.toggle('locked', this.locked);
      if (this.locked && !this.lockHintShown) { this.lockHintShown = true; UI.toast('🖱️ Fareyle etrafa bak', 'Tıkla: nişangahtaki çöpü al · Alt ya da Tab: imleci serbest bırak (ayarlar, menü için)'); }
    });
    document.addEventListener('pointerlockerror', () => { this.lockFail(); });
    this.lookable = lookable;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointermove', (e) => {
      this.pointerType = e.pointerType;
      if (this.locked) { View3D.look(e.movementX, e.movementY); return; }
      // kilit yoksa (ör. sayfa başka bir sayfanın içinde): fareyi oynatmak yeter, basılı tutmaya gerek yok
      if (this.freeLook() && e.pointerType === 'mouse') {
        const mx = e.movementX || 0, my = e.movementY || 0;
        if (Math.abs(mx) < 200 && Math.abs(my) < 200) View3D.look(mx, my);
      }
      if (this.drag && this.drag.id === e.pointerId && e.pointerType !== 'mouse') {
        const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
        this.drag.x = e.clientX; this.drag.y = e.clientY;
        this.drag.moved += Math.abs(dx) + Math.abs(dy);
        if (this.drag.moved > 6 && lookable()) { this.drag.look = true; View3D.look(dx, dy, e.pointerType === 'mouse' ? 0.006 : 0.008); }
      }
      this.cx = e.clientX; this.cy = e.clientY;
      if (this.freeLook()) [this.sx, this.sy] = center();
      else if (!this.drag || !this.drag.look) { this.sx = e.clientX; this.sy = e.clientY; }
      if (e.pointerType === 'mouse') this.inside = true;
    });
    canvas.addEventListener('pointerdown', (e) => {
      Sfx.init();
      this.lookPaused = false;
      this.pointerType = e.pointerType;
      // masaüstü 3D: ilk tıklama fareyi kilitler (FPS gibi bakış)
      if (e.pointerType === 'mouse' && lookable() && !this.locked && !this.lockFailed && e.button === 0 && canvas.requestPointerLock) {
        try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => this.lockFail()); } catch (err) { this.lockFail(); }
        setTimeout(() => { if (!document.pointerLockElement) this.lockFail(); }, 1500); // ne kilit ne hata: serbest bakışa geç
      }
      if (this.locked || (e.pointerType === 'mouse' && this.lockFailed && lookable())) { [this.sx, this.sy] = center(); }
      else { this.sx = e.clientX; this.sy = e.clientY; this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, look: e.button === 2 }; }
      this.inside = true;
      if (e.button === 2) return; // sağ tık: yalnızca bakış
      this.down = true;
      Game.clickAt(this.sx, this.sy);
    });
    window.addEventListener('pointerup', (e) => {
      this.down = false;
      if (this.drag && this.drag.id === e.pointerId) this.drag = null;
      if (e.pointerType !== 'mouse') this.inside = false;
    });
    window.addEventListener('pointercancel', () => { this.down = false; this.inside = false; this.drag = null; });
    canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.inside = false; });

    window.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.keys[e.code] = true;
      if (this.MOVE_KEYS[e.code]) {
        this.keys[e.code] = true;
        if (e.code.startsWith('Arrow')) e.preventDefault();
      }
      if (e.code === 'KeyV' && !e.repeat) { View3D.cycle(); if (View3D.mode === 2) this.unlock(); }
      if ((e.code === 'KeyE' || e.code === 'KeyB') && !e.repeat) this.unlock();
      // açık bir onay penceresi varsa: F / Enter = evet, Esc = vazgeç
      if (UI.modalOpen && UI.modalOpen()) {
        if ((e.code === 'KeyF' || e.code === 'Enter') && !e.repeat) { e.preventDefault(); UI.el.modalYes.click(); }
        else if (e.code === 'Escape') UI.closeModal();
        return;
      }
      // Alt / Tab: fareyi serbest bırak (tekrar kilitlemek için oyuna tıkla)
      if ((e.code === 'AltLeft' || e.code === 'AltRight' || e.code === 'Tab') && !e.repeat) { e.preventDefault(); this.unlock(); this.lookPaused = true; }
      if (e.code === 'KeyF' && !e.repeat) { if (Home.prompt) Home.action(); else Game.grabNearest(); }
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) this.jump(); }
      if (e.code === 'KeyH' && !e.repeat) Game.horn();
      if (e.code === 'KeyO' && !e.repeat) Settings.toggle();
      if (e.code === 'Escape' && Settings.isOpen) Settings.close();
      Sfx.init();
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; this.down = false; });
    this.initTouch();
  },

  lockFail() {
    if (!this.lockFailed) UI.toast('🖱️ Fareyle etrafa bak', 'Fareyi oynatman yeter · ekranın kenarına götürürsen dönmeye devam eder · tıkla: çöp topla');
    this.lockFailed = true;
  },
  // serbest bakış: imleç görünür, fare hareketi kamerayı çevirir (menü, ayar ve pencere açıkken kapalı)
  freeLook() {
    return !this.locked && this.lockFailed && !this.lookPaused && this.pointerType === 'mouse' && this.inside && this.lookable && this.lookable()
      && !(UI.modalOpen && UI.modalOpen()) && !Settings.isOpen && !(UI.open && window.innerWidth < 900);
  },
  // imleç ekran kenarındaysa dönmeye devam et
  edgeLook(dt) {
    const fl = this.freeLook();
    if (fl !== this.flOn) { this.flOn = fl; document.body.classList.toggle('freelook', fl); }
    if (!fl) return;
    const W = window.innerWidth, H = window.innerHeight, E = Math.max(40, W * 0.05);
    let dx = 0, dy = 0;
    const x = this.cx ?? W / 2, y = this.cy ?? H / 2;
    if (x < E) dx = -(1 - x / E); else if (x > W - E) dx = 1 - (W - x) / E;
    if (y < E * 0.8) dy = -(1 - y / (E * 0.8)); else if (y > H - E * 0.8) dy = 1 - (H - y) / (E * 0.8);
    if (dx || dy) View3D.look(dx * 900 * dt, dy * 500 * dt);
  },
  unlock() { if (this.locked && document.exitPointerLock) document.exitPointerLock(); },

  // Space: yürürken zıpla, araçtayken korna
  jump() {
    if (Game.isVehicle()) Game.horn(); else this.jumpQueued = true;
  },

  // dokunmatik: sol altta sanal joystick, sağda zıplama ve etkileşim düğmeleri
  initTouch() {
    const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const pad = document.getElementById('joy'), knob = document.getElementById('joyKnob');
    const jb = document.getElementById('jumpBtn'), gb = document.getElementById('grabBtn');
    if (!pad) return;
    if (!touch) { pad.style.display = jb.style.display = gb.style.display = 'none'; return; }
    document.body.classList.add('touch');
    const R = 46;
    const move = (e) => {
      const r = pad.getBoundingClientRect();
      let x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(x, y); if (d > R) { x *= R / d; y *= R / d; }
      this.joy.x = x / R; this.joy.y = y / R;
      knob.style.transform = `translate(${x}px, ${y}px)`;
    };
    const end = (e) => { if (e.pointerId !== this.joy.id) return; this.joy.id = null; this.joy.x = this.joy.y = 0; knob.style.transform = ''; };
    pad.addEventListener('pointerdown', (e) => { e.preventDefault(); Sfx.init(); this.joy.id = e.pointerId; pad.setPointerCapture(e.pointerId); move(e); });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId === this.joy.id) move(e); });
    pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
    jb.addEventListener('pointerdown', (e) => { e.preventDefault(); Sfx.init(); this.jump(); });
    gb.addEventListener('pointerdown', (e) => { e.preventDefault(); Sfx.init(); if (Home.prompt) Home.action(); else Game.grabNearest(); });
  },

  // Shift basılı (ya da joystick sonuna kadar itilmiş) = koşma isteği
  sprintHeld() { return !!(this.keys.ShiftLeft || this.keys.ShiftRight) || Math.hypot(this.joy.x, this.joy.y) > 0.97; },

  // klavye + joystick birleşik yön (2D: ekran yönleri)
  keyDir() {
    let x = this.joy.x, y = this.joy.y;
    for (const k in this.MOVE_KEYS) if (this.keys[k]) { x += this.MOVE_KEYS[k][0]; y += this.MOVE_KEYS[k][1]; }
    const l = Math.hypot(x, y);
    return l > 1 ? [x / l, y / l] : l > 0.12 ? [x, y] : [0, 0];
  },
  // 3D: ileri-geri ve yana (yürürken A/D yana kayar, araçta direksiyon) (-1..1)
  axes() {
    const K = this.keys;
    let fwd = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0) - this.joy.y;
    let turn = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0) + this.joy.x;
    if (Math.abs(fwd) < 0.15) fwd = 0;
    if (Math.abs(turn) < 0.15) turn = 0;
    return [clamp(fwd, -1, 1), clamp(turn, -1, 1)];
  },
};

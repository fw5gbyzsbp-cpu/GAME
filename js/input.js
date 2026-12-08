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
    // fare yalnızca tıklama/toplama içindir; karakteri hareket ettirmez
    canvas.addEventListener('pointermove', (e) => {
      this.sx = e.clientX; this.sy = e.clientY;
      this.pointerType = e.pointerType;
      if (e.pointerType === 'mouse') this.inside = true;
    });
    canvas.addEventListener('pointerdown', (e) => {
      Sfx.init();
      this.sx = e.clientX; this.sy = e.clientY;
      this.pointerType = e.pointerType;
      this.inside = true; this.down = true;
      Game.clickAt(e.clientX, e.clientY);
    });
    window.addEventListener('pointerup', (e) => {
      this.down = false;
      if (e.pointerType !== 'mouse') this.inside = false;
    });
    window.addEventListener('pointercancel', () => { this.down = false; this.inside = false; });
    canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.inside = false; });

    window.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (this.MOVE_KEYS[e.code]) {
        this.keys[e.code] = true;
        if (e.code.startsWith('Arrow')) e.preventDefault();
      }
      if (e.code === 'KeyV' && !e.repeat) View3D.cycle();
      if (e.code === 'KeyF' && !e.repeat) { if (Home.prompt) Home.action(); else Game.grabNearest(); }
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) this.jump(); }
      if (e.code === 'KeyH' && !e.repeat) Game.horn();
      Sfx.init();
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; this.down = false; });
    this.initTouch();
  },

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

  // klavye + joystick birleşik yön (2D: ekran yönleri)
  keyDir() {
    let x = this.joy.x, y = this.joy.y;
    for (const k in this.MOVE_KEYS) if (this.keys[k]) { x += this.MOVE_KEYS[k][0]; y += this.MOVE_KEYS[k][1]; }
    const l = Math.hypot(x, y);
    return l > 1 ? [x / l, y / l] : l > 0.12 ? [x, y] : [0, 0];
  },
  // 3D / araç: ileri-geri ve dönüş (-1..1)
  axes() {
    const K = this.keys;
    let fwd = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0) - this.joy.y;
    let turn = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0) + this.joy.x;
    if (Math.abs(fwd) < 0.15) fwd = 0;
    if (Math.abs(turn) < 0.15) turn = 0;
    return [clamp(fwd, -1, 1), clamp(turn, -1, 1)];
  },
};

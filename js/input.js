'use strict';
/* =========================================================
 *  GİRDİ — fare/dokunmatik takip + WASD/ok tuşları
 * ========================================================= */
const Input = {
  sx: 0, sy: 0,
  inside: false,
  down: false,
  keys: {},
  keyMode: false,
  pointerType: 'mouse',
  MOVE_KEYS: { KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] },

  init(canvas) {
    canvas.addEventListener('pointermove', (e) => {
      const moved = Math.abs(e.clientX - this.sx) + Math.abs(e.clientY - this.sy);
      this.sx = e.clientX; this.sy = e.clientY;
      this.pointerType = e.pointerType;
      if (e.pointerType === 'mouse') { this.inside = true; if (moved > 3) this.keyMode = false; }
    });
    canvas.addEventListener('pointerdown', (e) => {
      Sfx.init();
      this.sx = e.clientX; this.sy = e.clientY;
      this.pointerType = e.pointerType;
      this.inside = true; this.down = true; this.keyMode = false;
      Game.clickAt(e.clientX, e.clientY);
    });
    window.addEventListener('pointerup', (e) => {
      this.down = false;
      if (e.pointerType !== 'mouse') this.inside = false;
    });
    window.addEventListener('pointercancel', () => { this.down = false; this.inside = false; });
    canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.inside = false; });

    window.addEventListener('keydown', (e) => {
      if (this.MOVE_KEYS[e.code]) {
        this.keys[e.code] = true; this.keyMode = true;
        if (e.code.startsWith('Arrow')) e.preventDefault();
      }
      if (e.code === 'KeyV' && !e.repeat) View3D.cycle();
      if (e.code === 'KeyF' && !e.repeat) Home.action();
      if (e.code === 'Space' || e.code === 'KeyH') { e.preventDefault(); if (!e.repeat) Game.horn(); }
      Sfx.init();
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; this.down = false; });
  },

  keyDir() {
    let x = 0, y = 0;
    for (const k in this.MOVE_KEYS) if (this.keys[k]) { x += this.MOVE_KEYS[k][0]; y += this.MOVE_KEYS[k][1]; }
    const l = Math.hypot(x, y);
    return l ? [x / l, y / l] : [0, 0];
  },
};

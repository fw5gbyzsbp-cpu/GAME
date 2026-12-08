'use strict';
/* =========================================================
 *  BAŞARIMLAR — rozetler; her biri kalıcı +%3 kazanç verir
 * ========================================================= */
const Achievements = {
  t: 0,
  mult() { return 1 + ACH_BONUS * Game.S.ach.length; },
  has(id) { return Game.S.ach.includes(id); },
  progress(a) { return clamp(a.val(Game.S) / a.goal, 0, 1); },

  update(dt) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.5;
    // aynı anda birden çok açılırsa sırayla göster
    for (const a of ACHIEVEMENTS) {
      if (!this.has(a.id) && a.val(Game.S) >= a.goal) { this.unlock(a); this.t = 2.2; return; }
    }
  },

  unlock(a) {
    const G = Game, p = G.player;
    G.S.ach.push(a.id);
    Sfx.achievement();
    FX.burst(p.x, p.y, '#ffd166', 40, 320, 3.5);
    FX.ring(p.x, p.y, '#ffd166', 140, 0.8);
    FX.text(p.x, p.y - 70, `🏅 ${a.name}`, '#ffd166', 22);
    UI.toast(`🏅 Rozet: ${a.icon} ${a.name}`, `${a.desc} · kalıcı kazanç x${this.mult().toFixed(2)}`);
    UI.forceRefresh();
    Save.write(G.S);
  },
};

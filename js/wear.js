'use strict';
/* =========================================================
 *  GİYİM — Market'ten alınan, işe yarayan kıyafetler
 * ========================================================= */
const Wear = {
  on(id) { const c = CLOTHES.find(x => x.id === id); return !!c && Game.S.wear[c.slot] === id; },
  item(slot) { return CLOTHES.find(x => x.id === Game.S.wear[slot]) || null; },

  buy(id) {
    const S = Game.S, c = CLOTHES.find(x => x.id === id);
    if (!c) return;
    if (S.wear.owned.includes(id)) {           // sahipse giy / çıkar
      S.wear[c.slot] = S.wear[c.slot] === id ? null : id;
      Sfx.click();
    } else {
      if (S.money < c.cost) { Sfx.error(); return; }
      S.money -= c.cost;
      S.wear.owned.push(id);
      S.wear[c.slot] = id;
      Sfx.upgrade();
      UI.toast(`${c.icon} ${c.name} giydin`, c.desc);
    }
    Game.recalc();
    Save.write(S);
  },

  // yağmurda ıslanma (0: hiç, 1: tam)
  wet() {
    if (Home.inside || Game.isVehicle() || Weather.rain < 0.3) return 0;
    if (this.on('raincoat')) return 0;
    return this.on('thermal') ? 0.5 : 1;
  },
  speedMult() {
    if (Game.isVehicle()) return 1;
    let m = 1;
    if (this.on('sneakers')) m *= 1.12;
    if (this.on('boots')) m *= 1.06;
    const w = this.on('boots') ? 0 : this.wet();
    m *= 1 - (1 - RAIN_WALK.speed) * w;
    return m;
  },
  drainMult() {
    let m = 1 + (RAIN_WALK.drain - 1) * this.wet();
    if (this.on('cap') && !Weather.isNight()) m *= 0.7;
    return m;
  },
  nightMultFree() { return this.on('thermal'); },
  valueMult() { return this.on('headlamp') && Weather.dark > 0.4 ? 1.15 : 1; },

  // yağmur başlayınca bir kez uyar
  update() {
    const w = this.wet();
    if (w > 0 && !this.warned) {
      this.warned = true;
      UI.toast('🌧️ Islanıyorsun!', `Yavaşladın ve daha çabuk yoruluyorsun. Marketten 🧥 Yağmurluk alabilirsin.`);
    }
    if (Weather.rain < 0.1) this.warned = false;
  },
};

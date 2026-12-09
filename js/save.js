'use strict';
/* =========================================================
 *  KAYIT — localStorage ile otomatik kayıt
 * ========================================================= */
const SAVE_KEY = 'copAvcisi.save.v1';

function defaultState() {
  return {
    v: 4,
    money: 0,
    runEarned: 0,       // bu prestij turunda kazanılan
    totalEarned: 0,     // tüm zamanlar
    greenPoints: 0,
    prestigeCount: 0,
    eqTier: 0,
    upg: { autoGrab: 0, radius: 0, speed: 0, capacity: 0, power: 0, spawn: 0, value: 0, drones: 0, droneSpeed: 0, autoSell: 0 },
    zones: [true, false, false, false],
    facility: { owned: false, lv: { sorter: 0, granule: 0, smelter: 0, press: 0, ewaste: 0, garage: 0, silo: 0, qc: 0, solar: 0 } },
    cos: { paint: 'factory', horn: 'classic', exhaust: 'smoke', owned: ['paint:factory', 'horn:classic', 'exhaust:smoke'] },
    zone: 0,
    bagCount: 0,
    bagValue: 0,
    sound: true,
    droneRate: 0,
    stats: { collected: 0, rare: 0, playTime: 0, bestCombo: 0, missions: 0, premium: 0, crashes: 0, night: 0, boosts: 0, rainDrift: 0, warned: 0, knocks: 0, valuables: 0, diamonds: 0 },
    ach: [],            // açılan rozetler (prestijde kalır)
    clock: 0.12,
    view: 0,
    home: 0,
    valuables: { coin: 0, ring: 0, necklace: 0, watch: 0, diamond: 0 },
    valWorth: 0,        // elindeki değerli eşyaların toplam satış değeri
    wear: { owned: [], head: null, body: null, hands: null, feet: null, back: null, acc: null }, // giyim (prestijde kalır)            // ev seviyesi (HOMES): 0 baraka → 3 villa
    energy: 100,        // enerji (uyuyarak dolar)
    rested: 0,          // 'Dinç' bonusunun kalan süresi
    lastSave: Date.now(),
  };
}

function deepMerge(base, data) {
  for (const k in data) {
    if (!(k in base)) continue;
    const b = base[k], d = data[k];
    if (b && typeof b === 'object' && !Array.isArray(b) && d && typeof d === 'object') deepMerge(b, d);
    else if (Array.isArray(b) && Array.isArray(d)) {
      if (k === 'zones') { for (let i = 0; i < b.length && i < d.length; i++) b[i] = d[i]; }
      else base[k] = d.slice();
    }
    else if (typeof b === typeof d) base[k] = d;
  }
  return base;
}

const Save = {
  disabled: false,
  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return { state: defaultState(), fresh: true };
      const st = deepMerge(defaultState(), JSON.parse(raw));
      // v1 -> v2: eski 'Endüstriyel Mıknatıs' (3) artık 'Mega Kamyon' (4)
      if (st.v < 2) { if (st.eqTier === 3) st.eqTier = 4; st.v = 2; }
      // eski kayıtlar: maşadan ilerlemiş oyuncuya otomatik toplamayı hediye et
      if (st.v < 3) { if (st.eqTier > 0 || st.totalEarned > 200) st.upg.autoGrab = 1; st.v = 3; }
      // v3 -> v4: evler seviyeli oldu; eski oyuncular zaten müstakil evde yaşıyordu
      if (st.v < 4) { if (st.totalEarned > 200) st.home = Math.max(st.home, 2); st.v = 4; }
      return { state: st, fresh: false };
    } catch (e) {
      console.warn('Kayıt okunamadı', e);
      return { state: defaultState(), fresh: true };
    }
  },
  write(S) {
    if (this.disabled) return;
    S.lastSave = Date.now();
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* depolama dolu/kapalı */ }
  },
  wipe() {
    this.disabled = true;
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { }
  },
};

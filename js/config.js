'use strict';
/* =========================================================
 *  OYUN VERİLERİ — tüm denge (balance) ayarları burada.
 * ========================================================= */

const WORLD = { w: 4200, h: 3000 };
const WORLD_AREA = (WORLD.w * WORLD.h) / (2400 * 1600); // eski haritaya göre alan oranı (dekor sayıları bununla ölçeklenir)
const COMBO_WINDOW = 1.8;           // saniye: bu süre içinde yeni çöp toplanırsa combo devam eder
const SAVE_INTERVAL = 5;            // saniye

// tier: toplamak için gereken minimum ekipman seviyesi (0 = Maşa)
const TRASH_TYPES = {
  paper:     { name: 'Kağıt',           value: 1,   hp: 0.16, tier: 0, size: 12, sound: 'pop',   color: '#f4f1e6' },
  bottle:    { name: 'Plastik Şişe',    value: 2,   hp: 0.22, tier: 0, size: 13, sound: 'pop',   color: '#8cd0ff' },
  can:       { name: 'Alüminyum Kutu',  value: 6,   hp: 0.35,  tier: 0, size: 12, sound: 'metal', color: '#ff4d5e' },
  glass:     { name: 'Cam Şişe',        value: 9,   hp: 0.45,  tier: 0, size: 13, sound: 'glass', color: '#3fbf73' },
  cardboard: { name: 'Karton',          value: 22,  hp: 1.3,  tier: 1, size: 17, sound: 'thud',  color: '#c99a63' },
  scrap:     { name: 'Hurda Metal',     value: 45,  hp: 2.0,  tier: 1, size: 17, sound: 'metal', color: '#9aa5b1' },
  ewaste:    { name: 'Elektronik Atık', value: 150, hp: 2.4,  tier: 2, size: 16, sound: 'rare',  color: '#4cc9f0', rare: true, glow: 'cyan' },
  gold:      { name: 'Altın Çöp',       value: 400, hp: 0.8,  tier: 0, size: 14, sound: 'rare',  color: '#ffd23f', rare: true, glow: 'gold', lifetime: 25 },
};

// kind: çizim/hareket türü. vehicle: true ise araba gibi sürülür.
const EQUIPMENT = [
  { kind: 'tongs', name: 'Çöp Maşası', icon: '🥢', cost: 0, radius: 1.0, power: 1.0, multi: false, pull: 0, instant: false, capMult: 1, color: '#ffffff',
    desc: 'Yürüyerek, çöpleri tek tek toplarsın. Mütevazı bir başlangıç.', unlock: 'Kağıt, şişe, kutu' },
  { kind: 'cart', name: 'Çöp El Arabası', icon: '🛒', cost: 300, radius: 1.45, power: 1.5, multi: true, pull: 0, instant: false, capMult: 1.5, color: '#ffd166',
    desc: 'Tekerlekli çöp konteynerini iterek alandaki tüm çöpleri toplarsın. Çanta x1.5.', unlock: '+ Karton, Hurda Metal' },
  { kind: 'vacuum', name: 'Vakumlu El Arabası', icon: '🌀', cost: 6000, radius: 1.8, power: 2.4, multi: true, pull: 1, instant: false, capMult: 1.8, color: '#4cc9f0',
    desc: 'Arabaya takılan vakum çöpleri kendine çeker (mıknatıs etkisi). Çanta x1.8.', unlock: '+ Elektronik Atık' },
  { kind: 'truck', name: 'Çöp Kamyonu', icon: '🚛', cost: 35000, radius: 2.2, power: 3.6, multi: true, pull: 1.3, instant: false, capMult: 3, speedMult: 1.75, vehicle: true, color: '#7cff9b',
    desc: 'Direksiyona geç! Kendi çöp kamyonunu sür, arka hazneye çöpleri vakumla. Çanta x3.', unlock: 'Sürülebilir araç · Tesis kurma hakkı' },
  { kind: 'mega', name: 'Mıknatıslı Mega Kamyon', icon: '🧲', cost: 400000, radius: 3.0, power: 6, multi: true, pull: 2.4, instant: true, capMult: 4.5, speedMult: 2.05, vehicle: true, color: '#ff4fa3',
    desc: 'Önünde dev elektromıknatıs, anında vakumlama ve turbo motor. Çanta x4.5.', unlock: 'Her şey · anında' },
];

/* Kendi Geri Dönüşüm Tesisin: arsa alınınca istasyonun etrafında 6 bina yeri açılır.
 * types: hangi çöplerin değerini artırdığı (yoksa hepsi), per: seviye başına artış. */
const FACILITY = {
  landCost: 60000,
  needTier: 3, // Çöp Kamyonu gerekli
  plotRadius: 185,
  yardRadius: 350,
  buildings: [
    { id: 'sorter',  name: 'Ayrıştırma Bandı',        icon: '🔀', base: 15000, growth: 1.9, max: 10, per: 0.2, angle: -90,
      desc: 'Tüm çöplerin değeri artar.' },
    { id: 'granule', name: 'Plastik Granül Makinesi', icon: '🧴', base: 20000, growth: 1.9, max: 10, per: 0.6, angle: -30, types: ['paper', 'bottle'],
      desc: 'Kağıt ve plastiği granüle çevirir.' },
    { id: 'smelter', name: 'Metal Eritme Fırını',     icon: '🔥', base: 30000, growth: 1.9, max: 10, per: 0.5, angle: 30, types: ['can', 'scrap'],
      desc: 'Kutuları ve hurdayı külçeye döker.' },
    { id: 'press',   name: 'Cam & Karton Presi',      icon: '🗜️', base: 30000, growth: 1.9, max: 10, per: 0.5, angle: 150, types: ['glass', 'cardboard'],
      desc: 'Camı kırar, kartonu balya yapar.' },
    { id: 'ewaste',  name: 'E-Atık Söküm Atölyesi',   icon: '🔌', base: 60000, growth: 2.0, max: 10, per: 0.4, angle: -150, types: ['ewaste', 'gold'],
      desc: 'Elektronikten değerli metal çıkarır.' },
    { id: 'garage',  name: 'Kamyon Garajı',           icon: '🚚', base: 50000, growth: 2.2, max: 8, angle: 90,
      desc: 'Her seviye 1 otonom çöp kamyonu: gezer, doldurur, tesise boşaltır.' },
    // Dış halka (r: 300) — genişletme binaları
    { id: 'silo',    name: 'Depo Silosu',             icon: '🛢️', base: 80000, growth: 2.0, max: 10, angle: 0, r: 300,
      desc: 'Çantanı ve otonom kamyonların kasasını büyütür.' },
    { id: 'qc',      name: 'Kalite Kontrol Hattı',    icon: '🔬', base: 150000, growth: 2.1, max: 10, angle: 180, r: 300,
      desc: 'Her çöpün PREMIUM çıkma şansı (x3 değer).' },
    { id: 'solar',   name: 'Güneş Paneli Tarlası',    icon: '☀️', base: 250000, growth: 2.2, max: 10, angle: -90, r: 300,
      desc: 'Bedava enerji: pasif gelir üretir, kamyonları hızlandırır.' },
  ],
};

const ZONES = [
  { id: 'park', name: 'Mahalle Parkı', icon: '🌳', cost: 0, valueMult: 1,
    ground: '#7bc66a', ground2: '#73bd62', edge: '#3f7a37', deco: 'park', spawnTop: 40,
    pool: { paper: 42, bottle: 40, can: 9, cardboard: 7, gold: 0.5 },
    desc: 'Kağıt ve plastik şişeler. Her şeyin başladığı yer.' },
  { id: 'beach', name: 'Sahil Şeridi', icon: '🏖️', cost: 5000, valueMult: 3,
    ground: '#f1d9a0', ground2: '#ecd294', edge: '#1f6fa8', deco: 'beach', spawnTop: 270,
    pool: { bottle: 28, can: 34, glass: 26, cardboard: 9, gold: 0.7 },
    desc: 'Alüminyum kutular ve cam şişeler. Değerler x3.' },
  { id: 'junk', name: 'Hurdalık / Sanayi', icon: '🏭', cost: 80000, valueMult: 9,
    ground: '#8c9199', ground2: '#858a92', edge: '#34373c', deco: 'junk', spawnTop: 40,
    pool: { can: 18, cardboard: 24, scrap: 38, ewaste: 9, gold: 0.9 },
    desc: 'Ağır metaller ve elektronik atıklar. Değerler x9.' },
  { id: 'plant', name: 'Organize Sanayi Bölgesi', icon: '🏗️', cost: 750000, valueMult: 25,
    ground: '#3e5c6e', ground2: '#3a5667', edge: '#1a2a33', deco: 'plant', spawnTop: 40,
    pool: { glass: 14, cardboard: 18, scrap: 32, ewaste: 22, gold: 1.4 },
    desc: 'Değerler x25. Burada Prestij (Yeşil Puan) sistemi açılır.' },
];

// group: 'main' -> Geliştir sekmesi, 'auto' -> Otomasyon sekmesi
const UPGRADES = {
  autoGrab:   { group: 'main', name: 'Otomatik Toplama', icon: '🫳', base: 60,   growth: 1,    max: 1,  desc: 'Maşa ile yakındaki çöpleri kendiliğinden toplarsın; artık tıklamak zorunda değilsin. (El arabası ve sonrası zaten otomatik toplar.)' },
  radius:     { group: 'main', name: 'Toplama Yarıçapı', icon: '⭕', base: 20,   growth: 1.45, max: 40, desc: 'Daha geniş alandan çöp topla.' },
  speed:      { group: 'main', name: 'Hareket Hızı',     icon: '👟', base: 15,   growth: 1.42, max: 30, desc: 'Haritada daha hızlı koş.' },
  capacity:   { group: 'main', name: 'Çanta Kapasitesi', icon: '🎒', base: 25,   growth: 1.5,  max: 50, desc: 'İstasyona gitmeden daha çok taşı.' },
  power:      { group: 'main', name: 'Toplama Gücü',     icon: '💪', base: 40,   growth: 1.5,  max: 40, desc: 'Ağır çöpleri daha hızlı topla.' },
  spawn:      { group: 'main', name: 'Çöp Doğma Hızı',   icon: '🌱', base: 35,   growth: 1.55, max: 30, desc: 'Haritada daha sık ve daha çok çöp.' },
  value:      { group: 'main', name: 'Değer Çarpanı',    icon: '💎', base: 80,   growth: 1.6,  max: 60, desc: 'Her çöp daha çok para eder.' },
  drones:     { group: 'auto', name: 'Temizlik Robotu',  icon: '🤖', base: 400,  growth: 2.4,  max: 15, desc: 'Kendi kendine gezip çöp toplar, parayı doğrudan yatırır.' },
  droneSpeed: { group: 'auto', name: 'Robot Verimliliği', icon: '⚙️', base: 600, growth: 1.7,  max: 30, desc: 'Robotlar daha hızlı uçar ve daha güçlü toplar.' },
  autoSell:   { group: 'auto', name: 'Otomatik Satış',   icon: '💸', base: 1500, growth: 1,    max: 1,  desc: 'Çanta dolunca istasyona gitmeden anında paraya çevirir.' },
};

// Combo eşikleri
const COMBO_TIERS = [
  { n: 0,  m: 1 },
  { n: 15, m: 2 },
  { n: 40, m: 3 },
  { n: 80, m: 5 },
];
const COMBO_COLORS = { 1: '#ffffff', 2: '#ffd166', 3: '#ff9f1c', 5: '#ff4fa3' };

// Prestij: kazanılacak Yeşil Puan = floor(sqrt(bu turdaki kazanç / PRESTIGE_DIV))
const PRESTIGE_DIV = 200000;
const GP_BONUS = 0.25; // her Yeşil Puan +%25 kalıcı kazanç

/* ---------------- Kamyon kozmetikleri (prestijde kaybolmaz) ---------------- */
const COSMETICS = {
  paint: [
    { id: 'factory', name: 'Fabrika Rengi',     icon: '🟩', cost: 0 },
    { id: 'red',     name: 'İtfaiye Kırmızısı', icon: '🟥', cost: 5000,    body: '#d62828' },
    { id: 'blue',    name: 'Okyanus Mavisi',    icon: '🟦', cost: 12000,   body: '#1d4ed8' },
    { id: 'black',   name: 'Gece Siyahı',       icon: '⬛', cost: 30000,   body: '#25282d' },
    { id: 'gold',    name: 'Altın Kaplama',     icon: '🟨', cost: 250000,  body: '#e0a800' },
    { id: 'rainbow', name: 'Gökkuşağı',         icon: '🌈', cost: 1000000, rainbow: true },
  ],
  horn: [
    { id: 'classic', name: 'Klasik Korna',  icon: '📯', cost: 0 },
    { id: 'train',   name: 'Tren Düdüğü',   icon: '🚂', cost: 8000 },
    { id: 'tune',    name: 'Melodi Korna',  icon: '🎵', cost: 20000 },
    { id: 'duck',    name: 'Ördek "Vak!"',  icon: '🦆', cost: 40000 },
    { id: 'air',     name: 'Hava Kornası',  icon: '📢', cost: 100000 },
  ],
  exhaust: [
    { id: 'smoke',    name: 'Gri Duman',    icon: '💨', cost: 0 },
    { id: 'leaf',     name: 'Yeşil Yaprak', icon: '🍃', cost: 15000 },
    { id: 'spark',    name: 'Kıvılcım',     icon: '✨', cost: 40000 },
    { id: 'bubble',   name: 'Baloncuk',     icon: '🫧', cost: 60000 },
    { id: 'rainbow',  name: 'Gökkuşağı',    icon: '🌈', cost: 150000 },
    { id: 'confetti', name: 'Konfeti',      icon: '🎉', cost: 300000 },
  ],
};
const COS_LABELS = { paint: '🎨 Boya', horn: '📯 Korna', exhaust: '💨 Egzoz' };

/* ---------------- Trafik ve parkur ---------------- */
const ROADS = {
  h: { y: WORLD.h - 215, x0: -120, x1: WORLD.w + 120 },  // yatay yol (lane'ler y±24)
  v: { x: 420, y1: WORLD.h + 120 },             // dikey yol (lane'ler x±24); üst ucu bölgeye göre
  half: 50,                                      // yol yarı genişliği
  carsPerRoad: 4,
};
const CAR_COLORS = ['#e63946', '#457b9d', '#f4a261', '#8338ec', '#ffbe0b', '#e9ecef', '#2a9d8f'];
const BOOST = { pads: 4, time: 2.5, mult: 1.6 };

/* ---------------- Görevler ---------------- */
const MISSION_COOLDOWN = 6;  // saniye
const MISSION_REWARD = 2.5;  // ödül = tahmini emek (çöp adedi) × ortalama çöp değeri × bu sayı

/* ---------------- Hava durumu & gün döngüsü ---------------- */
const WEATHER = {
  dayLen: 300,          // saniye: bir tam gün (gündüz ~3 dk, gece ~1.5 dk)
  nightDark: 0.74,      // gecenin en karanlık hali
  rainEvery: [80, 160], // yağmurlar arası süre (sn)
  rainDur: [40, 75],    // yağmur süresi (sn)
  rainSpawn: 1.5,       // yağmurda çöp doğma hızı çarpanı (sel çöpleri sürükler)
  rainGrip: 0.42,       // yağmurda yol tutuşu (1 = kuru)
  nightRare: 2.5,       // gece nadir çöp ağırlığı çarpanı
  nightValue: 1.25,     // gece toplanan çöp değeri bonusu (gece mesaisi)
};

/* ---------------- Başarımlar (rozetler) ---------------- */
const ACH_BONUS = 0.03; // her rozet +%3 kalıcı kazanç (prestijde kaybolmaz)
const ACHIEVEMENTS = [
  { id: 'first',   icon: '🥤', name: 'İlk Adım',          desc: 'İlk çöpünü topla',                 goal: 1,     val: S => S.stats.collected },
  { id: 'c1k',     icon: '🧹', name: 'Mahalle Temizlikçisi', desc: '1.000 çöp topla',              goal: 1e3,   val: S => S.stats.collected },
  { id: 'c10k',    icon: '🏙️', name: 'Şehrin Kahramanı',  desc: '10.000 çöp topla',                 goal: 1e4,   val: S => S.stats.collected },
  { id: 'c100k',   icon: '🌍', name: 'Gezegen Koruyucu',  desc: '100.000 çöp topla',                goal: 1e5,   val: S => S.stats.collected },
  { id: 'combo50', icon: '🔥', name: 'Ateşli Eller',      desc: '50 combo yap',                     goal: 50,    val: S => S.stats.bestCombo },
  { id: 'combo150',icon: '⚡', name: 'Durdurulamaz',      desc: '150 combo yap',                    goal: 150,   val: S => S.stats.bestCombo },
  { id: 'warn10',  icon: '👮', name: 'Mahalle Bekçisi',   desc: '10 kez çöp atanı uyar',            goal: 10,    val: S => S.stats.warned || 0 },
  { id: 'warn100', icon: '🏅', name: 'Temiz Mahalle',     desc: '100 kez çöp atanı uyar',           goal: 100,   val: S => S.stats.warned || 0 },
  { id: 'knock20', icon: '🚪', name: 'İyi Komşu',         desc: '20 komşudan çöp al',               goal: 20,    val: S => S.stats.knocks || 0 },
  { id: 'val10',   icon: '💍', name: 'Define Avcısı',     desc: '10 değerli eşya bul',              goal: 10,    val: S => S.stats.valuables || 0 },
  { id: 'val1',    icon: '💎', name: 'Pırlanta Gibi',     desc: 'Bir pırlanta bul',                 goal: 1,     val: S => S.stats.diamonds || 0 },
  { id: 'rare10',  icon: '💎', name: 'Hazine Avcısı',     desc: '10 nadir çöp bul',                 goal: 10,    val: S => S.stats.rare },
  { id: 'rare200', icon: '👑', name: 'Altın Burun',       desc: '200 nadir çöp bul',                goal: 200,   val: S => S.stats.rare },
  { id: 'cart',    icon: '🛒', name: 'Tekerlekli',        desc: 'Çöp El Arabası al',                goal: 1,     val: S => +(S.eqTier >= 1) },
  { id: 'truck',   icon: '🚛', name: 'Ehliyet Alındı',    desc: 'Çöp Kamyonu al',                   goal: 1,     val: S => +(S.eqTier >= 3) },
  { id: 'mega',    icon: '🧲', name: 'Mıknatıs Kral',     desc: 'Mega Kamyonu al',                  goal: 1,     val: S => +(S.eqTier >= 4) },
  { id: 'fac',     icon: '🏭', name: 'Patron',            desc: 'Kendi tesisini kur',               goal: 1,     val: S => +S.facility.owned },
  { id: 'fac30',   icon: '🏗️', name: 'Sanayici',          desc: 'Tesis binalarında toplam 30 seviye', goal: 30, val: S => Object.values(S.facility.lv).reduce((a, b) => a + b, 0) },
  { id: 'zones',   icon: '🗺️', name: 'Kaşif',             desc: 'Tüm bölgeleri aç',                 goal: 4,     val: S => S.zones.filter(Boolean).length },
  { id: 'm10',     icon: '🎯', name: 'Görev Adamı',       desc: '10 görev tamamla',                 goal: 10,    val: S => S.stats.missions },
  { id: 'm50',     icon: '🏆', name: 'Görev Ustası',      desc: '50 görev tamamla',                 goal: 50,    val: S => S.stats.missions },
  { id: 'crash',   icon: '💥', name: 'Sigorta Bizden',    desc: 'Trafikte kaza yap',                goal: 1,     val: S => S.stats.crashes },
  { id: 'boost',   icon: '🚀', name: 'Turbo Bağımlısı',   desc: '30 kez turbo pedinden geç',        goal: 30,    val: S => S.stats.boosts },
  { id: 'night',   icon: '🌙', name: 'Gece Kuşu',         desc: 'Gece 300 çöp topla',               goal: 300,   val: S => S.stats.night },
  { id: 'rain',    icon: '🌧️', name: 'Islak Zemin Ustası', desc: 'Yağmurda toplam 20 sn drift yap', goal: 20,    val: S => Math.floor(S.stats.rainDrift) },
  { id: 'premium', icon: '✨', name: 'Kalite Kontrolör',  desc: '50 premium çöp çıkar',             goal: 50,    val: S => S.stats.premium },
  { id: 'style',   icon: '🎨', name: 'Modifiyeci',        desc: '8 kozmetik eşya edin',             goal: 8,     val: S => S.cos.owned.length },
  { id: 'million', icon: '💰', name: 'Milyoner',          desc: 'Toplam $1M kazan',                 goal: 1e6,   val: S => S.totalEarned },
  { id: 'billion', icon: '🤑', name: 'Milyarder',         desc: 'Toplam $1B kazan',                 goal: 1e9,   val: S => S.totalEarned },
  { id: 'prest',   icon: '🌿', name: 'Yeniden Doğuş',     desc: 'İlk prestijini yap',               goal: 1,     val: S => S.prestigeCount },
  { id: 'hour',    icon: '⏰', name: 'Sadık Çöpçü',       desc: '1 saat oyna',                      goal: 3600,  val: S => Math.floor(S.stats.playTime) },
];

/* ---------------- Ev & enerji ---------------- */
// Oyuncunun evi her bölgede sağ üst köşede durur (kapı güneye bakar)
function homePos(zone) { return { x: WORLD.w / 2 + 910, y: Math.max(WORLD.h / 2 - 650, (zone ? zone.spawnTop : 40) + 230) }; }
const ENERGY = {
  walk: 0.40,      // yürürken saniyede harcanan enerji
  drive: 0.24,     // sürerken
  idle: 0.05,      // dururken
  nightMult: 1.4,  // gece daha çabuk yorulursun
  low: 30,         // bunun altında yavaşlarsın
  coffee: 35,      // kahve +enerji
  restedTime: 150, // uyuduktan sonra "Dinç" süresi (sn)
  restedBonus: 0.2,// Dinç iken çöp değeri +%20
  sprintMult: 1.65, // Shift ile koşu hızı
  sprintDrain: 4,   // koşarken yürümenin kaç katı enerji gider
  sprintMin: 12,    // bu enerjinin altında koşamazsın
};
// Ev içi (sanal koordinatlar, dünyanın dışında)
const ROOM = { x0: -3600, y0: 400, w: 620, h: 440 }; // w/h ev seviyesine göre değişir (Home.applyRoom)

/* ---------------- Evin: barakadan villaya ---------------- */
// W/D/H: dış ölçüler (ön cephe her zaman evin konumunun +85 güneyinde), rw/rh: iç oda
const HOMES = [
  { id: 'shack', name: 'Baraka', icon: '🛖', cost: 0, rested: 60, bonus: 0.10, kitchen: false, W: 150, D: 110, H: 78, rw: 400, rh: 300,
    desc: 'Oluklu saçtan bir baraka: yer yatağı ve bir sandık. Her şeyin başladığı yer.' },
  { id: 'small', name: 'Küçük Ev', icon: '🏠', cost: 1500, rested: 120, bonus: 0.15, kitchen: true, W: 200, D: 140, H: 92, rw: 520, rh: 380,
    desc: 'Tek katlı sıcak bir ev: gerçek yatak, küçük mutfak ve kahve makinesi.' },
  { id: 'house', name: 'Müstakil Ev', icon: '🏡', cost: 25000, rested: 180, bonus: 0.20, kitchen: true, W: 250, D: 170, H: 130, rw: 620, rh: 440,
    desc: 'İki katlı bahçeli ev: geniş salon, kanepe, televizyon ve gardırop.' },
  { id: 'villa', name: 'Villa', icon: '🏰', cost: 500000, rested: 300, bonus: 0.30, kitchen: true, W: 330, D: 200, H: 150, rw: 780, rh: 520,
    desc: 'Havuzlu villa: şömine, kitaplık, büyük salon. En uzun ve en güçlü Dinç bonusu.' },
];
// evin dış duvarlarını kaplayan çarpışma daireleri
function homeBlockers(hp, tier) {
  const T = HOMES[tier] || HOMES[0], cz = hp.y + 85 - T.D / 2, r = T.D / 2;
  const out = [];
  for (let x = -T.W / 2 + r * 0.8; x <= T.W / 2 - r * 0.8 + 1; x += r * 0.8) out.push({ x: hp.x + x, y: cz, r });
  if (out.length === 0) out.push({ x: hp.x, y: cz, r });
  return out;
}

/* ---------------- Market: tüm alışveriş burada ---------------- */
const MARKET = { W: 270, D: 160, H: 105 };
function marketPos() { return { x: WORLD.w / 2 - 640, y: WORLD.h / 2 - 160 }; }
// EMLAK OFİSİ: ev alınan yer (istasyonun güneydoğusunda)
const EMLAK = { W: 180, D: 120, H: 88 };
function emlakPos() { return { x: WORLD.w / 2 + 640, y: WORLD.h / 2 + 400 }; }
function emlakDoor() { const m = emlakPos(); return { x: m.x, y: m.y + EMLAK.D / 2 + 20 }; }
function marketDoor() { const m = marketPos(); return { x: m.x, y: m.y + MARKET.D / 2 + 20 }; }

/* ---------------- Mahalle sakinleri ---------------- */
// Etrafta dolaşan insanlar arada bir yere çöp atar. Yakındayken onlara tıklarsan (ya da Space) uyarırsın:
// çöpü utanarak sana verirler (x2 değer) ve bir süre çöp atmazlar.
// sokakta önüne çıkınca söylenenler
const NPC_CHAT = {
  day:   ['Merhaba! 👋', 'Kolay gelsin! 🧹', 'Ellerine sağlık, mahalle tertemiz!', 'Pardon, geçebilir miyim? 🙂', 'Bugün hava çok güzel ☀️', 'Selam komşu!', 'Aferin sana, böyle devam! 👍', 'Şuralarda da çöp vardı, bak istersen'],
  night: ['İyi akşamlar! 🌙', 'Geç oldu, dikkat et!', 'Bu saatte de mi çalışıyorsun? 😮'],
  rain:  ['Ne yağmur ama! ☔', 'Islanma, hasta olursun!', 'Şemsiyesiz mi çıktın? ☂️'],
  warned:['Tamam tamam, atmıyorum artık 😅', 'Söz, çöpü kutuya atacağım!'],
  truck: ['Aa, kamyon! 🚛', 'Dikkat, geçiyorum!', 'Vay, ne kamyon ama!'],
  kid:   ['Abi/abla merhaba! 😄', 'Ben de büyüyünce çöp toplayacağım!', 'Kamyonun var mı? 🚛'],
};
const NPC = {
  count: { park: 14, beach: 16, junk: 9, plant: 9 },
  speed: [38, 62],
  litterEvery: [9, 22],   // sn
  warnReach: 230,         // uyarmak için en fazla uzaklık
  warnedFor: 60,          // uyarılınca bu kadar süre çöp atmaz
  warnBonus: 2,           // uyarıyla geri alınan çöpün değer çarpanı
  shirts: ['#e63946', '#457b9d', '#2a9d8f', '#f4a261', '#8338ec', '#ffbe0b', '#06d6a0', '#ef476f', '#118ab2', '#6c757d'],
  pants: ['#22223b', '#4a4e69', '#3d405b', '#6b4f3a', '#1d3557', '#2b2d42'],
  skins: ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'],
  hairs: ['#2b1d0e', '#4a2c17', '#a0522d', '#e6be8a', '#1b1b1b', '#9a9a9a'],
  lines: ['Pardon! 😳', 'Kusura bakma!', 'Bir daha olmaz 🙈', 'Haklısın…', 'Pff, tamam 😒', 'Teşekkürler 👍'],
};

/* ---------------- Giyim (Market) ---------------- */
// Her yuvaya (slot) bir parça giyilir. Kıyafetler prestijde kaybolmaz.
const WEAR_SLOTS = { head: '🎩 Baş', body: '👕 Üst', hands: '🧤 Eller', feet: '👟 Ayak', back: '🎒 Sırt', acc: '☂️ Aksesuar' };
const CLOTHES = [
  { id: 'cap',      slot: 'head',  name: 'Güneş Şapkası',      icon: '🧢', cost: 300,   color: '#e63946',
    desc: 'Gündüz güneşte daha az yorulursun: enerji %30 daha yavaş azalır.' },
  { id: 'headlamp', slot: 'head',  name: 'Kafa Lambası',       icon: '🔦', cost: 4000,  color: '#ffd166',
    desc: 'Gece önünü aydınlatır; gece topladığın çöpler +%15 değerli.' },
  { id: 'raincoat', slot: 'body',  name: 'Yağmurluk',          icon: '🧥', cost: 600,   color: '#ffd60a',
    desc: 'Yağmurda ıslanmazsın: yağmurun yavaşlatması ve fazladan yorgunluğu yok.' },
  { id: 'thermal',  slot: 'body',  name: 'Termal Mont',        icon: '🧣', cost: 6000,  color: '#3d5a80',
    desc: 'Gece soğukta yorulmazsın (gece yorgunluğu yok) ve yağmurun yarısını keser.' },
  { id: 'umbrella', slot: 'acc',   name: 'Şemsiye',            icon: '☂️', cost: 250,   color: '#e63946',
    desc: 'Yağmurda açarsın: ıslanma %65 azalır. Yağmurlukla birlikte tamamen kuru kalırsın; termal montla da çok az ıslanırsın.' },
  { id: 'gloves',   slot: 'hands', name: 'İş Eldiveni',        icon: '🧤', cost: 1200,  color: '#e9c46a',
    desc: 'Uzanma mesafesi ve toplama gücü +%15.' },
  { id: 'sneakers', slot: 'feet',  name: 'Koşu Ayakkabısı',    icon: '👟', cost: 900,   color: '#ffffff',
    desc: 'Yürürken +%12 hız.' },
  { id: 'boots',    slot: 'feet',  name: 'Su Geçirmez Bot',    icon: '🥾', cost: 2500,  color: '#6b4f3a',
    desc: '+%6 hız ve yağmurda kaymazsın (yağmur yavaşlatmaz).' },
  { id: 'backpack', slot: 'back',  name: 'Büyük Sırt Çantası', icon: '🎒', cost: 1800,  color: '#2a9d8f',
    desc: 'Çanta kapasitesi +%25.' },
];
const RAIN_WALK = { speed: 0.85, drain: 1.6 }; // yağmurluksuz yağmurda yürürken

/* ---------------- Değerli eşyalar (çöplerin içinden çıkar, kuyumcuda satılır) ---------------- */
const VALUABLES = [
  { id: 'coin',     name: 'Eski Para',   icon: '🪙', value: 150,  w: 30 },
  { id: 'ring',     name: 'Altın Yüzük', icon: '💍', value: 300,  w: 26 },
  { id: 'necklace', name: 'Kolye',       icon: '📿', value: 600,  w: 20 },
  { id: 'watch',    name: 'Kol Saati',   icon: '⌚', value: 1100, w: 16 },
  { id: 'diamond',  name: 'Pırlanta',    icon: '💎', value: 5000, w: 4 },
];
const VALUABLE_CHANCE = { street: 0.006, bag: 0.07 }; // sokak çöpü / komşunun poşeti

/* ---------------- Komşular: kapıyı çal, çöpleri var mı sor ---------------- */
const NEIGHBORS = {
  names: {
    house: ['Ayşe Teyze', 'Mehmet Amca', 'Zeynep Hanım', 'Ali Bey', 'Elif', 'Hasan Usta', 'Fatma Nine', 'Can', 'Selin', 'Murat Bey'],
    hut: ['Plaj Görevlisi Deniz', 'Balıkçı Rıza', 'Sörfçü Ece', 'Büfeci Kemal', 'Cankurtaran Ozan'],
    containers: ['Depocu Nuri', 'Forklift Ustası Sema', 'Bekçi Hüseyin', 'Hurdacı Yusuf'],
    factory: ['Vardiya Amiri Gül', 'Teknisyen Bora', 'Güvenlik Görevlisi Ayhan', 'Mühendis Derya'],
  },
  yes: ['Hoş geldin evladım! Kapının önünde poşetler var, alır mısın? 🙏', 'Ah, tam zamanında! Biraz eski eşya ayıkladım, al götür.',
    'Selam! Şu poşetleri dönüştürürsen çok sevinirim ♻️', 'Gel gel! Bodrumu temizledim, kim bilir içinden ne çıkar 😄'],
  no: ['Bugün çöpümüz yok, sonra uğra 🙂', 'Az önce attık, yarın gel!', 'Şimdilik bir şey yok, teşekkürler 👋'],
  night: ['Gece gece kapı mı çalınır! 😠', '(Kimse açmıyor… herkes uyuyor 💤)'],
  refill: [150, 320],        // poşetin yeniden hazır olma süresi (sn)
  bags: [5, 9],              // poşetten çıkan çöp sayısı
  tipChance: 0.35,
};

/* ---------------- Market içi (sanal koordinatlarda) ---------------- */
const MARKET_ROOM = { x0: -3600, y0: 1500, w: 720, h: 460 };
const HOME_ROOM_AT = { x0: -3600, y0: 400 };

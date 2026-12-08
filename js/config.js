'use strict';
/* =========================================================
 *  OYUN VERİLERİ — tüm denge (balance) ayarları burada.
 * ========================================================= */

const WORLD = { w: 2400, h: 1600 };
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
  h: { y: 1385, x0: -120, x1: WORLD.w + 120 },  // yatay yol (lane'ler y±24)
  v: { x: 330, y1: WORLD.h + 120 },             // dikey yol (lane'ler x±24); üst ucu bölgeye göre
  half: 50,                                      // yol yarı genişliği
  carsPerRoad: 4,
};
const CAR_COLORS = ['#e63946', '#457b9d', '#f4a261', '#8338ec', '#ffbe0b', '#e9ecef', '#2a9d8f'];
const BOOST = { pads: 4, time: 2.5, mult: 1.6 };

/* ---------------- Görevler ---------------- */
const MISSION_COOLDOWN = 6;  // saniye
const MISSION_REWARD = 2.5;  // ödül = tahmini emek (çöp adedi) × ortalama çöp değeri × bu sayı

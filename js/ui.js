'use strict';
/* =========================================================
 *  ARAYÜZ — HUD, mağaza paneli, toast, onay penceresi
 * ========================================================= */
const STAT_FMT = {
  autoGrab: (s) => (s.auto ? 'Açık' : 'Kapalı — tıklayarak topla'),
  radius: (s) => Math.round(s.radius) + ' px',
  speed: (s) => Math.round(s.speed),
  capacity: (s) => s.capacity,
  power: (s) => s.power.toFixed(2) + 'x',
  spawn: (s) => s.spawnRate.toFixed(1) + '/sn · max ' + s.maxTrash,
  value: (s) => 'x' + s.valueMult.toFixed(2),
  drones: (s) => s.drones + ' robot',
  droneSpeed: (s) => Math.round(s.droneSpeed) + ' hız · ' + s.dronePower.toFixed(1) + 'x güç',
  autoSell: (s) => (s.autoSell ? 'Açık' : 'Kapalı'),
};

const UI = {
  tab: 'fac',
  atM: null,
  key: '',
  refreshT: 0,
  achSeen: Infinity,
  open: true,
  cache: {},
  el: {},
  modalYes: null,

  init() {
    const ids = ['money', 'mps', 'bagBox', 'bagText', 'bagFill', 'bagValue', 'gp', 'combo', 'comboMult', 'comboCount', 'comboFill',
      'shop', 'shopBody', 'tabs', 'btnShop', 'btnView', 'btnSound', 'btnHelp', 'btnClose', 'toast', 'modal', 'modalText', 'modalYes', 'modalNo'];
    for (const id of ids) this.el[id] = document.getElementById(id);
    const E = this.el;
    this.achSeen = Game.S.ach.length;

    E.tabs.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-tab]');
      if (!b) return;
      this.tab = b.dataset.tab;
      E.tabs.querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
      this.forceRefresh();
      Sfx.init(); Sfx.click();
    });

    E.shopBody.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || b.disabled) return;
      Sfx.init();
      const id = b.dataset.id;
      // ekipman, yükseltme, kozmetik ve ev yalnızca Market'te alınır
      if (['upg', 'equip', 'cos', 'wear'].includes(b.dataset.act) && !Home.atMarket() && !(b.dataset.act === 'cos' && Game.S.cos.owned.includes(id))) {
        Sfx.error();
        this.toast('🛒 Önce Markete git', 'Mini haritada 🛒 · istasyonun batısında. Kapıda F ile gir.');
        return;
      }
      switch (b.dataset.act) {
        case 'wear': Wear.buy(id); break;
        case 'upg': Game.buyUpgrade(id); break;
        case 'equip': Game.buyEquipment(+id); break;
        case 'zone': Game.unlockZone(+id); break;
        case 'go': Game.travel(+id); break;
        case 'land': Game.buyLand(); break;
        case 'bld': Game.buyBuilding(id); break;
        case 'cos': { const [c, i] = id.split(':'); Game.buyCosmetic(c, i); break; }
        case 'prestige':
          this.confirm(`<h3>🌿 Prestij</h3>Tüm paran, yükseltmelerin, ekipmanın ve bölgelerin sıfırlanacak.<br><br>
            Karşılığında <b>+${Game.prestigeGain()} Yeşil Puan</b> kazanacaksın (her biri kalıcı <b>+%${GP_BONUS * 100}</b> kazanç).`,
            () => Game.doPrestige(), 'Geri Dönüştür!');
          break;
        case 'reset':
          this.confirm('<h3>⚠️ Yeni Oyun</h3>Tüm ilerlemen <b>kalıcı olarak silinecek</b> (Yeşil Puanlar dahil). Emin misin?',
            () => Game.resetGame(), 'Sil ve Baştan Başla');
          break;
      }
      this.forceRefresh();
    });

    E.btnShop.addEventListener('click', () => { Sfx.init(); this.setOpen(!this.open); });
    E.btnClose.addEventListener('click', () => this.setOpen(false));
    E.btnSound.addEventListener('click', () => this.toggleSound());
    E.btnHelp.addEventListener('click', () => this.showHelp());
    document.getElementById('btnSettings').addEventListener('click', () => { Sfx.init(); Settings.toggle(); });
    document.getElementById('settings').addEventListener('click', e => { if (e.target.id === 'settings') Settings.close(); });
    E.btnView.addEventListener('click', () => { Sfx.init(); View3D.cycle(); });
    document.getElementById('actBtn').addEventListener('click', () => Home.action());
    setTimeout(() => document.getElementById('camHint').classList.add('gone'), 12000);
    document.getElementById('mSkip').addEventListener('click', () => { Sfx.init(); Missions.reroll(); });
    E.modalNo.addEventListener('click', () => this.closeModal());
    E.modalYes.addEventListener('click', () => { const f = this.modalYes; this.closeModal(); if (f) f(); });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyE' || e.code === 'KeyB') this.setOpen(!this.open);
      else if (e.code === 'KeyM') this.toggleSound();
      else if (e.code === 'Escape') this.closeModal();
    });

    if (window.innerWidth < 760) this.setOpen(false);
    this.updateSoundIcon();
    this.forceRefresh();
  },

  setOpen(v) { this.open = v; this.el.shop.classList.toggle('open', v); },
  selectTab(t) {
    this.tab = t;
    this.el.tabs.querySelectorAll('button').forEach(x => x.classList.toggle('active', x.dataset.tab === t));
    this.forceRefresh();
  },
  // Emlak Ofisi: ev ilanları (yalnızca ofisin kapısında)
  openEmlak() {
    const S = Game.S, pick = a => a[Math.floor(Math.random() * a.length)];
    const hello = S.home >= HOMES.length - 1 ? 'Villanız hayırlı olsun! Daha iyisi yok, siz zirvedesiniz 👑'
      : pick(['Hoş geldiniz! Size uygun birkaç ilanım var 🏡', 'Buyurun, hangi evi gezmek istersiniz?', 'Tam size göre bir yer var, bakın! 🔑']);
    let html = `<h3>🏢 Emlak Ofisi</h3><div class="emlak-hello">🧑‍💼 <i>“${hello}”</i></div><div class="emlak-list">`;
    HOMES.forEach((hm, i) => {
      const owned = i <= S.home, next = i === S.home + 1, can = next && S.money >= hm.cost;
      const tag = i === S.home ? '<span class="tag on">Yaşıyorsun</span>' : owned ? '<span class="tag">Sahip</span>' : '';
      const btn = owned ? '' : next
        ? `<button class="buy blue" data-emlak="${i}" ${can ? '' : 'disabled'}>${money(hm.cost)}</button>`
        : `<button class="buy" disabled>🔒 ${money(hm.cost)}</button>`;
      html += `<div class="card ${i === S.home ? 'active' : ''} ${can ? 'can' : ''} ${!owned && !next ? 'locked' : ''}">
        <div class="icon">${hm.icon}</div>
        <div class="info"><div class="name">${hm.name} ${tag}</div><div class="desc">${hm.desc}</div>
        <div class="stat">Uyuyunca ${Math.round(hm.rested / 60 * 10) / 10} dk Dinç · çöpler +%${Math.round(hm.bonus * 100)}${hm.kitchen ? ' · ☕ mutfak' : ''}</div></div>${btn}</div>`;
    });
    html += '</div><small>Bir sonraki evi alabilirsin; eski evin satılır, yenisine taşınırsın. Ev prestijde kaybolmaz.</small>';
    this.confirm(html, null, 'Kapat');
    this.el.modalNo.classList.add('hidden');
    this.el.modal.classList.add('emlak');
    this.el.modalText.querySelectorAll('[data-emlak]').forEach(b => b.addEventListener('click', () => {
      Home.buyHome(); this.closeModal();
      setTimeout(() => this.toast('🔑 Anahtarlar sende!', 'Emlakçı: “Güle güle oturun!” · Mini haritada 🏠'), 2700);
    }));
  },

  // Market kapısında F: alışveriş panelini aç
  openMarket() {
    Input.unlock();
    this.atM = true; this.el.shop.classList.add('market'); document.getElementById('shopTitle').textContent = '🛒 Market';
    this.selectTab('equip');
    this.setOpen(true);
    this.openedByMarket = true;
  },

  toggleSound() {
    Sfx.init();
    Game.S.sound = !Game.S.sound;
    Sfx.setEnabled(Game.S.sound);
    this.updateSoundIcon();
    Save.write(Game.S);
  },
  updateSoundIcon() { this.el.btnSound.textContent = Game.S.sound ? '🔊' : '🔇'; },

  set(el, val) {
    if (this.cache[el] === val) return;
    this.cache[el] = val;
    this.el[el].textContent = val;
  },

  moneyBump() {
    const m = this.el.money;
    m.classList.remove('bump'); void m.offsetWidth; m.classList.add('bump');
  },
  comboBump() {
    const c = this.el.combo;
    c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
  },

  toastTimer: 0,
  toast(msg, sub = '') {
    const t = this.el.toast;
    t.innerHTML = msg + (sub ? `<small>${sub}</small>` : '');
    t.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  },

  confirm(html, onYes, yesLabel = 'Tamam') {
    Input.unlock(); // pencere açılınca fare serbest kalsın ki düğmelere tıklanabilsin
    this.el.modalText.innerHTML = html;
    this.el.modalYes.textContent = yesLabel;
    this.el.modalNo.classList.remove('hidden');
    this.modalYes = onYes;
    this.el.modal.classList.remove('hidden');
  },
  closeModal() { this.el.modal.classList.add('hidden'); this.el.modal.classList.remove('emlak'); this.modalYes = null; },
  modalOpen() { return !this.el.modal.classList.contains('hidden'); },

  showHelp() {
    this.confirm(`<h3>♻️ Nasıl Oynanır?</h3>
      <ul>
        <li>🎥 <b>V</b> (ya da 🎥 düğmesi): kamera değiştir: <b>3. şahıs → 1. şahıs → 2D üstten</b>. Fare tekerleği yakınlaştırır.</li>
        <li>🖱️ <b>3D'de fareyle etrafa bak</b>: oyuna bir kez tıkla, fare kilitlenir (<b>Alt</b>, <b>Tab</b> ya da Esc ile bırak; ⚙️ O ve 📒 E de fareyi bırakır). Kilit açılmazsa fareyi oynatman yeter: kamera döner, ekranın kenarına götürürsen dönmeye devam eder; menü, ayar ya da pencere açıkken fare normal imleç olur. Telefonda ekranı sürükle.</li>
        <li>⌨️ <b>WASD / ok tuşları</b>: baktığın yöne göre yürü (W ileri, S geri, A/D yana; WA/WD çapraz) · <b>Shift</b>: koş (enerji hızlı biter) · <b>Space</b>: zıpla · <b>F</b>: etkileşim / en yakın çöp · <b>H</b>: korna · <b>O</b> / ⚙️: ayarlar (ses, grafik, parlaklık, fare hızı). Telefonda: sol altta joystick (sonuna kadar itersen koşarsın), sağda ⤒ zıpla ve ✋ topla.</li>
        <li>🎯 <b>Tıklama</b>: nişangahtaki / imleçteki çöpü al (yoksa en yakın çöpü), çöp atana tıkla. Fare karakteri yürütmez.</li>
        <li>👆 <b>Başta çöpleri tıklayarak toplarsın</b> (fare basılıyken üzerinden geçtiklerin de süpürülür, <b>F</b>: en yakın çöp). <b>Otomatik Toplama</b> yükseltmesi ve El Arabası bunu otomatik yapar.</li>
        <li>🛒 <b>Market</b> (istasyonun batısı): içine gir (kapıda <b>F</b>): <b>Kasa</b>'da ekipman, ev, yükseltme, kozmetik ve giyim alınır; <b>Kuyumcu</b>'da değerli eşya satılır. 📒 Menü (E) her yerden açılır: tesis, bölgeler, rozetler, prestij.</li>
        <li>🚪 <b>Komşular</b>: harita kenarındaki evlerin kapısına git, <b>F</b> ile kapıyı çal. Önünde çöp poşeti olanlar çöplerini verir (bazen bahşiş de!). Gece kimse açmaz.</li>
        <li>💍 <b>Değerli eşyalar</b>: çöplerin içinden yüzük, kolye, saat, eski para, pırlanta çıkabilir (komşu poşetlerinde çok daha sık). Market'in içindeki <b>Kuyumcu</b>'ya sat.</li>
        <li>👕 <b>Giyim</b>: yağmurluk (yağmurda ıslanmazsın), şapka, bot, eldiven, sırt çantası, kafa lambası… Yağmurda yağmurluksuz yavaşlarsın ve çabuk yorulursun.</li>
        <li>🛖 <b>Barakada başlarsın</b>: Küçük Ev → Müstakil Ev → Villa. Daha iyi ev = daha uzun ve güçlü Dinç bonusu; Küçük Ev'den itibaren mutfakta kahve.</li>
        <li>🧍 <b>Mahalle sakinleri</b> yere çöp atar (❗). Yakınına gidip <b>tıkla</b> ya da <b>F</b>: uyarırsın, çöpü sana x2 değerle verir ve bir süre çöp atmaz.</li>
        <li>🚛 <b>Kamyon sürerken:</b> W/S gaz-fren, A/D direksiyon. <b>Space</b> ya da <b>H</b>: korna!</li>
        <li>🏭 Kamyonu aldıktan sonra <b>Tesisim</b> sekmesinden arsa al, binalar ve kamyon garajı kur.</li>
        <li>Toplama alanındaki çöpler otomatik toplanır. Çöpe <b>tıklayarak</b> anında kapabilirsin.</li>
        <li>Çanta dolunca ♻️ <b>Geri Dönüşüm İstasyonu</b>'na git ve sat.</li>
        <li>Hızlı topla → <b>Combo</b> çarpanı (x2, x3, x5)!</li>
        <li>✨ Parlayan çöpler nadirdir. Altın çöp 25 sn sonra kaybolur!</li>
        <li>🎯 Sol üstteki <b>görevleri</b> süresinde bitir, bonus para kazan (↻ ile görevi değiştir).</li>
        <li>🚗 Yollarda <b>trafik</b> var: arabalara çarparsan çantandaki çöplerin bir kısmı saçılır!</li>
        <li>⚡ Mavi <b>turbo pedlerinden</b> geçince hızlanırsın. Turuncu konilerle slalom yap.</li>
        <li>⚡ <b>Enerji:</b> çalıştıkça azalır, bitince yavaşlarsın. Sağ üst köşedeki 🏠 <b>evine</b> gir (<b>F</b>), yatağa gidip <b>uyu</b>: sabah olur, enerjin dolar ve 2.5 dk <b>Dinç</b> (+%20 değer) olursun. Mutfakta kahve de var.</li>
        <li>🌙 <b>Gece</b> olunca ekran kararır, farların yanar. Gece nadir çöp daha çok çıkar ve çöpler <b>%25 daha değerli</b>!</li>
        <li>🌧️ <b>Yağmurda</b> yol kayar (daha kolay drift), sel daha çok çöp sürükler. Fırtınada şimşek çakar!</li>
        <li>🏅 <b>Rozetler</b> sekmesinden başarımlara bak: her rozet kalıcı <b>+%3</b> kazanç.</li>
        <li><b>E</b>: 📒 menü · <b>M</b>: ses</li>
      </ul>`, null, 'Anladım');
    this.el.modalNo.classList.add('hidden');
  },

  forceRefresh() { this.key = ''; this.refreshT = 0; },

  /* ---------- HUD ---------- */
  update(dt) {
    const G = Game, S = G.S, st = G.stats;
    this.set('money', money(S.money));
    this.set('mps', `+${money(G.mps)}/sn`);
    const ratio = S.bagCount / st.capacity;
    this.set('bagText', `${S.bagCount}/${st.capacity}`);
    const vc = Home.valCount();
    this.set('bagValue', (S.bagCount > 0 ? `≈ ${money(S.bagValue)} değerinde` : st.autoSell ? '💸 Otomatik satış açık' : 'Boş') + (vc ? ` · 💍${vc} (${money(S.valWorth)})` : ''));
    const w = Math.min(100, ratio * 100).toFixed(1) + '%';
    if (this.cache.bagW !== w) { this.cache.bagW = w; this.el.bagFill.style.width = w; }
    const bagCls = ratio >= 1 ? 'full' : ratio >= 0.8 ? 'warn' : '';
    if (this.cache.bagCls !== bagCls) {
      this.cache.bagCls = bagCls;
      this.el.bagBox.classList.toggle('full', bagCls === 'full');
      this.el.bagBox.classList.toggle('warn', bagCls === 'warn');
    }

    const showGp = S.greenPoints > 0 || S.zones[3];
    this.el.gp.classList.toggle('hidden', !showGp);
    if (showGp) this.set('gp', `🌿 ${S.greenPoints} Yeşil Puan · x${st.prestigeMult.toFixed(2)}`);

    const c = G.combo;
    const showCombo = c.count >= 3;
    if (this.cache.showCombo !== showCombo) { this.cache.showCombo = showCombo; this.el.combo.classList.toggle('hidden', !showCombo); }
    if (showCombo) {
      this.set('comboMult', `x${c.mult}`);
      const next = COMBO_TIERS.find(x => x.n > c.count);
      this.set('comboCount', `${c.count} combo` + (next ? ` · x${next.m} için ${next.n - c.count}` : ' · MAKS!'));
      this.el.comboFill.style.width = (clamp(c.timer / COMBO_WINDOW, 0, 1) * 100).toFixed(1) + '%';
      const cls = 'combo m' + c.mult + (this.el.combo.classList.contains('bump') ? ' bump' : '');
      if (this.el.combo.className !== cls) this.el.combo.className = cls;
    }

    this.updateMission();
    // enerji ve ev etkileşimi
    const S2 = Game.S, en = Math.round(S2.energy);
    this.setText('enText', (Game.sprinting && Game.player.moving ? '🏃 ' : '') + (S2.rested > 0 ? `${en}% · Dinç ${Math.ceil(S2.rested)}sn` : en + '%'));
    const ew = en + '%';
    if (this.cache.enW !== ew) { this.cache.enW = ew; document.getElementById('enFill').style.width = ew; }
    const eb = document.getElementById('enBox');
    eb.classList.toggle('low', S2.energy < ENERGY.low);
    eb.classList.toggle('rested', S2.rested > 0);
    eb.classList.toggle('sprint', !!(Game.sprinting && Game.player.moving));
    const ab = document.getElementById('actBtn'), pr = Home.prompt;
    const key = pr ? pr.text : '';
    if (this.cache.act !== key) {
      this.cache.act = key;
      ab.classList.toggle('hidden', !pr);
      if (pr) ab.innerHTML = `${pr.text}<kbd>F</kbd>`;
    }
    this.wxT = (this.wxT || 0) - dt;
    if (this.wxT <= 0) {
      this.wxT = 0.5;
      const w = Weather.label();
      this.setText('wxClock', w.head);
      this.setText('wxState', w.state);
      const fx = document.getElementById('wxFx');
      if (fx.innerHTML !== w.fx) fx.innerHTML = w.fx;
    }

    this.refreshT -= dt;
    if (this.refreshT <= 0) { this.refreshT = 0.15; this.refreshShop(); }
  },

  updateMission() {
    const m = Missions.cur, box = this.el.mission || (this.el.mission = document.getElementById('mission'));
    if (!m) {
      box.classList.add('waiting');
      this.setText('mText', 'Yeni görev geliyor…');
      this.setText('mTime', '');
      this.setText('mProg', '');
      this.setText('mReward', '');
      document.getElementById('mFill').style.width = '0%';
      return;
    }
    box.classList.remove('waiting');
    this.setText('mText', m.text);
    const sec = Math.max(0, Math.ceil(m.timeLeft));
    this.setText('mTime', `⏱ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);
    box.classList.toggle('urgent', m.timeLeft < 10);
    this.setText('mProg', Missions.progressText());
    this.setText('mReward', '🎁 ' + money(m.reward));
    document.getElementById('mFill').style.width = (clamp(m.progress / m.target, 0, 1) * 100).toFixed(1) + '%';
    document.getElementById('mSkip').disabled = Missions.rerollT > 0;
  },
  setText(id, v) {
    if (this.cache['t_' + id] === v) return;
    this.cache['t_' + id] = v;
    document.getElementById(id).textContent = v;
  },

  /* ---------- Mağaza ---------- */
  refreshShop() {
    const r = this[`tab_${this.tab}`]();
    if (r.key !== this.key) {
      const scroll = this.el.shopBody.scrollTop;
      this.key = r.key;
      this.el.shopBody.innerHTML = r.html;
      this.el.shopBody.scrollTop = scroll;
    }
    // canlı değerler
    this.el.shopBody.querySelectorAll('[data-live]').forEach(n => {
      const v = this.live(n.dataset.live);
      if (n.textContent !== v) n.textContent = v;
    });
    // sekme bildirim noktaları
    const S = Game.S;
    // Market'te misin? Paneli alışveriş / menü kipine al
    const atM = Home.atMarket();
    if (atM !== this.atM) {
      this.atM = atM;
      this.el.shop.classList.toggle('market', atM);
      document.getElementById('shopTitle').textContent = atM ? '🛒 Market' : '📒 Menü';
      if (!atM && ['equip', 'upg', 'auto', 'wear'].includes(this.tab)) this.selectTab('fac');
      if (atM && !['equip', 'upg', 'auto', 'wear'].includes(this.tab)) this.selectTab('equip');
      if (!atM && this.open && this.openedByMarket) { this.setOpen(false); }
      this.openedByMarket = false;
      this.forceRefresh();
    }
    const can = (g) => Object.keys(UPGRADES).some(id => UPGRADES[id].group === g && S.upg[id] < UPGRADES[id].max && S.money >= upgCost(id, S.upg[id]));
    const nextZone = S.zones.indexOf(false);
    const flags = {
      equip: (S.eqTier < EQUIPMENT.length - 1 && S.money >= EQUIPMENT[S.eqTier + 1].cost) || (!!Home.nextHome() && S.money >= Home.nextHome().cost),
      wear: CLOTHES.some(c => !S.wear.owned.includes(c.id) && S.money >= c.cost),
      upg: can('main'),
      auto: can('auto'),
      zones: nextZone > 0 && S.money >= ZONES[nextZone].cost,
      fac: S.facility.owned ? FACILITY.buildings.some(b => S.facility.lv[b.id] < b.max && S.money >= bldCost(b, S.facility.lv[b.id]))
        : S.eqTier >= FACILITY.needTier && S.money >= FACILITY.landCost,
      prestige: Game.prestigeGain() >= 1,
      ach: S.ach.length > this.achSeen,
    };
    if (this.tab === 'ach') this.achSeen = S.ach.length;
    this.el.tabs.querySelectorAll('button').forEach(b => b.classList.toggle('has', !!flags[b.dataset.tab]));
  },

  live(k) {
    const G = Game, S = G.S;
    switch (k) {
      case 'run': return money(S.runEarned);
      case 'gain': return '+' + G.prestigeGain();
      case 'newmult': return 'x' + (1 + GP_BONUS * (S.greenPoints + G.prestigeGain())).toFixed(2);
      case 'nextgp': {
        const g = G.prestigeGain() + 1;
        return money(g * g * PRESTIGE_DIV);
      }
      case 'total': return money(S.totalEarned);
      case 'collected': return fmt(S.stats.collected);
      case 'rare': return fmt(S.stats.rare);
      case 'best': return fmt(S.stats.bestCombo);
      case 'time': return fmtTime(S.stats.playTime);
      case 'prestiges': return String(S.prestigeCount);
      case 'drate': return money(S.droneRate) + '/sn';
      case 'missions': return fmt(S.stats.missions);
      case 'premium': return fmt(S.stats.premium);
      case 'crashes': return fmt(S.stats.crashes);
    }
    return '';
  },

  upgCard(id) {
    const G = Game, S = G.S, u = UPGRADES[id], lvl = S.upg[id];
    const maxed = lvl >= u.max, cost = upgCost(id, lvl), can = !maxed && S.money >= cost;
    const cur = STAT_FMT[id](G.stats);
    const nxt = maxed ? '' : STAT_FMT[id](computeStats({ ...S.upg, [id]: lvl + 1 }, S.eqTier, S.greenPoints, S.facility, S.wear));
    const label = maxed ? (u.max === 1 ? 'AKTİF' : 'MAKS') : money(cost);
    return {
      k: `${id}${lvl}${can ? 1 : 0}`,
      h: `<div class="card ${can ? 'can' : ''}">
        <div class="icon">${u.icon}</div>
        <div class="info">
          <div class="name">${u.name}${u.max > 1 ? ` <span class="lvl">Sv ${lvl}/${u.max}</span>` : ''}</div>
          <div class="desc">${u.desc}</div>
          <div class="stat">${cur}${maxed ? '' : ` <b>→ ${nxt}</b>`}</div>
        </div>
        <button class="buy" data-act="upg" data-id="${id}" ${can ? '' : 'disabled'}>${label}</button>
      </div>`,
    };
  },

  marketNote() { return ''; },

  tab_equip() {
    const S = Game.S;
    let key = `e${S.eqTier}|h${S.home}|${Home.atMarket() ? 'M' : 'm'}`;
    let html = this.marketNote();
    html += `<div class="note">🏡 Ev artık <b>🏢 Emlak Ofisi</b>'nden alınıyor (istasyonun güneydoğusu, mini haritada 🏢).</div>`;
    html += '<div class="sec-title">Ekipman Seviyeleri</div>';
    EQUIPMENT.forEach((eq, i) => {
      const owned = i <= S.eqTier, next = i === S.eqTier + 1, can = next && S.money >= eq.cost;
      key += can ? '1' : '0';
      const tag = i === S.eqTier ? '<span class="tag on">Kullanılıyor</span>' : owned ? '<span class="tag">Sahip</span>' : '';
      const btn = owned ? '' : next
        ? `<button class="buy blue" data-act="equip" data-id="${i}" ${can ? '' : 'disabled'}>${money(eq.cost)}</button>`
        : `<button class="buy" disabled>🔒 ${money(eq.cost)}</button>`;
      const feats = [`Alan x${eq.radius}`, `Güç x${eq.power}`];
      if (!eq.multi) feats.push('tek tek'); else feats.push('çoklu');
      if (eq.pull) feats.push('çekim');
      if (eq.instant) feats.push('anında');
      if (eq.vehicle) feats.push('sürülebilir');
      html += `<div class="card ${i === S.eqTier ? 'active' : ''} ${can ? 'can' : ''} ${!owned && !next ? 'locked' : ''}">
        <div class="icon">${eq.icon}</div>
        <div class="info">
          <div class="name">${eq.name} ${tag}</div>
          <div class="desc">${eq.desc}</div>
          <div class="stat">${feats.join(' · ')}<br><b>${eq.unlock}</b></div>
        </div>${btn}</div>`;
    });
    // Kamyon kozmetikleri
    const hasVeh = EQUIPMENT.some((e, i) => e.vehicle && i <= S.eqTier);
    key += '|' + S.cos.paint + S.cos.horn + S.cos.exhaust + S.cos.owned.length;
    html += `<div class="sec-title">🎨 Kamyon Atölyesi</div>`;
    if (!hasVeh) html += `<div class="note">Çöp Kamyonu'nu alınca kamyonunda görünür. Şimdiden alabilirsin. Kozmetikler prestijde kaybolmaz.</div>`;
    for (const cat of ['paint', 'horn', 'exhaust']) {
      html += `<div class="cos-title">${COS_LABELS[cat]}</div><div class="cos-grid">`;
      for (const it of COSMETICS[cat]) {
        const owned = S.cos.owned.includes(cat + ':' + it.id), on = S.cos[cat] === it.id, can = owned || S.money >= it.cost;
        key += can ? '1' : '0';
        const sw = cat === 'paint' ? `<i class="sw" style="background:${it.rainbow ? 'linear-gradient(90deg,#f72585,#ffd166,#4cc9f0,#7cff9b)' : it.body || '#2a9d8f'}"></i>` : `<span>${it.icon}</span>`;
        const lab = on ? '✔ Takılı' : owned ? 'Tak' : money(it.cost);
        html += `<button class="chip ${on ? 'on' : ''} ${owned ? 'own' : ''}" data-act="cos" data-id="${cat}:${it.id}" ${can ? '' : 'disabled'}>
          ${sw}<b>${it.name}</b><em>${lab}</em></button>`;
      }
      html += '</div>';
    }
    return { key, html };
  },

  tab_upg() {
    const S = Game.S;
    let key = `u${S.eqTier}|${S.greenPoints}|${Home.atMarket() ? 'M' : 'm'}`, html = this.marketNote() + '<div class="sec-title">Temel Yükseltmeler</div>';
    for (const id in UPGRADES) {
      if (UPGRADES[id].group !== 'main') continue;
      const c = this.upgCard(id); key += c.k; html += c.h;
    }
    return { key, html };
  },

  tab_auto() {
    const S = Game.S;
    let key = `a${S.eqTier}|${Home.atMarket() ? 'M' : 'm'}`, html = this.marketNote() + '<div class="sec-title">Otomasyon (Idle)</div>';
    for (const id in UPGRADES) {
      if (UPGRADES[id].group !== 'auto') continue;
      const c = this.upgCard(id); key += c.k; html += c.h;
    }
    html += `<div class="stats">Otomasyon geliri <b data-live="drate"></b>
      <span style="font-size:11px;color:#7f93a6">Robotlar senin ekipman seviyendeki çöpleri toplar. Sen yokken de (en fazla 2 saat, %50 verimle) çalışırlar.</span></div>`;
    return { key, html };
  },

  tab_wear() {
    const S = Game.S, W = S.wear;
    let key = `w${W.owned.length}|${Object.values(W).join()}|${Weather.rain > 0.3 ? 'r' : ''}`;
    let html = '<div class="sec-title">👕 Üzerindekiler</div><div class="wear-doll">';
    for (const sl in WEAR_SLOTS) { const it = Wear.item(sl); html += `<span>${WEAR_SLOTS[sl]}: <b>${it ? it.icon + ' ' + it.name : '—'}</b></span>`; }
    html += '</div>';
    if (Wear.wet() > 0) html += '<div class="note market-note">🌧️ Şu an ıslanıyorsun: daha yavaşsın ve çabuk yoruluyorsun. Yağmurluk işe yarar!</div>';
    for (const sl in WEAR_SLOTS) {
      html += `<div class="sec-title">${WEAR_SLOTS[sl]}</div>`;
      for (const c of CLOTHES.filter(x => x.slot === sl)) {
        const owned = W.owned.includes(c.id), worn = W[c.slot] === c.id, can = owned || S.money >= c.cost;
        key += can ? '1' : '0';
        const tag = worn ? '<span class="tag on">Giyiliyor</span>' : owned ? '<span class="tag">Sahip</span>' : '';
        const lab = worn ? 'Çıkar' : owned ? 'Giy' : money(c.cost);
        html += `<div class="card ${worn ? 'active' : ''} ${!owned && can ? 'can' : ''}">
          <div class="icon">${c.icon}</div>
          <div class="info"><div class="name">${c.name} ${tag}</div><div class="desc">${c.desc}</div></div>
          <button class="buy ${owned ? 'blue' : ''}" data-act="wear" data-id="${c.id}" ${can ? '' : 'disabled'}>${lab}</button></div>`;
      }
    }
    html += '<div class="note">Kıyafetler prestijde kaybolmaz.</div>';
    return { key, html };
  },

  tab_fac() {
    const S = Game.S, F = S.facility;
    if (!F.owned) {
      const tierOk = S.eqTier >= FACILITY.needTier, can = tierOk && S.money >= FACILITY.landCost;
      const need = EQUIPMENT[FACILITY.needTier];
      return {
        key: `f0${tierOk ? 1 : 0}${can ? 1 : 0}`,
        html: `<div class="sec-title">Kendi Geri Dönüşüm Tesisin</div>
          <div class="pbox">
            <div class="big">🏭 Tesis Arsası</div>
            <p>İstasyonun etrafındaki arsayı satın al, <b>6 binalık</b> kendi tesisini kur:
            ayrıştırma bandı, granül makinesi, eritme fırını, pres, e-atık atölyesi ve <b>otonom çöp kamyonları</b> için garaj.</p>
            <p>Binalar çöplerin değerini kalıcı olarak katlar.</p>
            ${tierOk ? '' : `<p style="color:#ffd166">Önce <b>${need.icon} ${need.name}</b> sahibi olmalısın.</p>`}
            <button class="buy" data-act="land" ${can ? '' : 'disabled'}>${tierOk ? '' : '🔒 '}Arsayı Al · ${money(FACILITY.landCost)}</button>
          </div>`,
      };
    }
    let key = 'f1|', html = '<div class="sec-title">Tesis Binaları</div>';
    const pct = (x) => '+%' + Math.round(x * 100);
    for (const b of FACILITY.buildings) {
      const lv = F.lv[b.id], maxed = lv >= b.max, cost = bldCost(b, lv), can = !maxed && S.money >= cost;
      key += `${lv}${can ? 1 : 0}`;
      let stat;
      const silo = F.lv.silo;
      if (b.id === 'garage') {
        stat = `${lv} kamyon · kasa ${12 + 4 * lv + 5 * silo}` + (maxed ? '' : ` <b>→ ${lv + 1} kamyon · ${16 + 4 * lv + 5 * silo}</b>`);
      } else if (b.id === 'silo') {
        stat = `Çanta +%${15 * lv} · kasa +${5 * lv}` + (maxed ? '' : ` <b>→ +%${15 * (lv + 1)} · +${5 * (lv + 1)}</b>`);
      } else if (b.id === 'qc') {
        stat = `Premium şansı %${(3.5 * lv).toFixed(1)}` + (maxed ? '' : ` <b>→ %${(3.5 * (lv + 1)).toFixed(1)}</b>`);
      } else if (b.id === 'solar') {
        stat = `${money(Game.solarRate(lv))}/sn · kamyon hızı +%${10 * lv}` + (maxed ? '' : ` <b>→ ${money(Game.solarRate(lv + 1))}/sn</b>`);
      } else {
        const what = b.types ? b.types.map(k => TRASH_TYPES[k].name).join(', ') : 'Tüm çöpler';
        stat = `${what}: ${pct(b.per * lv)}` + (maxed ? '' : ` <b>→ ${pct(b.per * (lv + 1))}</b>`);
      }
      const label = maxed ? 'MAKS' : lv === 0 ? 'İnşa Et ' + money(cost) : money(cost);
      html += `<div class="card ${can ? 'can' : ''} ${lv ? 'active' : ''}">
        <div class="icon">${b.icon}</div>
        <div class="info">
          <div class="name">${b.name} <span class="lvl">Sv ${lv}/${b.max}</span></div>
          <div class="desc">${b.desc}</div>
          <div class="stat">${stat}</div>
        </div>
        <button class="buy" data-act="bld" data-id="${b.id}" ${can ? '' : 'disabled'}>${label}</button>
      </div>`;
    }
    html += `<div class="stats">Otomasyon geliri <b data-live="drate"></b></div>`;
    return { key, html };
  },

  tab_zones() {
    const S = Game.S;
    let key = `z${Game.zoneIdx}|`, html = '<div class="sec-title">Bölgeler</div>';
    ZONES.forEach((z, i) => {
      const unlocked = S.zones[i], here = i === Game.zoneIdx, next = !unlocked && (i === 0 || S.zones[i - 1]);
      const can = next && S.money >= z.cost;
      key += `${unlocked ? 1 : 0}${can ? 1 : 0}`;
      const tag = here ? '<span class="tag on">Buradasın</span>' : '';
      const btn = here ? '' : unlocked
        ? `<button class="buy blue" data-act="go" data-id="${i}">Git</button>`
        : next ? `<button class="buy" data-act="zone" data-id="${i}" ${can ? '' : 'disabled'}>${money(z.cost)}</button>`
          : `<button class="buy" disabled>🔒 ${money(z.cost)}</button>`;
      const types = Object.keys(z.pool).filter(k => !TRASH_TYPES[k].rare).map(k => TRASH_TYPES[k].name).join(', ');
      html += `<div class="card ${here ? 'active' : ''} ${can ? 'can' : ''} ${!unlocked && !next ? 'locked' : ''}">
        <div class="icon">${z.icon}</div>
        <div class="info">
          <div class="name">${z.name} ${tag}</div>
          <div class="desc">${z.desc}</div>
          <div class="stat">Değer <b>x${z.valueMult}</b> · ${types}</div>
        </div>${btn}</div>`;
    });
    return { key, html };
  },

  tab_ach() {
    const S = Game.S;
    let key = 'ach|' + S.ach.length, cards = '';
    for (const a of ACHIEVEMENTS) {
      const done = S.ach.includes(a.id), pr = done ? 1 : Achievements.progress(a);
      key += '|' + Math.floor(pr * 40);
      const cur = Math.min(a.val(S), a.goal);
      cards += `<div class="ach ${done ? 'done' : ''}"><span class="ai">${a.icon}</span><div class="an">${a.name}</div>
        <div class="ad">${a.desc}${done || a.goal === 1 ? '' : ` · ${fmt(cur)}/${fmt(a.goal)}`}</div>
        <div class="ab"><i style="width:${(pr * 100).toFixed(1)}%"></i></div></div>`;
    }
    const html = `<div class="sec-title">Başarım Rozetleri</div>
      <div class="ach-sum"><b>${S.ach.length}/${ACHIEVEMENTS.length}</b> rozet · kalıcı kazanç <b>x${Achievements.mult().toFixed(2)}</b><br>
      <span style="font-size:11px;color:#9fb0bf">Her rozet +%${ACH_BONUS * 100} kazanç verir ve prestijde kaybolmaz.</span></div>
      <div class="ach-grid">${cards}</div>`;
    return { key, html };
  },

  tab_prestige() {
    const G = Game, S = G.S;
    const gain = G.prestigeGain(), unlocked = S.zones[3];
    const key = `p${unlocked ? 1 : 0}${gain >= 1 ? 1 : 0}|${S.greenPoints}`;
    let html = '<div class="sec-title">Geri Dönüşüm Tesisi · Prestij</div>';
    html += `<div class="pbox">
      <div class="big">🌿 ${S.greenPoints} Yeşil Puan</div>
      <p>Kalıcı kazanç çarpanı: <b>x${G.stats.prestigeMult.toFixed(2)}</b></p>`;
    if (!unlocked) {
      html += `<p>Prestij için önce <b>${ZONES[3].icon} ${ZONES[3].name}</b> bölgesini aç (${money(ZONES[3].cost)}).</p>
        <button class="buy" disabled>🔒 Kilitli</button>`;
    } else {
      html += `<p>Bu turdaki kazanç: <b data-live="run"></b></p>
        <p>Sıfırlarsan: <b data-live="gain"></b> 🌿 → çarpan <b data-live="newmult"></b></p>
        <p style="font-size:11.5px;color:#9fb0bf">Bir sonraki puan için tur kazancı: <span data-live="nextgp"></span></p>
        <button class="buy" data-act="prestige" ${gain >= 1 ? '' : 'disabled'}>♻️ Geri Dönüştür (Prestij)</button>`;
    }
    html += `</div>
      <div class="sec-title">İstatistikler</div>
      <div class="stats">
        Toplam kazanç <b data-live="total"></b><br>
        Toplanan çöp <b data-live="collected"></b><br>
        Nadir çöp <b data-live="rare"></b><br>
        En iyi combo <b data-live="best"></b><br>
        Tamamlanan görev <b data-live="missions"></b><br>
        Premium çöp <b data-live="premium"></b><br>
        Trafik kazası <b data-live="crashes"></b><br>
        Prestij sayısı <b data-live="prestiges"></b><br>
        Oynama süresi <b data-live="time"></b>
      </div>
      <div class="sec-title">Ayarlar</div>
      <button class="buy red" style="width:100%" data-act="reset">🗑️ Yeni Oyun (Kaydı Sil)</button>`;
    return { key, html };
  },
};

# ♻️ Çöp Avcısı — Geri Dönüşüm (Incremental / Active Collector)

**3D** (Three.js): 3. şahıs ve 1. şahıs kamera, istersen klasik 2D üstten görünüm. Kamera: **V** tuşu ya da 🎥 düğmesi.

Topla → sat → geliştir → otomatikleştir → yeni bölge aç → prestij.
Saf **Vanilla JS** + 3D için gömülü **Three.js** (js/lib/three.min.js, r149): derleme yok, harici ses/görsel dosyası yok.

## Çalıştırma
`index.html` dosyasını tarayıcıda açman yeterli (dosyalar klasik `<script>` ile yüklenir, `file://` üzerinden çalışır).
İstersen yerel sunucu da kullanabilirsin: `npx serve .` veya `python3 -m http.server`.

## Kontroller
| Girdi | Eylem |
|---|---|
| Fare (3D) | Etrafa bak: oyuna tıkla → fare kilitlenir (Esc bırakır); kilit yoksa basılı tutup sürükle / sağ tık sürükle; telefonda ekranı sürükle |
| WASD / ok tuşları | Baktığın yöne göre yürü: W ileri, S geri, A/D yana, WA/WD çapraz (2D: ekran yönleri) |
| Space | Zıpla (kamyondayken korna) |
| Fare | 3D'de etrafa bakar. Tarayıcı fareyi kilitleyemezse (ör. sayfa başka bir sayfanın içinde) basılı tutmaya gerek yok: fareyi oynatmak yeter, imleç ekran kenarındaysa dönmeye devam eder. Menü, ayar ve pencereler açıkken normal imleç olur |
| Alt / Tab | Fare kilitliyken imleci serbest bırakır (ayarlara, menüye tıklamak için); tekrar kilitlemek için oyuna tıkla. Onay pencerelerinde F/Enter = evet, Esc = vazgeç |
| O / ⚙️ | Ayarlar: genel ses, yağmur sesi, grafik kalitesi (Düşük/Orta/Yüksek), parlaklık (gama), görüş açısı (FOV), fare hassasiyeti, Y eksenini ters çevirme. Tarayıcıda saklanır |
| Shift (basılı) | Koş: ~1.6 kat hızlı ama enerji 4 kat hızlı biter; enerji %12'nin altındaysa koşamazsın (telefonda joystick'i sonuna kadar it) |
| F | Etkileşim: eve gir/çık, uyu, kahve; yoksa çöp atanı uyar / en yakın çöpü kap |
| Tıklama | Nişangahtaki/imleçteki çöpü al (yoksa en yakını), çöp atana tıkla; fare karakteri yürütmez |
| W/S + A/D (araçta) | Gaz/fren + direksiyon |
| H | Korna 🚛 |
| V / 🎥 | Kamera: 3. şahıs → 1. şahıs → 2D |
| Fare tekerleği | 3D'de yakınlaştır / uzaklaştır |
| Dokunmatik | Sol altta joystick, ⤒ zıpla, ✋ topla/etkileşim, çöpe dokun |
| E veya B | 📒 Menüyü aç/kapa (tesis, bölgeler, rozetler, prestij); alışveriş yalnızca Market'te |
| M | Ses aç/kapa |

## Dosya yapısı
```
index.html        HUD, mağaza paneli, modal iskeleti
css/style.css     Arayüz stilleri (responsive, mobilde alt panel)
js/config.js      TÜM denge verileri: çöpler, ekipman, bölgeler, yükseltmeler, combo, prestij
js/utils.js       Matematik, sayı biçimlendirme ($1.2K, $3.4M), seeded RNG, çizim yardımcıları
js/audio.js       Web Audio API sentez efektleri (pop, metal, cam, ching, vakum, upgrade, combo)
js/save.js        localStorage kayıt / yükleme / silme
js/effects.js     Partiküller, yüzen yazılar, ekran titremesi
js/sprites.js     Çöp sprite'larını offscreen canvas'a bir kez çizip önbelleğe alır
js/world.js       Bölge zemini, dekorlar, engeller, doğma noktaları, istasyon konumu
js/input.js       Fare / dokunma / klavye
js/game.js        Oyun mantığı: toplama, uçuş, çanta, satış, combo, robotlar, sürüş, tesis, trafik, kozmetik, prestij
js/missions.js    Süreli görevler (üretim, ilerleme, ödül)
js/weather.js     Gün/gece döngüsü, yağmur, şimşek, farlar ve ışık katmanı
js/achievements.js Başarım rozetleri (her biri kalıcı +%3 kazanç)
js/home.js        Ev seviyeleri, enerji, uyku, kahve, Market istemi
js/wear.js        Giyim: kıyafet etkileri, yağmurda ıslanma
js/render.js      2D kamera ve çizimler, istasyon oku, mini harita
js/view3d.js      3D görünüm: modeller, ışıklar, gölgeler, gece/yağmur, kamera modları
js/tex3d.js       Prosedürel dokular (tuğla, oluklu metal, beton, pencereli cephe, kiremit...) ve geometri yardımcıları
js/lib/three.min.js  Three.js r149 (MIT lisansı)
js/ui.js          HUD güncellemesi, mağaza sekmeleri, toast, onay penceresi
js/main.js        Başlatma + requestAnimationFrame döngüsü
```

## Mekanikler
- **Tıklayarak başla**: Maşa ile çöpleri tek tek tıklayarak toplarsın. **Otomatik Toplama** yükseltmesi ($60) ve El Arabası ile sonrası otomatik toplar.
- **Sokakta karşılaşma**: bir sakin önüne çıkarsa durur, sana döner, el sallayıp başının üstünde baloncukla bir şey söyler (hava, saat, yağmur, kamyon, çocuklar için farklı cümleler), sonra etrafından dolaşıp yoluna devam eder. Bir engele takılan sakin kendine yeni yol bulur.
- **Mahalle sakinleri**: etrafta dolaşan insanlar yere çöp atar (başlarında ❗). Yaklaşıp tıklarsan / Space: uyarırsın, çöpü sana x2 değerle verir ve 1 dk çöp atmaz.
- **Market içi**: Market kapısında F ile içeri girilir. Kasiyer, kuyumcu ve reyon görevlisi var; her seferinde farklı görünümlü müşteriler kapıdan girip rafları gezer, kasada öder ve çıkar (en fazla 6, otomatik kapı açılır); girince ve yaklaşınca başlarında konuşma baloncuğuyla selam verirler. Raflar, içecek dolapları, 🛒 Kasa (alışveriş paneli: Ekipman, Geliştir, Otomasyon, Giyim) ve 💍 Kuyumcu (değerli eşyaları sat).
- **Komşular**: Kenardaki evlerin kapısında F ile kapı çalınır. Kapının önünde siyah poşet varsa komşu çöplerini verir (çantaya uçar, bazen bahşiş). Poşetler birkaç dakikada yenilenir; gece kimse kapıyı açmaz.
- **Şemsiye** (☂️ Aksesuar, $250): yağmurda ıslanmayı %65 azaltır; yağmurlukla tamamen kuru kalırsın. Sokaktaki insanların çoğu da yağmurda şemsiye açar.
- **Değerli eşyalar**: Çöplerden ara sıra 🪙 Eski Para, 💍 Yüzük, 📿 Kolye, ⌚ Saat, 💎 Pırlanta çıkar (sokakta %0.6, komşu poşetlerinde %7). Çantada saklanır, Kuyumcu'da satılır.
- **Geniş harita**: 4200×3000 (eskisinin ~3.3 katı); dekorlar alana göre ölçeklenir, çöplerin bir kısmı oyuncunun çevresinde doğar. 3D'de sabit nesneler malzemeye göre birleştirilir (performans).
- **5 ekipman**: Maşa (yürüyerek, tek tek) → Çöp El Arabası (çoklu, ağır çöp) → Vakumlu El Arabası (çekim + e-atık)
  → **Çöp Kamyonu** (sürülebilir: gaz/fren/direksiyon, drift ve lastik izi, motor sesi, korna) → Mıknatıslı Mega Kamyon.
- **Kendi Tesisin** (Çöp Kamyonu gerekli, arsa $60K): istasyonun etrafına 6 bina kurulur:
  Ayrıştırma Bandı (tüm çöpler), Plastik Granül, Metal Eritme Fırını, Cam & Karton Presi, E-Atık Atölyesi
  (malzemeye özel kalıcı değer çarpanları) ve Kamyon Garajı (çöp toplayıp tesise boşaltan otonom kamyonlar).
- **Tesis genişletme** (dış halka): Depo Silosu (çanta +%15/sv, kamyon kasası +5/sv), Kalite Kontrol Hattı
  (her çöpe %3.5/sv PREMIUM x3 şansı), Güneş Paneli Tarlası (pasif gelir + otonom kamyon hızı +%10/sv).
- **Kamyon Atölyesi** (Ekipman sekmesi): 6 boya (gökkuşağı dahil), 5 korna, 6 egzoz efekti. Prestijde kaybolmaz.
- **Trafik & parkur**: her bölgede bir yatay ve bir dikey yol, önünde oyuncu görünce fren yapıp korna çalan arabalar.
  Arabaya çarparsan çantandaki çöplerin ~%15'i etrafa saçılır. Mavi turbo pedleri 2.5 sn hız verir; turuncu koni slalomları.
- **Görevler**: sol üstte süreli hedefler (tür topla, X çöp topla, combo, tek satışta $, nadir çöp, drift, turbo).
  Ödül = tahmini emek × ortalama çöp değeri × 2.5. ↻ ile görev değiştirilebilir (10 sn bekleme).
- **Gün / gece & hava durumu**: bir gün 5 dakika. Gece ekran kararır, kamyon farları, istasyon ve tesis ışıkları aydınlatır;
  gece nadir çöp x2.5 daha sık ve tüm çöpler %25 daha değerli. Yağmurda yol tutuşu düşer (kolay drift), çöpler %50 daha hızlı doğar;
  fırtınada şimşek çakar ve gök gürler.
- **Barakadan villaya**: oyuna barakada uyanarak başlarsın. 🏢 Emlak Ofisi'nden (istasyonun güneydoğusu, kapıda F) Küçük Ev ($1.5K) → Müstakil Ev ($25K) → Villa ($500K) alınır;
  her ev daha uzun/güçlü Dinç bonusu verir, Küçük Ev'den itibaren mutfakta kahve var. Ev prestijde kaybolmaz. Evlerin içinde tavan var (1. şahısta görünür).
- **Market** (istasyonun batısı): ekipman, yükseltme, kozmetik ve ev yalnızca burada satın alınır (kapıda F). Panel her yerden açılıp göz atılabilir.
- **Giyim** (Market): Güneş Şapkası / Kafa Lambası, Yağmurluk / Termal Mont, İş Eldiveni, Koşu Ayakkabısı / Su Geçirmez Bot, Büyük Sırt Çantası.
  Yağmurda yağmurluksuz yürürsen %15 yavaşlar ve 1.6x hızlı yorulursun. Kıyafetler karakterin üstünde görünür ve prestijde kaybolmaz.
- **Evin & enerji**: yürüdükçe ve sürdükçe enerji azalır (gece daha hızlı). %30'un altında yavaşlarsın.
  Evine gir (mini haritada 🏠, kapıda **F**): yatakta uyursan sabah 07:00 olur, enerji dolar, uyurken robotların
  kazandığı para eklenir ve evine göre 1–5 dk **Dinç** olursun (çöpler +%10…+%30 değerli, +%8 hız). Mutfakta kahve: +35 enerji.
- **Rozetler**: 28 başarım (toplama, combo, nadir çöp, ekipman, tesis, görev, gece, yağmurda drift, servet...). Her rozet kalıcı +%3 kazanç, prestijde kaybolmaz.
- **Yükseltmeler**: Yarıçap, Hız, Kapasite, Güç, Doğma Hızı, Değer Çarpanı.
- **Otomasyon**: Temizlik robotları, robot verimliliği, otomatik satış, çevrimdışı kazanç (en fazla 2 saat, %50).
- **Combo**: 1.8 sn içinde art arda toplama → x2 (15), x3 (40), x5 (80).
- **Bölgeler**: Park (x1) → Sahil (x3) → Hurdalık (x9) → Organize Sanayi Bölgesi (x25).
- **Prestij**: Organize Sanayi açıldıktan sonra sıfırla, `floor(sqrt(tur kazancı / 200K))` Yeşil Puan kazan; her puan +%25 kalıcı gelir.
- **Nadir çöpler**: Elektronik Atık (parlar) ve Altın Çöp (25 sn sonra kaybolur).

Dengeyi değiştirmek için genellikle sadece `js/config.js` (ve `computeStats` içinde `js/game.js`) yeterli.

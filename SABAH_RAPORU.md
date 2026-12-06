# SABAH RAPORU — DashNote+ v2

## Ne yapıldı
Eski, kararsız DashNote+ yerine sıfırdan yazılmış yerel-öncelikli (local-first) kişisel iş / not / yapışkan not sistemi.

| Alan | Durum |
|---|---|
| Projeler + görevler | Liste ve Kanban görünümü, durum/öncelik/tarih/etiket, hızlı ekleme (`!high`, `#etiket`, tarih), çekmece ile detay |
| Markdown notlar | Canlı önizleme, klasörler, projeye bağlama, şablonlar (toplantı, teknik doküman, proje) |
| Yapışkan notlar | Renk, sabitleme, göreve çevirme; Electron'da her biri ayrı, çerçevesiz, her zaman üstte pencere |
| Entegrasyonlar (varsayılan KAPALI) | Azure DevOps PBI/Task eşitleme (kendi PAT'in), ICS içe aktarma + toplantı şablonu |
| Genel | Koyu/Açık/Sistem tema, TR/EN anında geçiş, `Ctrl+K` komut paleti, genel arama, çöp kutusu (geri alma), JSON/Markdown dışa/içe aktarma |

**Neden bu teknoloji?** Saf JS (klasik script) + küçük Electron kabuğu. Kurulum ve yönetici hakkı gerekmez; `file://` üzerinden de açılır; framework olmadığı için sürümler arası kırılma yok. Ayrıntı: `ANALYSIS.md`.

## İş bilgisayarına taşıma
1. `dist/DashNote+-2.0.0-win-x64-portable.zip` dosyasını taşı ve aç (içinde kişisel veri yok).
2. `DashNote+.exe` çalıştır. Verin exe'nin yanındaki `data\dashnote.json` dosyasında; saatlik yedek otomatik.
3. Veriyi taşımak için: eski PC'de Ayarlar → Dışa aktar (JSON), yeni PC'de Ayarlar → İçe aktar (birleştir veya değiştir). ADO PAT dışa aktarımda **asla** yer almaz.
4. Exe'siz kullanım: `app\index.html` dosyasını tarayıcıda aç (veri tarayıcı localStorage'ında tutulur).

Kısayollar: `Ctrl+Alt+N` (her yerden yeni yapışkan not), `Ctrl+K` (komut paleti).

## Entegrasyonları açma
- **Azure DevOps:** Ayarlar → Azure DevOps → organizasyon, proje, kendi PAT'ini gir → Etkinleştir. PAT yalnızca bu bilgisayarda saklanır, dışa aktarılmaz. Kurum ağı dışarıya kapalıysa bağlantı hata gösterir; yerel çalışma etkilenmez.
- **Takvim (ICS):** Ayarlar → Takvim → ICS URL'si ya da metni yapıştır. Toplantı şablonu not menüsünden eklenir.

## Testler (kanıt)
- Tek komut: `npm test` → ESLint + birim + e2e + Electron.
- Birim: `npm run test:unit` → **32/32 yeşil** (ReDoS testi dahil)
- Uçtan uca (Playwright, gerçek arayüz): `npm run test:e2e` → **29/29 yeşil**
- Electron (IPC, CSP, `app://` yol aşımı denemeleri): `npm run test:electron` → **9/9 yeşil**
- Paketlenmiş exe: `npm run pack` sonra `npm run test:exe` → **4/4 yeşil** (asar'dan açılış, RunAsNode/NODE_OPTIONS kapalı, değiştirilmiş asar reddediliyor)

## Güvenlik ve performans turu
**Taramalar**
| Tarama | Sonuç |
|---|---|
| ESLint (recommended + Mozilla `no-unsanitized` + `eslint-plugin-security`) | 0 hata, 0 uyarı (`npm run lint`) |
| `npm audit` (yalnız çalışma + tümü) | 0 açık; çalışma zamanı bağımlılığı yok |
| Electronegativity | Çalıştırılmadı: `npx -y` ile dışarıdan paket indirip çalıştırma izni verilmedi. İstersen elle: `npx @doyensec/electronegativity -i electron` |

**Güvenlik değişiklikleri**
- Uygulama artık `file://` yerine `app://dashnote` özel protokolünden açılıyor. Yol aşımı engelli, yalnızca .html/.js/.css ve GET kabul ediliyor, `nosniff` ve `frame-ancestors 'none'` başlıkları ekleniyor.
- Electron sigortaları: RunAsNode, NODE_OPTIONS, `--inspect` ve file:// ek yetkileri kapalı. Çerez şifreleme, ASAR bütünlük kontrolü ve yalnız-asar'dan-yükleme açık. Değiştirilmiş `app.asar` ile exe açılmıyor (test var).
- Markdown'da DoS açıkları kapatıldı. Kötü niyetli 50 bin karakterlik bir not eskiden arayüzü **52 saniyeye kadar** donduruyordu, derin `>` alıntılar ise yığın taşmasıyla çöküyordu. Artık hepsi doğrusal sürede işleniyor, alıntı derinliği 16 ile sınırlı ve bunlar birim testiyle korunuyor.
- Kullanıcı içeriğinin HTML'e girdiği tek bir nokta var: `DN.md.paint()`. Bu fonksiyon yalnızca kaçışlanmış çıktıyı yazıyor.
- Önceden olanlar korundu: IPC gönderen doğrulaması, PAT'in Windows DPAPI ile şifreli saklanması, ağ köprüsünün yalnız https kabul etmesi, gezinti/pencere açma kilidi ve izinlerin reddi.

**Bilinmesi gerekenler**
- PAT DPAPI ile bu kullanıcı ve bu bilgisayara bağlı. Klasör başka bir PC'ye kopyalanırsa PAT'i yeniden girmek gerekir.
- Tarayıcı modunda (`index.html` doğrudan açılınca) localStorage şifreli değil. Kurum içinde exe kullanılmalı.
- Ağ köprüsü yalnız https kabul ediyor. Şirket içi Azure DevOps Server düz http ile yayınlanıyorsa bağlanılamaz.
- Köken değiştiği için kayıtlı tema tercihi bir kez sıfırlanabilir; veri etkilenmez.
- Sigortalar Playwright'ın exe'ye bağlanmasını engelliyor, bu yüzden exe testi süreç başlatarak yapılıyor.
- Atlanan iş: render birleştirme (microtask). Mevcut render akışını bozma riski yüksek görüldü.

**Performans** (2000 görev + 500 not, 1,5 MB veri)
| Ölçüm | Önce | Sonra |
|---|---|---|
| Açılış (medyan) | 447 ms | 444 ms |
| Görev listesi çizimi | 122,7 ms | 25,6 ms |
| Kanban | 132,7 ms | 26,4 ms |
| Notlar | 89,0 ms | 22,4 ms |
| Tek güncelleme | 143,6 ms | 24,8 ms |
| DOM düğümü | 12.306 | 2.438 |
| Diske yazma (flush) | 2.290 ms | 363 ms |
| Boşta bellek | 345 MB | 345 MB |
| Yük altında bellek | 728 MB | 532 MB |

"Sonra" ölçümü kaynak modunda alındı, çünkü sigortalar otomasyonun exe'ye bağlanmasını engelliyor.

## Yumuşak animasyonlar
Ayarlar → Genel → **Animasyonlar** anahtarıyla kapatılır (varsayılan açık). İşletim sisteminde "hareketi azalt" açıksa ayardan bağımsız olarak kapalıdır.
- Ekran değişince içerik 180 ms'de hafifçe belirir. Normal güncellemelerde (görev işaretleme vb.) animasyon tekrar oynamaz.
- Pencere, komut paleti ve menüler yumuşak açılır; kenar çubuğu ve menü öğelerinde hover geçişi var.
- Yalnızca `opacity` ve `transform` kullanılıyor, yani yerleşim yeniden hesaplanmıyor. Kapalıyken tüm `animation`/`transition` sıfırlanıyor (yapışkan pencereler dahil).
- Ölçüm, aynı veriyle (2000 görev + 500 not) açık ve kapalı karşılaştırması:

| Ölçüm | Kapalı | Açık |
|---|---|---|
| Görev listesi | 25,6 ms | 26,6 ms |
| Kanban | 29,9 ms | 28,9 ms |
| Notlar | 23,9 ms | 24,5 ms |
| Yük altında bellek | 581 MB | 531 MB |

Farklar ölçüm gürültüsü içinde; iki yönde de değişiyor.

## QA'nın yakaladığı ve düzelttiğim hatalar
Bağımsız bir alt ajan ayrı QA turu yaptı; hepsi düzeltildi, çoğuna regresyon testi eklendi:
- Bozuk/eksik alanlı içe aktarılan veri (`due`, başlık, etiket tipleri) uygulamayı bozabiliyordu → `migrate` sıkılaştırıldı.
- İçe aktarmada `__proto__` benzeri kimlikler birleştirmeyi bozabiliyordu → `Object.create(null)`.
- Markdown: yatay çizgi (`---`) ve URL sonundaki `)`/noktalama hatalı işleniyordu.
- Boş görev başlığı kaydedilebiliyordu; etiket büyük/küçük harf yinelemesi.
- Dar ekranda (375px) görev satırı taşıyor/kırpılıyordu; arama kutusu metni taşıyordu.

## Temalar (skin)
Ayarlar → Genel → Tema'dan seçilir; Görünüm (Sistem/Açık/Koyu) ayrı bir eksendir. Her temanın açık ve koyu hali var. Liquid glass'ta bulanıklık yalnızca büyük yüzeylerde (kenar çubuğu, listeler, ayar kartları, pencereler) kullanılır, arka plan statiktir (animasyonlu blur yok). Ayrı performans ölçümü yapılmadı; blur kullanımı Aurora'dan daha fazla değil. Komut paleti: "Temayı değiştir".

| Tema | Karakter |
|---|---|
| Classic | Sade ve nötr (önceki görünüm) |
| Aurora | Cam efektli paneller, mor-mavi gradyan zemin |
| Ink | Editoryal siyah-beyaz, serif başlıklar, keskin köşeler |
| Forest | Sıcak kâğıt tonu, koyu yeşil kenar çubuğu |
| Liquid glass (Sıvı cam) | Su rengi saydam cam: aqua-mor bulanık zemin, parlak kenar ışıması, yuvarlak hap biçimli düğmeler |

Stiller `app/css/skins.css`, seçim `settings.skin` (geçersiz değer `classic`'e düşer).

## Bu turda düzeltilenler
- **Veri kaybı:** `migrate` içindeki regex hatası görevlerin `due`/`dueTime` alanlarını siliyordu → düzeltildi, regresyon testi var.
- Hızlı ekleme: `yarın`, `bugün`, `haftaya`, `tomorrow`, `next week`, `YYYY-MM-DD` tarihi anlıyor; yalnızca `!yüksek` yazılırsa görev oluşmuyor; "Ekle" düğmesi çubuğun içinde.
- Öncelik etiketi artık metin ("High"); kenar çubuğunda yinelenen "Tümü" etiketi giderildi; örnek yapışkan not metni güncellendi; segment düğmesi ikon hizası düzeltildi.

## Tutarlılık ve responsive turu
Sekiz boyut (320–1920px) × 4 tema × açık/koyu × 8 ekran durumunda otomatik denetim koşuldu: taşma, metin taşması, dokunma hedefi, kontrast, adsız kontrol. **167 → 0** sorun.
- Dokunmatik/dar ekranda tüm kontroller en az 32px (renk noktası 28px) hedef alanına sahip; anahtar (switch) büyüdü.
- Notlar 960px altında tek panel (768px'de editör ~120px'e eziliyordu).
- Kontrast: soluk metin, Ink koyu tehlike düğmesi, Forest kenar çubuğu, yapışkan alt bilgi düzeltildi.
- Çok uzun kesintisiz metin, kanban onay kutusu, sekme çipleri artık taşmıyor.
- Yeni e2e testleri: uzun metin taşması (320/375/768/1280), dokunma hedefi (375), notlarda tek panel (768).

## Bilinen küçük eksikler
- Markdown tablo hücresinde backtick içinde `|` hücreyi bölüyor.
- QA'nın kapsamadığı: şablon menüsü, klasör CRUD, çok büyük dosya içe aktarma, localStorage kotası, odak tuzakları.

## GitHub
Projede uzak depo (remote) yok; bu yüzden PR/issue yazılamadı. Bu rapor ve yerel git geçmişi tek kayıt. Dal: `feat/security-performance`.

## Bulut yedeği (Google Drive / OneDrive) — isteğe bağlı
- Varsayılan kapalı; yerel mod aynen çalışır. Ayarlar > Bulut yedeği (yalnızca masaüstü).
- Kendi OAuth Client ID'n (Google için secret da) DPAPI ile şifreli saklanır; token'lar ana süreçte kalır, arayüze/dışa aktarmaya çıkmaz. ADO PAT'ı yüklenmez.
- Yalnızca uygulamaya özel klasör (Drive appDataFolder / OneDrive approot). Veri değiştiyse 15 dk'da bir `dashnote-latest.json`, günlük kopya (7 gün). Geri yükleme önce yerel güvenlik kopyası alır.
- Test: lint, unit 32, e2e 29, electron 11 yeşil. Gerçek giriş test EDİLMEDİ (Client ID gerekli). Bağlantıyı kesmek token'ı sağlayıcıda iptal etmez.
- Sonraki: Google Calendar / Outlook takvim içe aktarımı (ek kapsam ve yeniden onay gerekir).

## v3 Faz A (yapışkan + başlangıç düzeltmeleri)
- Yapışkan pencerede renk anında değişiyor (sınıf yeniden uygulanıyor).
- Raptiye = gerçek "her zaman üstte" (IPC `dn:win`); küçült ve kapat (not silinmez) eklendi, sil ayrı.
- Uygulama son açık görünümde (`dn.route`) açılıyor; Kanban/Liste tercihi zaten kayıtlı.
- Görev çekmecesi boş alana tıklayınca kapanıyor; "Yeni görev" düğmesi + Ctrl+N boş görevle çekmeceyi açıyor (başlıksız kalırsa silinir).
- Testler: lint 0 hata, unit 32, e2e 31, electron 11.

## v3 Faz B — WYSIWYG zengin metin editörü
- `DN.rte` (app/js/rte.js): Notlar, görev ayrıntısı ve yapışkan notlarda markdown yerine Word/OneNote tarzı düzenleme (B/I/U/S, başlık, liste, yapılacaklar, tablo, görsel yapıştırma/sürükleme, bağlantı, renk/vurgu, Word kısayolları).
- Kaynak: temizlenmiş HTML (`html`); markdown aynası `body`/`text` alanında kalır (dışa aktarma, arama, eski kod yolları). Eski notlar ilk düzenlemeye kadar dokunulmadan kalır.
- Görseller: sıkıştırılır (en çok 1600px, webp), içeriğe göre bir kez `media` koleksiyonunda base64 olarak tutulur; HTML yalnızca `data-mid` taşır. Kullanılmayanlar açılıştan 8 sn sonra temizlenir.
- Bilinen ödünleşim: `media` kaydında koleksiyon IPC'den bütün geçer; yapışkan pencereler tüm görselleri alır.
- Editör içinde Ctrl+K = bağlantı (komut paleti yerine).
- Testler: lint 0 hata, unit 32, e2e 33, electron 11, test:exe 4 (hepsi geçti).

## v3 Faz C — Yapışkan ↔ Not
- Yapışkan notta "Nota dönüştür" (zengin içerik korunur, yapışkan çöpe gider, Geri al var) ve "Çoğalt".
- Notta "Yapışkan nota gönder" ve "Çoğalt" (⋯ menüsü).
- Testler: lint 0 hata, unit 32, e2e 34, electron 11.

## v3 Faz D + E — simge, üst çubuk, temalar (6 Aralık)
- Yeni uygulama simgesi, temaya uyan üst çubuk (Windows düğmeleri korunur), 10 tema (yeni: Not Defteri, Mor, Grafit, Sepya, Yüksek Karşıtlık).
- **Ciddi hata düzeltildi:** resim temizleyici, kullanılan resimleri de açılıştan sonra siliyordu (Faz B'den beri). Verinde kayıtlı resim yoktu, kayıp yok. Eski exe kullanılmamalı.
- Diğer düzeltmeler: açık yapışkan notta renk, klavye kısayolunda imleç, tablo ekleme, paketlemenin veri klasörünü silmesi.
- Kanıt: unit 33/33, electron 14/14, e2e 34/34, paket testi 4/4. Yeni exe: `dist\DashNote+-win32-x64`. Veri aynen duruyor (yedek: `dist\data-backup-20261206`).
- Görevden yapışkan nota aktarma sonradan eklendi.

## v3 Faz F — görev süreleri ve raporlar
- Görev "Devam ediyor" iken süre sayılır (takvim süresi); duraklatılabilir, başlangıç/bitiş elle düzeltilebilir.
- Raporlar ekranı: biten/açılan görev, harcanan süre, proje ve etiket kırılımı, CSV ve yazdır/PDF.

## v3 Faz G — ek özellikler ve paket
- Ctrl+Z / Ctrl+Y (yazı alanı dışında): durum, sıra, öncelik, silme, taşıma, yeni öğe. Kalıcı silme ve içe aktarma geri alınamaz.
- Not menüsünde Yazdır / PDF.
- Yazım denetimi ve sağ tık menüsü. Denetim varsayılan kapalı: açınca sözlük Google sunucusundan iner. Açık hali test edilmedi (ağ gerektirir).
- Taşınabilir zip. Exe klasörü yazılamazsa veri %APPDATA%/DashNote+/data altına gider.
- Kurulum: dist/DashNote+-2.0.0-setup.exe (kullanıcıya özel, yönetici izni istemez, imzasız). Veri %APPDATA%/DashNote+/data altında; kaldırınca silinmez. Kurulum adımı bu bilgisayarda çalıştırılıp denenmedi.
- Derleme araçlarında (electron-builder bağımlılıkları) npm audit 12 uyarı veriyor (1 yüksek); uygulamanın içine girmiyor (npm audit --omit=dev: 0).
- Kanıt: unit 40/40, e2e 39/39, electron 15/15, paket testi 4/4.

## Süre sayma ayarları
- Ayarlar > Süre sayma: "Sadece mesai saatlerinde say" (gün ve saat; varsayılan Pt-Cu 09:00-18:00) ve "Sadece uygulama açıkken say". İkisi de kapalı gelir; kapalıyken süre eskisi gibi hep sayılır.
- Yeni ayar bundan sonraki süreye uygulanır. Elle girilen başlangıç/bitiş aynen sayılır. Resmî tatil bilgisi yok.
- "Uygulama açıkken": ana pencere kapanınca, uykuda ve kilit ekranında durur. Kilit algılama yalnızca masaüstü uygulamasında. Beklenmedik kapanmada en fazla son 1 dakika kaybolur.
- Kilit testi olay taklidiyle yapıldı; gerçek kilit ve uyku bu bilgisayarda denenmedi.
- Kanıt: unit 47/47, e2e 40/40, electron 16/16, paket testi geçti, lint 0 hata.

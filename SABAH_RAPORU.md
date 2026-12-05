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
1. `dist\DashNote+-win32-x64` klasörünün tamamını kopyala (USB / paylaşım).
2. `DashNote+.exe` çalıştır. Verin exe'nin yanındaki `data\dashnote.json` dosyasında; saatlik yedek otomatik.
3. Veriyi taşımak için: eski PC'de Ayarlar → Dışa aktar (JSON), yeni PC'de Ayarlar → İçe aktar (birleştir veya değiştir). ADO PAT dışa aktarımda **asla** yer almaz.
4. Exe'siz kullanım: `app\index.html` dosyasını tarayıcıda aç (veri tarayıcı localStorage'ında tutulur).

Kısayollar: `Ctrl+Alt+N` (her yerden yeni yapışkan not), `Ctrl+K` (komut paleti).

## Entegrasyonları açma
- **Azure DevOps:** Ayarlar → Azure DevOps → organizasyon, proje, kendi PAT'ini gir → Etkinleştir. PAT yalnızca bu bilgisayarda saklanır, dışa aktarılmaz. Kurum ağı dışarıya kapalıysa bağlantı hata gösterir; yerel çalışma etkilenmez.
- **Takvim (ICS):** Ayarlar → Takvim → ICS URL'si ya da metni yapıştır. Toplantı şablonu not menüsünden eklenir.

## Testler (kanıt)
- Birim: `npm run test:unit` → **29/29 yeşil**
- Uçtan uca (Playwright, gerçek arayüz): `npm run test:e2e` → **28/28 yeşil**
- Paketlenmiş exe: Electron modunda açıldı, `data\dashnote.json`'a yazdı, sayfa hatası yok.

## QA'nın yakaladığı ve düzelttiğim hatalar
Bağımsız bir alt ajan ayrı QA turu yaptı; hepsi düzeltildi, çoğuna regresyon testi eklendi:
- Bozuk/eksik alanlı içe aktarılan veri (`due`, başlık, etiket tipleri) uygulamayı bozabiliyordu → `migrate` sıkılaştırıldı.
- İçe aktarmada `__proto__` benzeri kimlikler birleştirmeyi bozabiliyordu → `Object.create(null)`.
- Markdown: yatay çizgi (`---`) ve URL sonundaki `)`/noktalama hatalı işleniyordu.
- Boş görev başlığı kaydedilebiliyordu; etiket büyük/küçük harf yinelemesi.
- Dar ekranda (375px) görev satırı taşıyor/kırpılıyordu; arama kutusu metni taşıyordu.

## Temalar (skin)
Ayarlar → Genel → Tema'dan seçilir; Görünüm (Sistem/Açık/Koyu) ayrı bir eksendir. Her temanın açık ve koyu hali var. Komut paleti: "Temayı değiştir".

| Tema | Karakter |
|---|---|
| Classic | Sade ve nötr (önceki görünüm) |
| Aurora | Cam efektli paneller, mor-mavi gradyan zemin |
| Ink | Editoryal siyah-beyaz, serif başlıklar, keskin köşeler |
| Forest | Sıcak kâğıt tonu, koyu yeşil kenar çubuğu |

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
Projede uzak depo (remote) yok; bu yüzden PR/issue yazılamadı. Bu rapor ve yerel git geçmişi tek kayıt. Dal: `feat/dashnote-v2`.

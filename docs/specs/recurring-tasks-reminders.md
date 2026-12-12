# Tekrarlayan görevler ve hatırlatmalar (spec)

Onaylı maket: artifact `5d36617c-19ff-4c85-a778-32e04caf3bf3` (https://claude.ai/artifact/CWbYLY4QAQ7G8i8ze2nEAW). Kararlar 10 Ara 2026'da onaylandı: (1) tamamlanınca geçmiş kopyası kalır, görev ileri taşınır; (2) pencere kapanınca tepside çalışır; (3) kontrol listesi her tekrarda sıfırlanır.

## Amaç
Faturayı, toplantıyı, bitki sulamayı her seferinde yeniden yazmak zorunda kalmayan masaüstü kullanıcısı, görevi bir kez tekrarlı kurup saati gelince Windows bildirimi alsın.

## Kabul ölçütleri
1. Görev çekmecesinde "Son tarih"in altında "Tekrar" ve "Hatırlatma" alanları var. Tekrar seçenekleri görevin tarihinden adlanır: Yok, Her gün, Hafta içi her gün (Pzt–Cum), Her hafta · Cuma, Her ay · 11'inde, Her yıl · 11 Aralık, Özel…
2. Tarihsiz göreve tekrar seçilince tarih ilk tekrara (bugün ya da kurala uyan ilk gün) ayarlanır.
3. Tekrar ipucu "Sonraki: Cuma 18 Ara" ya da "Tek seferlik" yazar. Hatırlatma ipucu "Bildirim: Yarın 14:30" ya da "Bildirim gelmez" yazar.
4. Hatırlatma seçenekleri: Yok, Zamanında (15:00), 10 dk önce, 30 dk önce, 1 saat önce, 1 gün önce, Özel tarih ve saat…
5. Satırdaki tarih çipinde tekrar ve zil simgeleri görünür (aria-label "Tekrarlanır", "Hatırlatma var").
6. Hızlı ekleme "her gün", "hafta içi", "her hafta", "her cuma", "her ay", "her ayın 20'si", "her yıl", "2 haftada bir" ifadelerini tekrara çevirir; önizlemede vurgu renginde, tekrar simgeli çip ("Her ayın 20'si") tarih çipinin ("20 Ara") yanında görünür.
7. Özel tekrar penceresi: "Her" + −/+ ile n, birim (gün/hafta/ay/yıl); haftada "Günler" (Pzt…Paz); ayda "Ayın 11'i" / "Ayın 2. cuması"; "Bitiş": Hiç bitmesin / Şu tarihte; "Sonraki tarih neye göre": Planlanan tarihe göre / Tamamladığım güne göre (ipuçlarıyla); canlı özet ("2 haftada bir, Pazartesi ve Cuma · 31 Mart 2027'ye kadar", "Sonraki: …"). Vazgeç / Kaydet.
8. Tarih hesabı doğru: ay sonu (31 → 28/29 Şubat, sonraki ay yine 31), artık yıl (29 Şubat → yıllıkta 28 Şubat, artık yılda 29), ayın n. haftanın günü ve son haftanın günü, "2 haftada bir Pzt+Cum", tamamlama gününe göre, bitiş tarihi.
9. Tekrarlı görevi tamamlamak: Tamamlanan listesine "Bugün · 11 Ara için" yazan tamamlanmış bir kopya düşer ve raporlarda sayılır; görev sonraki tarihe geçer; kontrol listesi işaretleri temizlenir; toast "Tamamlandı · Sonraki: Cuma 18 Ara" + "Geri al" (geri al hepsini geri çevirir).
10. Bitiş tarihini geçen tekrarda tamamlama normal tamamlamadır (kopya yok, görev biter).
11. Sağ tık menüsü (tekrarlı görev): Tamamla (Boşluk); "Bu seferlik atla" (alt etiket "19 Ara'ya geçer", tamamlanmış sayılmaz); "Tekrarı kaldır"; ayraç; "Çöp kutusuna taşı" (Del).
12. Silme onay sormaz: toast "Silindi, artık tekrarlamaz" + "Geri al". Çöpten geri yükleme seriyi sürdürür; tamamlanan kopyalar kalır.
13. Hatırlatma zamanı gelince bildirim çıkar: başlık görev adı, gövde "15:00'te, 30 dk sonra · İş". Masaüstünde eylemler: Ertele (10 dakika / 1 saat / Yarın 09:00) ve Tamamla. Ertele son tarihi değiştirmez. Bildirime tıklamak uygulamayı öne getirir ve o görevin çekmecesini açar. Tamamla uygulamayı açmadan tamamlar, tekrarlıysa ileri taşır.
14. Uygulama kapalıyken kaçan hatırlatmalar sonraki açılışta tek toast olarak çıkar: "N hatırlatma kaçırıldı" + "Göster"; Göster, Bugün görünümünü kaçanlar en üstte olacak şekilde açar.
15. Tarayıcı sürümü ilk hatırlatmada izin ister, düğmesiz bildirim gösterir; tıklamak sekmeyi öne getirir ve çekmeceyi açar.
16. Ayarlar › Hatırlatmalar kartı ("Yeni" rozeti): Masaüstü bildirimleri (açık), Yeni görevlerde varsayılan (Yok), Saatsiz görevler için saat (09:00), Bildirim sesi (açık); "ARKA PLANDA": Pencereyi kapatınca tepside çalışsın (açık; açık/kapalı ipucu değişir), Windows açılınca başlat (kapalı); "Deneme bildirimi gönder" düğmesi ve gönderildi ipucu. Bildirimler kapalıyken hiçbir hatırlatma gelmez, görev seçimleri korunur.
17. Tepsi simgesi: DashNote+'ı aç (kalın), Hızlı görev ekle, Yeni yapışkan not (Ctrl+Alt+N), ayraç, Bildirimleri 1 saat sustur, durum satırı "Bugün N görev · sıradaki HH:MM", ayraç, Çık. Sol tık pencereyi açar. Tepsi ayarı açıkken pencereyi kapatmak uygulamayı kapatmaz.
18. Tüm yeni metinler tr ve en sözlüklerinde var.

## Ekranlar ve durumlar
Görsel hedef: onaylı maket (yukarıdaki artifact). Ayrı PNG yok; görsel kontrol maketteki panolarla yapılır.
- **Görev çekmecesi**: normal (tekrar/hatırlatma seçili, ipuçları), boş (Yok / "Tek seferlik", "Bildirim gelmez"), saatsiz görev ("Zamanında (09:00)" ayar saatinden), tarihsiz görev (hatırlatma "Özel tarih ve saat…" dışında pasif ipucu "Önce tarih seç").
- **Görev satırı**: tarih çipinde simgeler; tekrar yoksa değişiklik yok.
- **Hızlı ekleme önizlemesi**: tekrar çipi, tarih çipi, proje çipi.
- **Özel tekrar penceresi**: gün/hafta/ay/yıl hâlleri, bitiş tarihli hâl, tamamlama gününe göre hâl. Hata: hafta biriminde hiç gün seçili değilse Kaydet pasif.
- **Sağ tık menüsü**: tekrarlı ve tekrarsız görev.
- **Toast'lar**: tamamlandı/sonraki, silindi, kaçırılan hatırlatmalar.
- **Ayarlar › Hatırlatmalar**: normal; tarayıcıda tepsi ve başlangıç satırları gizli; izin reddedildiyse deneme düğmesinin ipucu "Tarayıcı bildirim iznini engelledi".
- **Bildirim ve tepsi menüsü**: Windows'un kendi arayüzü.

## Veri ve yetki
Sunucu ve RLS yok: veri yerel (`dashnote.json` / localStorage). Görev nesnesine eklenen alanlar (`migrate()` normalleştirir, eski veri bozulmaz):
- `repeat`: `null` ya da `{every:n≥1, unit:'day'|'week'|'month'|'year', days:[0-6] (hafta), monthMode:'date'|'nth' (ay), until:'YYYY-MM-DD'|'', basis:'due'|'done'}`. Ay modunda gün ve hafta sırası görevin tarihinden okunur (son hafta → -1).
- `remind`: `null`, dakika cinsinden öncelik (`0, 10, 30, 60, 1440` ya da başka bir sayı) ya da tarihsiz/özel için `'YYYY-MM-DDTHH:MM'`.
- `snoozeUntil`: ms cinsinden zaman ya da `null`; tarih değişince ve seri ilerleyince silinir.
- `remindedAt`: son ateşlenen hatırlatma anahtarı (`'YYYY-MM-DDTHH:MM'`); aynı hatırlatmanın iki kez gelmesini ve kaçanları tespit eder.
- Tamamlanmış kopya: yeni görev, `status:'done'`, `repeat:null`, `seriesOf:<asıl id>`, `occurrence:'YYYY-MM-DD'`.
- Ayarlar `state.settings.remind`: `{on:true, def:null, time:'09:00', sound:true, tray:true, autostart:false, muteUntil:0}` (`muteUntil` ms; Electron ana süreci tepsi ve başlangıç ayarını buradan, `dn:save` ile okur).
- Electron IPC: `dn:notify` (göster), `dn:notifyAction` (tıklama/ertele/tamamla), `dn:trayState` (tepsi menüsü metinleri, durum satırı, sessiz), `dn:trayAction` (hızlı ekle, sustur), `dn:newSticky`. `contextIsolation` korunur, preload yalnızca bu dar API'yi açar.

## Dosyalar
- Yeni `app/js/recur.js`: saf tarih hesabı (`next`, `firstOnOrAfter`, `label`, `summary`, `parseRepeat`), vm testine yüklenebilir.
- `app/js/store.js`: migrate alanları, ayar varsayılanları, `completeOccurrence`, `skipOccurrence`.
- `app/js/util.js`: `parseQuick` tekrar ifadeleri.
- `app/js/view-tasks.js`: çekmece alanları, satır simgeleri, hızlı ekleme çipi, Özel tekrar penceresi, menü, toast'lar.
- Yeni `app/js/remind.js`: zamanlayıcı (30 sn), kaçanlar, Electron/tarayıcı bildirim köprüsü.
- `app/js/view-misc.js`: Hatırlatmalar kartı.
- `app/js/i18n.js`: tr/en metinler. `app/js/app.js`: zamanlayıcıyı başlatma, bildirim tıklamasıyla çekmece açma.
- `app/css/app.css`: çip simgeleri, pencere, kart.
- `app/index.html`: yeni betikler.
- `electron/main.js`: Notification (eylemler, `handleActivation`), Tray, pencereyi gizleme, `setLoginItemSettings`. `electron/preload.js`: dar API.
- `tests/unit.test.js`: recur ve parseQuick testleri. `tests/e2e.js`: çekmece, tamamlama, menü akışı.

## Kapsam dışı
- Mobil, bulut eşitleme ile hatırlatma, e-posta bildirimi.
- Saat dilimi değişikliği yönetimi (yerel saat kullanılır).
- Not ve yapışkanlar için hatırlatma.
- "Her ayın son iş günü" gibi iş günü kuralları; ICS RRULE içe/dışa aktarımı.

## Doğrulama
- `npx eslint .`
- `node tests/unit.test.js` (recur: ay sonu, artık yıl, n. ve son haftanın günü, 2 haftada bir Pzt+Cum, tamamlama gününe göre, atlama, bitiş; parseQuick tekrar ifadeleri; tamamlama kopyası ve kontrol listesi sıfırlama).
- `node tests/e2e.js` (etkilenen akışlar: görev çekmecesi, hızlı ekleme, görev menüsü, ayarlar).
- `node tests/electron.js` (tepsi ve pencere kapatma değiştiği için).
- Görsel kontrol: playwright-core + msedge ile çekmece, hızlı ekleme, Özel tekrar, menü, ayarlar kartı ekran görüntüleri maketle karşılaştırılır.

## Görevler
1. `recur.js` motoru ve birim testleri; `store.js` alanları, migrate, tamamlama/atlama (önce, diğerleri buna dayanır).
2. Çekmece alanları, satır simgeleri, Özel tekrar penceresi, sağ tık menüsü, toast'lar (paralel).
3. Hızlı ekleme ayrıştırma ve önizleme çipi (paralel).
4. `remind.js` zamanlayıcı, kaçan hatırlatmalar, tarayıcı bildirimi (paralel).
5. Electron: Notification eylemleri, Tray, kapatınca tepsi, Windows'la başlat (paralel).
6. Ayarlar › Hatırlatmalar kartı ve i18n (paralel).
7. Görsel kontrol, testler, inceleme, commit.

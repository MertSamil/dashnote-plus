# DashNote+

Görevler, notlar ve yapışkan notlar için yerel öncelikli bir Windows masaüstü uygulaması. Hesap yok, bulut yok, yönetici hakkı gerekmez. Verileriniz yalnızca kendi bilgisayarınızda durur.

## Neler var

- **Bugün**: günün görevleri ve gecikenler tek bakışta.
- **Görevler**: liste ve pano (kanban), öncelik, bitiş tarihi, etiket, tekrarlayan görevler ve hatırlatmalar.
- **Notlar**: zengin metin editörü, klasörler, görev bağlantıları.
- **Yapışkanlar**: masaüstünde her zaman üstte duran renkli notlar.
- **Hızlı yakalama**: `Alt+Space` ile her yerden görev ya da not ekleyin. `Ctrl+Alt+N` yeni yapışkan açar, `Ctrl+K` komut paletini açar.
- Açık ve koyu tema, sistem tepsisi, Windows ile başlama.

## Kurulum

[Sürümler](../../releases/latest) sayfasından birini indirin:

| Dosya | Ne zaman |
|---|---|
| `DashNote+-X.Y.Z-setup.exe` | Önerilen. Kullanıcı başına kurar, yönetici hakkı istemez. Veriler `%APPDATA%\DashNote+\data` altında durur, güncelleme ve kaldırmada silinmez. |
| `DashNote+-X.Y.Z-win-x64-portable.zip` | USB bellek ya da iş bilgisayarı için. Klasörü açıp `DashNote+.exe`'yi çalıştırın; veriler exe'nin yanındaki `data\` klasöründe durur. |

İndirdiğiniz dosyayı `SHA256SUMS.txt` ile doğrulayabilirsiniz (`certutil -hashfile <dosya> SHA256`).

> Kurulum dosyası henüz kod imzalı değil (bkz. [Kod imzalama politikası](#kod-imzalama-politikası)). Windows SmartScreen "Windows bilgisayarınızı korudu" uyarısı gösterirse **Ek bilgi → Yine de çalıştır** seçin.

## Güncellemeler

Uygulama açıldıktan kısa süre sonra ve sonra günde bir kez GitHub'daki son sürümü kontrol eder. Yeni sürüm varsa sorar; **İndir** derseniz tarayıcıda doğru dosya iner. Uygulama kendi başına hiçbir şey indirip çalıştırmaz. Kurulu sürümü güncellemek için yeni `setup.exe`'yi çalıştırmanız yeterli; verileriniz yerinde kalır. Taşınabilir sürümde yeni klasöre eski `data\` klasörünü kopyalayın.

## Gizlilik politikası ve güvenlik

DashNote+ kişisel veri toplamaz, hiçbir yere göndermez ve hesap istemez.


- Tek ağ isteği sürüm kontrolüdür (`api.github.com`'a kimlik bilgisi içermeyen bir GET). `DASHNOTE_NO_UPDATE_CHECK=1` ortam değişkeni bunu kapatır. Telemetri yoktur.
- Veriler tek bir JSON dosyasında atomik yazılır; açılışta ve saatte bir `backups\` klasörüne yedeklenir, silinenler çöp kutusuna gider.
- Electron sigortaları sıkılaştırılmıştır: exe Node olarak çalıştırılamaz, `NODE_OPTIONS` ve hata ayıklayıcı yok sayılır, değiştirilmiş `app.asar` açılmaz. Arayüz sıkı CSP ile `app://` üzerinden sunulur; dosyalar yalnızca kullanıcının seçtiği yollardan açılır.

Bir güvenlik açığı bulursanız lütfen herkese açık issue yerine depo sahibine doğrudan yazın.

## Geliştirme

Node 22 ve Windows gerekir (Linux/macOS'ta da çalışır, paketleme yalnızca Windows'ta).

```bash
npm ci
npm start              # renderer'ı derler, Electron'u açar
npm test               # lint + derleme + birim + tarayıcı e2e + Electron testleri
npm run pack           # dist/ altında portable klasör, zip ve setup.exe
node tests/smoke-exe.js  # paketlenmiş exe'nin duman testi
```

| Klasör | İçerik |
|---|---|
| `app/` | Arayüz: ES modülleri (`app/js`), stiller (`app/css`). Vite ile `out/renderer` altına derlenir. |
| `electron/` | Ana süreç: depolama, `app://` protokolü, pencereler, tepsi, IPC, sürüm kontrolü. |
| `scripts/` | Paketleme (`pack.js`) ve ikon üretimi. |
| `tests/` | Birim, e2e, Electron ve exe testleri. |

Her PR Windows üzerinde CI'dan geçer (`.github/workflows/ci.yml`). Paketlemeye dokunan PR'larda kurulum dosyası da derlenip test edilir.

## Sürüm çıkarma

1. `package.json` içindeki `version` alanını artırın (`npm version minor --no-git-tag-version`), PR ile birleştirin.
2. GitHub'da **Actions → Release → Run workflow** (dal: `main`) deyin. Ya da etiketi kendiniz gönderin: `git tag v3.1.0 && git push origin v3.1.0`.
3. `Release` iş akışı testleri çalıştırır, kurulum dosyasını, zip'i ve `SHA256SUMS.txt`'yi GitHub Release olarak yayınlar. Uygulamalar yeni sürümü bir gün içinde görür.

Sürüm kontrolü `package.json` içindeki `updateRepo` deposunun son yayınına bakar; bu deponun sürümleri herkese açık olmalıdır.

## Kod imzalama politikası

Windows sürümleri, imza onaylandığında SignPath.io'nun ücretsiz kod imzalama hizmetiyle, SignPath Foundation sertifikası kullanılarak imzalanacaktır. O zamana kadar sürümler imzasızdır.

*Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).*

- Yalnızca bu depodan GitHub'ın kendi çalıştırıcılarında (`.github/workflows/release.yml`) otomatik derlenen dosyalar imzalanır.
- Yazarlar ve gözden geçirenler (committers, reviewers): [MertSamil](https://github.com/MertSamil)
- İmza onaylayıcısı (approver): [MertSamil](https://github.com/MertSamil), her sürüm elle onaylanır.
- Gizlilik politikası: [Gizlilik politikası ve güvenlik](#gizlilik-politikası-ve-güvenlik).

## Lisans

[MIT](LICENSE). Uygulamayı ücretsiz kullanabilir, kodunu inceleyip değiştirebilirsiniz.

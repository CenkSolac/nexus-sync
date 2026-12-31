# Nexus Sync for Windows and Android

0.4.0 is a local-network preview. The JavaScript library remains a separate package. These clients use the library's canonical snapshots and revisions to identify file versions.

## Türkçe kullanım

1. Windows ve Android’i aynı güvenilir yerel ağa bağla. Windows’ta **Bağlantıyı aç** düğmesine bas. Birden fazla adres varsa telefonla aynı ağdaki IPv4 adresini seç.
2. Android’de **QR tara** düğmesine bas ve bilgisayardaki kodu okut. Alternatif olarak bilgisayarda elle eşleştirme kodunu aç ve telefonda **Kod gir** alanına yapıştır. Kod iki dakika geçerli ve tek kullanımlıktır. Kimseyle paylaşma.
3. Bilgisayarda **Dosya ekle** ile paylaşım klasörüne kopya ekle. **Dosyalar → Klasörü aç** ile klasörü yönet. Aynı adlı dosyayı güncellemek için paylaşım klasöründeki kopyayı düzenle. Bu klasör eşleştirilmiş tüm telefonlara açıktır.
4. Telefonda **Dosyalar** altında istediğin dosyayı al veya **Tümünü al** düğmesine bas. Otomatik aktarım için her iki cihazda **Dosyalar → Otomatik eşitleme** seçeneğini aç. Telefon uygulaması ön plandayken yaklaşık 10 saniyede bir yeni dosyalar ve sürümler alınır.
5. Telefonun **Dosya gönder** düğmesiyle Windows'a tek tek dosya gönder. Alınan sürümleri **Geçmiş → Kopya kaydet** ile ayrı bir dosya olarak geri yükle. Android uygulamasını kaldırmadan önce saklamak istediğin dosyaları dışarı kaydet.
6. Erişimi iptal etmek için Windows’ta **Cihazlar → Kaldır** kullan. **Durdur** tüm bağlantıları kapatır. Windows yeniden açıldığında paylaşımı tekrar başlat. Bilgisayarın IP adresi değişirse eski eşleşmeyi kaldır ve tekrar eşleştir.

## English quick start

Connect both devices to the same trusted LAN. Start sharing on Windows and scan its one-time QR code on Android. Copy files into the dedicated Windows shared folder. Fetch them individually or enable automatic sync on both devices. Use Send file on the phone for uploads. Each incoming version is stored separately. Use History → Save copy to export it. Remove a device on Windows to revoke its credentials.

## Scope and limits

- Windows x64 and Android 10+. One PC per Android client. The host listens only while enabled, on the selected private IPv4 address, TCP 49162. No cloud service or discovery service.
- The QR binds the server certificate's SHA-256 fingerprint and a single-use pairing secret. The Android client checks the certificate before sending credentials. Treat the QR and manual code as secrets. Device credentials and received files live in local app storage. Use a trusted network and devices. No independent security audit.
- One flat shared folder on Windows. Up to 500 files, 256 MiB per file. No nested folders, links, dotfiles or invalid Windows names. Uploads require a known length. Versions are identified by file name, size and Windows timestamps. Transfers send the complete changed file. Wait until writes finish before sharing.
- Automatic copies go from Windows to Android only, while both apps are running and Android is in the foreground. No automatic propagation of deletions. The Windows inbox is separate from the shared folder. Background service, unattended two-way mirroring and partial transfer resumption are outside this preview.
- The newest 500 transfers are shown. Stored versions can consume disk space. Export important files separately. Local data is not a replacement for a backup.

## Build locally

Use Node 24. From this directory run `npm ci`, `node node_modules/electron/install.js`, then `npm test`. The preparation step copies the public library, logo and MIT license into the app. Run `npm start` or build a Windows x64 portable ZIP with `npm run build` from a clean dist directory.

For Android, after preparation set JAVA_HOME to JDK 17 and ANDROID_HOME to an SDK with platform 36. Run `cd android` then `gradlew.bat assembleDebug` on Windows or `bash gradlew assembleDebug` on Linux. The debug APK uses a local development key. Do not commit signing keys. The device test runs against a disposable loopback host on a clean CI emulator.

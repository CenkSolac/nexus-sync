![Nexus Sync](demo/banner.svg)

# Nexus Sync

**[Canlı demoyu aç](https://cenksolac.com/nexus-sync/?lang=tr)** · [Geri bildirim gönder](https://github.com/CenkSolac/nexus-sync/issues/new/choose) · [Katkıda bulun](CONTRIBUTING.md)

[English](README.md) · [MIT lisansı](LICENSE)

Nexus Sync, çevrimdışı düzenlenen JSON kayıtlarını ortak bir başlangıç sürümüne göre birleştirir. Bilgisayarda görev adını değiştirip telefonda aynı görevi tamamlarsan iki değişiklik de korunur. İki cihaz farklı adlar seçerse hangi adın kalacağına sen karar verirsin.

## Windows ve Android ön sürümü

[Uygulamaların kurulumu ve kullanımı](apps/README.md) · Yerel ağda cihazları eşleştirerek dosya aktarabilirsin. Aşağıdaki tarayıcı demosu iki cihazı aynı sekmede canlandırır. npm paketi JavaScript kütüphanesini ve örnekleri içerir.

## Demoyu çalıştır

Node.js 22 veya 24 ile aşağıdaki komutları sırayla çalıştır. Ek paket kurman gerekmez.

```sh
git clone https://github.com/CenkSolac/nexus-sync.git
cd nexus-sync
npm test
npm run example
npm run demo
```

[Demoyu aç](http://127.0.0.1:4173). Tek sekmede iki cihazı canlandırır. **Merge changes** ile düzenlemeleri birleştir. **Restore previous** ile önceki kayda dön. İki farklı başlık yazıp tekrar birleştirirsen hangi başlığın korunacağı sorulur. Sayfa yenilenince deneme verileri silinir.

## Uygulamaya ekle

MIT lisans metniyle birlikte [src/index.js](src/index.js) dosyasını ES modülü kullanan projene kopyala. İstersen `npm install github:CenkSolac/nexus-sync#v0.3.1` ile GitHub üzerinden kurup `@cenksolac/nexus-sync` paketinden içe aktar.

```js
import {snapshot, merge, parse, journal} from './src/index.js'

const ortak = snapshot('gezi', [{id:'1', ad:'Bilet al', bitti:false}])
const pc = snapshot('gezi', [{id:'1', ad:'Tren bileti al', bitti:false}])
const telefon = snapshot('gezi', [{id:'1', ad:'Bilet al', bitti:true}])
const gelen = parse(JSON.stringify(telefon))
const sonuc = merge(ortak, pc, gelen)
console.log(sonuc.snapshot.records) // Tren bileti al · bitti true
```

Her cihazın onayladığı son ortak kaydı sakla. Her iki taraftan da eksiksiz liste al. Eksik satır ve alanlar silinmiş sayılır. Filtrelenmiş listeleri girdi olarak kullanma. Aktarım, kullanıcı doğrulama, şifreleme, boyut sınırı ve ortak sürümü doğrulama uygulamanın sorumluluğundadır. Çalışma alanı adı yetki sağlamaz. Birleştirmeyi tek noktada yapıp sonucu iki tarafa gönder. İki cihaz da onaylayınca ortak kaydı güncelle. Bu sırada yapılan yeni düzenlemeleri sonraki tur için sakla.

## Yalnızca değişen kayıtları gönderme (v0.2)

`npm run demo` komutuyla **Patch Lab** bölümünü aç. 1.000 görevlik örnekte bir görev tamamlandığında sıkıştırılmamış JSON boyutu 44.820 bayttan 246 bayta iner. Küçük listelerde tam kayıt daha az yer kaplayabilir.

```js
import {createPatch, applyPatch} from './src/index.js'

const paket = JSON.stringify(await createPatch(ortak, telefon))
const uzak = await applyPatch(ortak, JSON.parse(paket))
const birlesik = merge(ortak, pc, uzak)
```

[Çalıştırılabilir örnek](examples/patch.js) için Node.js 22 veya 24 kullan. Tarayıcıda Web Crypto için HTTPS veya localhost gerekir.

- Paketi oluştururken iki tam liste ver. Eksik satırlar silme işlemi sayılır. Yeni veya değişen satırlar bütünüyle `upsert` içinde, silinen kimlikler `remove` içinde taşınır.
- Paketi ortak başlangıç kaydına uygula. Bilgisayardaki güncel düzenlemeleri ayrı tut. Başlangıç ve sonuç için SHA-256 değerleri denetlenir. Araya başka bir sürüm girdiyse eski paket reddedilir.
- Hata durumunda iki kopyayı da sakla ve ortak sürümü yeniden bul. Paket şifresizdir. Özet değerleri gönderenin kimliğini doğrulamaz. Kimliği doğrulanmış bir aktarım kanalı kullan.
- Her iki cihaz da tam kayıtları bellekte işler. Kazanç aktarılan veri miktarındadır. Onay takibi ve eksik sürümleri getirme uygulamanın görevidir.

## Çakışmalar ve geri alma

Çözülmemiş çakışma varsa `sonuc.snapshot` null olur. `sonuc.conflicts` içindeki her kayıtta kimlik, alan ve üç farklı değer bulunur. Silme ile düzenleme çakışırsa veya iki cihaz aynı kimlikle farklı kayıtlar oluşturursa tüm satır için seçim gerekir. Bu durumda `field` null olur. Eksik değeri undefined temsil eder.

```js
const diger = snapshot('gezi', [{id:'1', ad:'Otobüs bileti al', bitti:true}])
// Kullanıcı bilgisayardaki adı seçti. Diğer çakışmaları açık bırak.
const karar = merge(ortak, pc, diger, c =>
  c.id === '1' && c.field === 'ad' ? 'local' : undefined
)
const yedek = journal(localStorage, 'gezi:gecmis')
yedek.save(ortak)
if (karar.snapshot) yedek.save(karar.snapshot)
yedek.restore()
```

`local` bilgisayar, `remote` telefon tarafını seçer. Bu örnekte veriler tarayıcıda şifresiz saklanır. Anahtar başına tek yazıcı kullan. Yazma veya okuma hatalarını uygulamada yakala. Son iki farklı kayıt saklanır. Yeniden geri almak bunların yerini değiştirir. Cihaz kaybına karşı ayrıca yedek al.

Sürüm 1 düz JSON kayıtlarını destekler. Her satırın benzersiz ve boş olmayan bir metin kimliği (id) olmalı. Diğer alanlar metin, sonlu sayı, mantıksal değer veya null olabilir. Sonuçlar kimliğe göre sıralanır. İç içe nesneler ve diziler desteklenmez.

Hata bildirirken kişisel verileri çıkarıp örnek kayıtlar paylaş. Kod değişikliklerinde [testleri](test/sync.test.js) çalıştır.

## Cihazlar arasında artımlı aktarım

[Örnek](examples/publish.js) için `node examples/publish.js` çalıştır. Alıcı, son onaylanan kopyanın `await revision(base)` değerini yollar. Her yetki alanı için ayrı bir `createPublisher({capacity: 4})` oluştur ve istekler arasında sakla. `await publish(next, revisionId)` yalnızca daha küçükse `{patch}` döndürür. İlk bağlantıda, bellekten silinen sürümlerde veya yeniden başlatmada `{snapshot}` döner. Yama için `await applyPatch(base, patch)` kullan. Doğrulama başarısızsa yerel değişiklikleri koru ve tam kopya iste. Kimlik doğrulama ve güvenli bağlantı uygulamanın sorumluluğundadır.

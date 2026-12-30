# LLM Manager

LLM sağlayıcılarını, modellerini ve API anahtarlarını tek arayüzden yönetin. Profil oluşturun, bağlantıyı test edin ve etkin profille sohbet edin. Bağımsız çalışır veya mevcut uygulamanıza eklenir.

**Gereksinim:** Node.js 22.12+. Docker ve veritabanı zorunlu değildir. Arayüz yalnız Türkçedir.

Kaynaklı sohbetin temel/Graphify karşılaştırması, aynı revizyon ve boş geçmişle yapılır. İlk çiftteki satır atıf hataları sonrası yönerge sıkılaştırıldı; ikinci çiftte kapsam dışı atıf bulunmadı ve güncel LLM bağlantısı kapsandı. Bu sınırlı kabul, Graphify'nin her soruda üstün olduğu anlamına gelmez. [Ölçümler ve kabul sınırları](docs/KULLANICI_KILAVUZU.md#kaynaklı-yanıt-kalitesini-karşılaştırma).

## Başlatma

İndirdiğiniz proje klasöründe PowerShell açın:

```powershell
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

`.env` dosyasında `LLM_ADMIN_USER=admin` ve `LLM_ADMIN_PASSWORD=kendi-guclu-parolaniz` ayarlayın. Ardından `npm start` çalıştırıp **[http://127.0.0.1:8010/llm](http://127.0.0.1:8010/llm)** adresini açın. Belirlediğiniz kullanıcı adı ve parolayla giriş yapın. Durdurma: **Ctrl+C**.

Linux/macOS'ta da `.env.example` dosyasını mevcut `.env` üzerine yazmadan kopyalayıp düzenleyin; `npm ci` ve `npm start` kullanın. Terminalde önceden tanımlanmış ortam değişkenleri `.env` değerlerinden önceliklidir.

## Uygulamanıza ekleme

Host proje klasöründe:

```sh
npm install github:sirrakadembasti/llm-manager express
npx llm-manager init
```

Kurulum menü eklemez. Yönetim yolu `/llm` olur; sabit rota veya sayfa çakışması bulunursa `/llm1`, `/llm2` seçilir.
Rol sistemi olmayan web/masaüstü/eski uygulamalarda ayrı LLM kullanıcı adı ve parolası kullanılır.
Express yönetici oturumuna bağlamak için `--auth host --auth-module ./llm-auth.cjs` seçin;
oturum adaptörü ve izinli roller açıkça yapılandırılır. [Giriş yöntemleri ve sınırlar](docs/KULLANICI_KILAVUZU.md#yönetim-yolu-ve-giriş).

Express bağlantısı, ayrı parola/host oturumu seçimi, özel adres, doğrulama ve kurulum geri alma ilk kapsamı tamamlandı.
2026-12-30'da dolan sohbet düzeltmesinden sonra Windows'ta (Node 22.23.2) test dosyaları iki paralel parçada koşturuldu: **812 test; 810 geçti, 1 başarısız, 1 platform testi atlandı**. Düşen `server-lifecycle` testi tek başına yeniden koşturulunca geçti (dosya 17/17); lint, typecheck ve format denetimi geçti, gerçek tarayıcı testi 3/3 geçti. Aynı gün daha önce, uzun görev süresi düzeltmesinden sonra Windows'ta (Node 22.23.2) test dosyaları iki paralel parçada koşturuldu: **809 test; 808 geçti, 0 başarısız, 1 platform testi atlandı**; lint, typecheck ve format denetimi geçti, gerçek tarayıcı testi 3/3 geçti. Aynı gün daha önce, yedek profil süresi değişikliğinden sonra Windows'ta (Node 22.23.2) test dosyaları iki paralel parçada, yüklü bir makinede koşturuldu: **806 test; 801 geçti, 3 başarısız, 2 test atlandı**. Düşen üç testin dosyaları (`auth-policy`, `init-g14`, `npm-start`) tek başına 18/18 geçti; lint, typecheck ve format denetimi geçti, gerçek tarayıcı testi 3/3 geçti. Aynı gün daha önce, profil formu düzeltmesinden sonra Windows'ta (Node 22.23.2) test dosyaları iki paralel parçada koşturuldu: **805 test; 804 geçti, 0 başarısız, 1 platform testi atlandı**; lint, typecheck ve format denetimi geçti, gerçek tarayıcı testi 3/3 geçti. Aynı gün daha önce, bağımlılık güncellemelerinden sonra Windows'ta (Node 22.23.2) test dosyaları iki paralel parçada, başka süreçlerle yüklü bir makinede koşturuldu: **803 test; 795 geçti, 7 başarısız, 1 platform testi atlandı**. Yedisi de zaman aşımıydı; altısı tek başına yapılan ilk tekrarda, TypeScript derleme testi (`tests/init-g17.test.js`) ikinci tekrarda geçti. Önceki koşuda, 2026-12-06'da denetimin açık işleri kapatıldıktan sonra Windows'ta seri koşuda **797 test: 796 geçti, 0 başarısız, 1 platform testi atlandı**. Son birleşen kod değişikliklerinin (PR 88 ve 89, `74db422`, 803 test) CI'ı 6/6 (Ubuntu/Windows/macOS × Node 22/24) geçti ve gerçek tarayıcı duman testi Ubuntu + Node 22 işinde koştu. Kapsam ölçümü son olarak 2026-12-05'te (765 test: 764 geçti, 0 başarısız, 1 atlandı) satır %95,67 / dal %89,70 / fonksiyon %93,76 çıktı; eşikler (satır 80, dal 70) geçti. 2026-11-15'te derlenen host kurulum doğrulamasında yedi soru türü ve iki Next.js sorusunu iki yöntemle sınayan kalite kontrolleri **23/23** geçmişti. Açık işler (npm paketinin gerçekten yayımlanması, diğer sağlayıcıların model kimliklerinin canlı doğrulanması) kılavuzdaki listededir. Hedef uygulamanın kabul sonuçları kendi README'sinde tutulur.
pdf-to-onlinequiz (Next.js 16) saha testinde gerçek `gemini-3.8-flash` profiliyle kaynaklı sohbet üç sorunun üçünü doğru kaynaklarla yanıtladı (önceki deneme 1/3). Gerçek OpenCode 1.18.33 aynı profille, hedefe uygulamadan, tek dosyalık doğru bir değişiklik farkı hazırladı. [Ayrıntılar](docs/KULLANICI_KILAVUZU.md#doğrulanmış-durum-ve-açık-işler).
Çalışan hedefte paket değişikliğinin yüklenmesi için sunucu yeniden başlatılır; kurulum hedef uygulamayı kendiliğinden güncellemez.
Domainin `/llm`, arayüz betiği ve `/api/llm` istekleri aynı backend'e ulaşmalıdır; `/stok/` altında kurulumda genel yol `/stok/llm` olur.
Yerel HTTP proxy kabulü tamamlandı. 2026-11-09'da [dağıtım kabulü iş akışı](docs/KULLANICI_KILAVUZU.md#docker-ve-servisler) GitHub'ın Linux ve Windows Server makinelerinde Docker, systemd + Nginx/HTTPS ve NSSM + IIS/HTTPS kurulumlarını yeniden başlatma ve çökme sonrası veri korunmasıyla geçti; ilk koşu Docker imajında Express'in kurulmadığı bir hatayı buldu ve düzeltildi. Gerçek domain/genel sertifika ve gerçek VPS ağı kabulü henüz yapılmadı.

Paket adı `@sirrakadembasti/llm-manager`; npm'deki çıplak `llm-manager` başka bir projedir. Yerel 2.0.0 sürümü henüz **yayımlanmamış** durumundadır.

## Proje Asistanı

İkinci **Proje Asistanı** sekmesi, bağladığınız uygulamanın teknoloji, API, SQL şeması ve dosya ilişkilerini gösterir. Birinci sekmedeki etkin profille kaynaklı sohbet, OpenCode ile plan/değişiklik hazırlama ve onaylı uygulama/geri alma sunar; aynı Türkçe tema kullanılır.

Sohbet çalışma alanı model denemesini de içerir: proje bağlamadan kayıtlı profil seçebilir, sistem talimatı verebilir ve akışlı yanıtı süre/token bilgisiyle sınayabilirsiniz. Kaynaklı sohbet ve geliştirme türleri etkin profili kullanır; kaynaklı sohbet yanıtı akışla gelir. Soldaki listeden sohbet açılır/silinir; **Seçili sohbet** alanından başlık, dışa aktarma ve kayıt işlemleri yapılır. Mesajlar geniş dikey merkez alanda, proje bilgileri açılabilen sağ paneldedir. Mobilde **Sohbetler** düğmesi listeyi açar.

Sunucuya `LLM_PROJECT_ROOT` verin veya CLI'da `llm-manager --project-root F:\uygulamalar\hedef` kullanın. Paket entegrasyonunda `project: { root: '/absolute/target' }` seçeneği vardır. Temel kaynak taraması yerleşiktir. Hedef uygulama için isteğe bağlı Graphify ilişki analizi, **Proje bilgileri** panelinden seçilir; kurulum rehberi aynı yerdedir. Plan ve değişiklik görevleri için OpenCode ayrıca kurulmalıdır; `LLM_OPENCODE_PATH` ile yolu seçebilirsiniz. [Bağlama ve kullanım](docs/KULLANICI_KILAVUZU.md#proje-asistanı).

Express helper hedef `.env` dosyasındaki proje kökünü okur; göreli yol helper klasörüne göredir. `backend/llm.js` için `LLM_PROJECT_ROOT=..` uygulama kökünü bağlar. Kurulum sihirbazı değer yoksa kökü yazar (git deposunun kökü, depo yoksa helper klasörü): Express gibi hostlarda helper klasörüne göre göreli (`backend/llm.js` için `..`), Next.js/Nuxt/SvelteKit'te mutlak yol; çünkü `.next/standalone` sunucusu çalışma dizinini build klasörüne taşır ve göreli kök orayı tarar. Mevcut değer ezilmez; yalnız derlenen hostlarda göreli değer aynı klasörü gösteren mutlak yola çevrilir. Geri alma satırı kaldırır. Kök tanımlı değilse **Projeyi tara** pasiftir; genel bakış ilk yerel taramadan sonra oluşur.

Kaynaklı sohbette güncel README/kılavuz ve bileşen manifestleri önceliklidir. Arşiv ve planlar tarihçe/plan sorularında, rollerini belirten uyarılarla dahil edilir. Özel belge rolleri sunucuda `project.documentRoles` ile ayarlanır; bu eşleme gizlilik filtresini aşamaz.
Genel tanıtımda frontend/backend/yetki/entegrasyon/veritabanı kaynaklarına pay ayrılır; aynı taramadan üretilmiş dosya/satır kanıtlı mimari özeti modele aktarılır. Genel soru sözcükleri rastgele alt dize eşleşmeleri üretmez; "hangi, var, nerede" gibi Türkçe soru kalıbı sözcükleri arama terimi sayılmaz. Çok yerden içe aktarılan yardımcı dosyalar soruyla ilgili dosyaların önüne geçmez; birebir ikiz kopyalar ve `tools/`/`vendor/` altındaki paketlenmiş araçlar bağlam bütçesini tüketmez. Next.js App Router `route.(ts|js)` dosyaları API envanterinde uç noktalarıyla görünür. Özet ve kaynaklar toplam 40.000 karakterle sınırlıdır; statik bulgular başarılı çalışma/test garantisi değildir.
Graphify seçilirse aynı bütçeye en fazla 20 dosya/satır referanslı ilişki ve sınırlı kaynak satırları eklenir. Ek dosya veya ilişki kanıtı yoksa `graphUsed`/`graphContributed` false olur. Sohbet ve geliştirme görevleri aynı seçim/revizyon kontrolünü kullanır; ilişki izi Yanıt ayrıntılarında ve şifreli geçmişte korunur.
Gizlilik filtresi boş Vue reactive ifadelerini parola sanmaz; gerçek literal kimlik bilgileri çalışma kopyasına alınmaz. Yalnız atama biçimli sır satırları yüzünden dışlanan dosyalar salt-okunur kaynaklı sohbette `[GİZLENDİ]` satırlarıyla görünür; gerçek anahtar biçimi taşıyanlar, Graphify, OpenCode ve değişiklik akışları tam dışlama kuralında kalır. **Dışlanan kaynaklar ve nedenleri** paneli güvenli göreli yollar ve neden kodlarını gösterir; ham sır içermez. Özet sınırlıdır ve dizinler tek kayıtla gösterilebilir; DB URL örnekleri güvenle ayrıştırılamazsa dosya dışlanır.

Görevler geçici kaynak kopyasında hazırlanır; hedef dosyalar ayrı onayla değişir. Sohbetler ve iş çıktısı özetleri mevcut anahtarla şifreli kalıcı kaydedilir; kayıtlı sohbet açılıp sürdürülebilir. Uygulanmış değişikliklerin geri alma kaydı şifreli `<profil-dosyası>.tasks.enc` dosyasında saklanır ve sunucu yeniden başlasa da geri alınabilir; henüz uygulanmamış öneriler bellekte kalır, kapanışta silinir. Geçmiş kaydı dosyaları otomatik uygulamaz. Kaynak taraması gerçek veritabanına bağlanmaz.

## Belgeler

- [Tek kullanıcı kılavuzu](docs/KULLANICI_KILAVUZU.md): başlangıç, arayüz, entegrasyon, API, güvenlik, yedekleme, dağıtım ve geliştirme.
- [Değişiklikler, doğrulanmış durum ve belge özetleri](docs/KULLANICI_KILAVUZU.md#geçmiş-ve-belge-özetleri).

**Yedekleme:** `data/llm-profiles.json`, varsa `data/llm-profiles.json.assistant.enc` (+ `.assistant.enc.sessions/` klasörü), `data/llm-profiles.json.tasks.enc` (+ `.tasks.enc.sessions/` klasörü) ve `data/llm-encryption.key` dosyalarını birlikte saklayın; klasörler dosyalarla aynı takımın parçasıdır (her sohbet/görev kaydı kendi dosyasındadır). Anahtar kaybolursa profiller, sohbet geçmişi ve görev kayıtları çözülemez. Özel profil yolu kullanılıyorsa geçmiş ve görev dosyaları `<profil-dosyası>.assistant.enc` ve `<profil-dosyası>.tasks.enc` konumundadır.

Anahtar döndürme profil, sohbet geçmişi ve görev kayıtlarını birlikte yeniden şifreler. Önce sunucuyu durdurun; açık/env anahtarını güncelleyip yeniden başlatın. [Yedekleme ve kurtarma](docs/KULLANICI_KILAVUZU.md#yedekleme-ve-sorun-giderme).

[MIT Lisansı](LICENSE)

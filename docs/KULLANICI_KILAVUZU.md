# LLM Manager kullanıcı kılavuzu

Sağlayıcı, model ve API anahtarlarını yönetin; modelleri deneyin, bağlı projenizi inceleyin ve onayladığınız değişiklikleri uygulayın. Bu belge kullanım, entegrasyon, işletim ve geliştirme bilgilerinin tek kaynağıdır. Güncel değişiklikler [Değişiklik özeti](#değişiklik-özeti) tablosundadır.

**Gereksinimler:** Node.js **22.12+**. Paket `@sirrakadembasti/llm-manager`, CLI `llm-manager`; npm'deki çıplak `llm-manager` başka projedir. Yerel **2.0.0 yayımlanmamış** geliştirme sürümüdür. Arayüz yalnız Türkçedir. Docker ve veritabanı zorunlu değildir. Express adaptörü/CLI için Express **4.19.2+ veya 5.x** gerekir; `/core` Express gerektirmez.

[Başlatma](#başlatma) · [Arayüz](#arayüz-ve-sohbet) · [Proje Asistanı](#proje-asistanı) · [Entegrasyon](#entegrasyon) · [API](#api-ve-sınırlar) · [Güvenlik](#güvenlik) · [Yedekleme](#yedekleme-ve-sorun-giderme) · [Dağıtım](#dağıtım-ve-ayarlar) · [Geliştirme](#geliştirme-ve-mimari) · [Geçmiş ve belge özetleri](#geçmiş-ve-belge-özetleri)

## Başlatma

Depo klasöründe PowerShell açın:

```powershell
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Mevcut ayarları koruyarak `.env` içine yazın:

```dotenv
LLM_ADMIN_USER=admin
LLM_ADMIN_PASSWORD=kendi-guclu-parolaniz
```

`npm start` çalıştırın; [http://127.0.0.1:8010/llm](http://127.0.0.1:8010/llm) adresine bu bilgilerle girin. Durdurma: **Ctrl+C**. Linux/macOS'ta da mevcut `.env` üzerine yazmadan aynı ayarları ve npm komutlarını kullanın.

CLI ve `npm start` çalışma dizininin `.env` dosyasını okur; mevcut süreç ortamı önceliklidir. PowerShell'de eski oturum ayarlarını kaldırmak için `Remove-Item Env:LLM_ADMIN_USER, Env:LLM_ADMIN_PASSWORD -ErrorAction SilentlyContinue` kullanılabilir. Düşük seviyeli API'yi elle bağlayan uygulama `.env` yüklemesini kendisi yapar; Express entegrasyon helper'ı kendi hedef klasöründeki `.env` dosyasını okur. Dosya/ayar değişince sunucuyu yeniden başlatın; eski arayüz görünüyorsa **Ctrl+F5** kullanın.

## Arayüz ve sohbet

**LLM Yönetimi** ilk sekmedir. Profil adı, sağlayıcı, model, API anahtarı ve gerekiyorsa özel adresi girin; kaydedin, bağlantıyı test edin ve profili etkinleştirin. Aynı anda bir profil etkindir. **Modelleri getir** hesabınızın erişimini sorgular; profil klonlanabilir. Düzenlemede boş API anahtarı kayıtlı değeri korur; sağlayıcı/adres değişiminde yeni anahtar gerekir. Kimlik/adres/model/anahtar değişikliği eski test sonucunu sıfırlar.

Zaman sınırı, çıktı tokenı, düşünme ve gelişmiş üretim ayarları profil bazındadır; destek modele bağlıdır. Yedek profiller hata durumunda sırayla denenir. Yedek listesinde yalnız kayıtlı başka profiller olabilir: var olmayan kimlik veya profilin kendisi `PROFILE_INVALID` (400) ile reddedilir; silinen profil diğer profillerin yedek listesinden de çıkarılır. Sağlayıcı ya da API adresi değişince yeni API anahtarı istenir; hata metni hangisinin değiştiğini söyler. Test sonucu profil kartında, hata kodu ve destek kimliği bildirimde görünür. Açık/koyu tema sistem tercihini izler. `locale` eski JavaScript kodunda yok sayılır; `homeUrl` uyumluluk için kabul edilir ancak arayüzde dönüş bağlantısı oluşturmaz.

Sağlayıcı kataloğu ve varsayılan model listeleri (katalog tarihi: 2026-11; güncel liste için **Modelleri getir** kullanın) [providers.json](../src/catalog/providers.json) içindedir; tam kaynak tarihi **2026-11-21**. Öneriler hesap/bölge/üretim erişim garantisi değildir. Boş öneri listesinde model kimliği elle girilebilir. `node scripts/check-catalog.js --provider openai` ilgili sağlayıcının anahtarıyla yalnız model listesi GET kontrolü yapar; üretim veya bütün parametreler doğrulanmış sayılmaz. Modele özel istek kuralları da aynı dosyadadır: OpenAI uyumlu her sağlayıcı `tokenField` (çıktı sınırı alanı), `streamUsage` (akışta `stream_options.include_usage`) ve `thinkingStyle` (`reasoning_effort`, `thinking_object`, `enable_thinking`) taşır; `modelFamilies` bölümü model adı önekine (tam eşleşme ya da ardından `.` veya `-`) göre düşünme kapatma değerini, uyarlamalı/düzeyli düşünmeyi, örnekleme kısıtını tanımlar. Katalogda olmayan sağlayıcı veya model adı için ek istek alanı gönderilmez; yeni bir model ailesi bu bölüme eklenmeden eski model gibi davranır. Düşünme alanı yalnız katalogdaki ailelere gider: Gemini için 3 ve üzeri (`thinkingLevel`), OpenAI için `gpt-5` ve `gpt-6`, Claude için 5.x. Gemini 3 altı, Claude 4.x ve altı, OpenAI o-serisi ve kapanmış diğer modeller bakım kapsamı dışındadır: bunlara `thinking`/`thinkingConfig`/`reasoning_effort` gönderilmez, `temperature` ve `top_p` ise korunur.

**Proje Asistanı** sekmesindeki **Çalışma türü**:

| Tür | Kullanımı |
| --- | --- |
| Model denemesi | Proje gerektirmez. Kayıtlı profil seçilir; sistem talimatı ve SSE/JSON akışı **Yanıt ayarları** altındadır. Kaynak gönderilmez. |
| Kaynaklı sohbet | Etkin profil ve seçilmiş proje parçaları kullanılır; kaynak paylaşım onayı gerekir. Yanıt akışla gelir: kaynaklar ve getirme izi önce, metin parça parça görünür; durdurunca model isteği kesilir. |
| Geliştirme planı | OpenCode temiz kopyayı okur; hedef dosyalara yazmaz. |
| Değişiklik hazırla | OpenCode geçici kopyada fark hazırlar; hedefe uygulama ayrıca onaylanır. |

Solda **Sohbetler**, altında **Seçili sohbet** kayıt işlemleri; ortada mesajlar, altta yazma alanı vardır. **Proje bilgileri** sağ paneli açar. Mobilde sohbet listesi **Sohbetler** düğmesiyle açılır. **Enter** gönderir, **Shift+Enter** satır ekler; **Durdur** isteği iptal eder. Süre/token/kaynaklar **Yanıt ayrıntıları** içindedir. Kısa ekranlarda sayfa da kaydırılır; mesaj alanı bağımsız kayar.

### Kayıtlı sohbetler

**+ Yeni sohbet** eski kaydı silmez. Listeden konuşmayı açıp devam edin; × ile onaylayarak silin. **Seçili sohbet** alanından adlandırın, JSON dışa aktarın veya **Kaydı tekrar dene** kullanın. **Kaydedildi** durumunu kontrol edin. Yeniden kayıt modeli tekrar çağırmaz; silme uygulanmış proje dosyalarını geri almaz.

Varsayılan geçmiş `<profil-dosyası>.assistant.enc` dizin dosyası ve her sohbet için `<profil-dosyası>.assistant.enc.sessions/<kapsam özeti>/<kimlik>.enc` dosyasında aynı profil anahtarıyla şifrelidir (kayıt yalnız o sohbetin dosyasını yeniden yazar). Aynı yönetici/proje kökü aynı arşivi paylaşır; kök değişirse kapsam değişir. Özel depo geçmiş desteği sağlamazsa sayfa belleği kullanıldığı açıkça bildirilir. JSON dışa aktarımı **şifresizdir**. Kayıt/bağlantı hatasında ekrandaki metin korunur; gerekirse dışa aktarın. Başka sekmenin güncel revizyonu sessizce ezilmez.

| Kayıt sınırı | Değer |
| --- | --- |
| Yönetici/proje başına sohbet | 50; otomatik silinmez |
| Sohbet başına | 100 mesaj, 20 iş çıktısı, 220000 UTF-8 bayt |
| Arşivlenen yanıt | En fazla 32000 karakter |
| Sonraki model bağlamı | Aynı bağlamın son 10 tamamlanmış mesajı; mesaj başına 10000 karakter |
| Toplam geçmiş dosyası | Şifreleme öncesi 40 MiB; diskten okuma 64 MiB |

Profil/model/sistem talimatı değişince model bağlamı yenilenir; kayıtlı mesajlar silinmez. Model ve proje bağlamları ayrıdır. Kaynaklı sohbetten plan/değişikliğe tamamlanmış proje bağlamı aktarılabilir. Başarısız, yarım veya durdurulmuş yanıtlar model bağlamına girmez. Sayfa kapanırken son akış parçaları kaybolabilir; pending kayıt otomatik yeniden gönderilmez.

## Proje Asistanı

Kaynak kökünü sunucuda `LLM_PROJECT_ROOT` veya `project.root` ile açıkça belirtin; CLI karşılığı `--project-root`. `project: false` ortamla etkinleştirmeyi de kapatır. Tarayıcı kök/motor/komut seçemez.

Express entegrasyonu hedef `.env` dosyasındaki `LLM_PROJECT_ROOT` değerini de okur; göreli yol helper'ın bulunduğu `cwd` klasörüne göredir. Örneğin helper `backend/llm.js` ise `LLM_PROJECT_ROOT=..`, frontend ve belgeler dahil uygulama kökünü bağlar. Açık `project.root` ayarı önceliklidir. Kurulum sihirbazı `.env` dosyasında `LLM_PROJECT_ROOT` yoksa kökü yazar: helper'ı içeren git deposunun kökü (`.git` klasörü ya da worktree'lerdeki `.git` dosyası), depo yoksa helper klasörünün kendisi. Express gibi hostlarda değer helper klasörüne göre göreli yazılır (`backend/llm.js` için `..`, uygulama kökündeki Express için `.`). Çekirdek bu değeri süreç ortamından okur ve göreli yolu çalışma dizinine göre çözer. Next.js, Nuxt ve SvelteKit'te sihirbaz mutlak yol yazar: `.next/standalone` sunucusu çalışma dizinini build klasörüne taşır ve göreli kök build klasörünü (0 dosya) tarar; 2026-11-15 yeniden sınamasında `.` değeri üretimde tam bu sonucu verdi. Mevcut değer, boş bırakılmış olsa bile ezilmez; boş değer Proje Asistanı'nı kapalı tutar. Yalnız derlenen hostlarda mevcut göreli değer, kurulumun çalıştığı uygulama köküne göre aynı klasörü gösteren mutlak yola çevrilir; projeyi taşırsanız sihirbazı yeniden çalıştırın veya değeri güncelleyin. Kurulum geri alındığında satır da kaldırılır. pdf-to-onlinequiz saha testinde bu değer eksik olduğu için hedefin `/llm` panelinde Proje Asistanı kapalıydı; sihirbaz artık değeri kendisi yazar. Sihirbaz çıktısı yazılan kökü gösterir; `.env` içindeki `LLM_PROJECT_ROOT` sihirbazın yeniden çalıştırılmasını engellemez (yalnız açık `--project-root` bayrağı init'te reddedilir). Kök bağlanmadığında tarama düğmesi pasiftir ve genel bakış oluşmaz; bağladıktan sonra sunucuyu yeniden başlatıp **Projeyi tara** seçin. Tarama LLM isteği göndermez; kaynak paylaşımı ayrıca onaylanır.

**İsteğe bağlı Graphify:** Hedef uygulamada kod ilişkilerini daha ayrıntılı çıkarmak için **Proje bilgileri → Graphify ile ilişki analizi** seçeneğini işaretleyip **Projeyi tara** düğmesine basın. Varsayılan temel tarama Graphify çalıştırmaz. Güncel harita kaynaklı sohbette ve geliştirme görevlerinde ilgili dosya seçiminde kullanılır; kaynak değişince eski harita kullanılmaz. Araç yoksa veya hata verirse temel analiz kullanılabilir. Graphify'ın paket adı ya da taranmamış dosyaya işaret eden düğümleri haritayı geçersiz kılmaz; bu düğümler atlanır ve `skippedNodes` sayısı tutulur. Mutlak veya `..` ile kök dışına çıkan referans içeren harita yine reddedilir.

**Kaynaklı sohbetin yöntemi:** Aynı kutu her yeni sohbet ve geliştirme görevi için `basic` veya `graphify` seçer. Kapalıyken bellekte hazır harita bulunsa da temel seçim yapılır. **Yanıt ayrıntıları**, istenen/kullanılan yöntemi, geçiş nedenini, kaynak/harita revizyonlarını, temel seçimle aynı toplam bütçede eklenen dosyaları ve en fazla 20 kaynak satırlı ilişkiyi gösterir. Bir ilişki iki uçtaki dosya/satır, tür ve Graphify güven bilgisi taşır; iki kaynak satırından sınırlı parçalar da modele aktarılır. Genel tanıtımda kapsanan kod dosyaları, diğer sorularda eşleşen düğümler ve komşuları seçilir. Haritanın tamamı modele gönderilmez; statik ilişki işaretleri gerçek çağrının çalıştığına dair garanti değildir. Harita yoksa/eskiyse/kapalıysa temel analize geçiş belirtilir; istemcinin kaynak revizyonu değişmişse `PROJECT_CONFLICT` ile yeniden tarama gerekir. İz mesajla birlikte şifreli geçmişte saklanır; eski kayıtlarda bilinmiyor görünür. Yöntem değişince önceki mesajlar silinmez; temiz karşılaştırma için ayrı yeni sohbetler açın.

`POST /project/chat` ve `POST /project/tasks` gövdelerinde isteğe bağlı `retrievalMode: 'basic' | 'graphify'` kabul edilir; başka değerler reddedilir. Alanı göndermeyen eski istemcilerde son taramanın seçimi, ilk taramadan önce `basic` kullanılır. `retrieval`, `requestedMode`, `effectiveMode`, `reason`, `sourceRevision`, `graphRevision`, `graphReady`, `graphContributed`, `graphAddedFiles` ve varsa `graphEvidence` içerir. İlişki biçimi `{ fromPath, fromLine, toPath, toLine, kind, confidence }` olur. `graphUsed` ve `graphContributed` ancak ek dosya veya aktarılmış ilişki kanıtı varsa doğrudur. Hazır ama katkısız haritada seçim yöntemi Graphify, neden `no-graph-contribution`, bu iki bayrak false olur. İz en fazla 100 ek göreli dosya ve 20 ilişki taşır; araç komutları veya ham kaynak satırları geçmişin iz alanına kaydedilmez. Sohbet ve geliştirme görevleri aynı kaynak/harita revizyon kontrolünü kullanır.

**Belge önceliği:** Genel/güncel sorularda kök README ve kullanıcı kılavuzları önce seçilir; bileşen manifestlerine ayrı bağlam payı ayrılır. `docs/archive/`, `docs/arşiv/` ve plan/yol haritası belgeleri varsayılan güncel seçimden çıkarılır. Tarihçe, eski durum veya plan istendiğinde bunlar tarihsel/plan etiketiyle dahil edilir; karma soruda iki role de yer ayrılır. Aynı kural Graphify seçiminde de geçerlidir. Kaynak rollerini **Yanıt ayrıntıları → Kaynaklar** içinde görebilirsiniz. Rol bir doğruluk garantisi değildir; tarih veya planın uygulanmış olduğu bu sınıflandırmadan çıkarılmaz. Belge ile kod çelişirse kanıtları ve belirsizliği belirtme yönergesi verilir; model yanıtının doğruluğu ayrıca değerlendirilmelidir.

Özel belge adları için sunucu `project.documentRoles` kullanabilir: `{ 'docs/current/KURUM.md': 'canonical', 'README.md': 'historical' }`. Anahtarlar tam ve göreli kaynak yollarıdır; roller `canonical`, `manifest`, `code`, `test`, `historical`, `plan` olabilir. İstek gövdesinden rol değişikliği kabul edilmez; bu ayar gizlilik ve dosya erişim engellerini aşamaz. Uzun belgeler ve tek satırlı manifestler bütçe içinde kısaltılabilir; kesilme açıkça işaretlenir. Çok küçük bütçede bütün kaynakların sığması garanti değildir.

**Genel tanıtım:** Türkçe/İngilizce genel istek sözcükleri sıralamadan çıkarılır; `ver`, `server` içinde eşleşmez. Kod adlarında camelCase/snake_case sözcükleri ayrılır. Genel bakışta güncel belgelere ek olarak frontend, backend giriş dosyası, yetki middleware'i, girişten çağrılan LLM entegrasyonu ve veritabanı şemasına bağlam payı ayrılır. Bu seçim statik işaretlere dayanır; her mimariyi eksiksiz çözmez.

Aynı kaynak görüntüsünden çıkarılan `stack`, `components`, `api`, `database`, `limitations` alanlı mimari özeti sohbet modeline gönderilir. Olgular dosya/satır taşır; npm sürümleri bağımlılık bildirimi olarak etiketlenir ve çalışan sürüm sayılmaz. Özet, numaralı kaynak parçaları ve varsa Graphify ilişki kanıtları birlikte 40.000 karakter sınırına uyar; kesilen özet alanları ve kısmi kapsam belirtilir. Graphify kanıtı en fazla 6.000 karakter ve toplam bütçenin dörtte biridir; bu yüzden 20'den az ilişki sığabilir. Model çıktılarının kontrollü A/B değerlendirmesi ayrı görevdir.

[Resmî Graphify rehberine](https://github.com/Graphify-Labs/graphify) göre sunucuda Python 3.10+ ile `uv tool install graphifyy` veya `pipx install graphifyy` kullanılır. Tarayıcının bulunduğu bilgisayar yerine LLM Manager servisinin çalıştığı makineye kurun. Servisin PATH'inde `graphify` aranır; gerekirse Graphify kurulu Python yorumlayıcısını `LLM_GRAPHIFY_PYTHON` ile belirtin. Bu değere mutlak yol verin: göreli değer çalışma dizinine (Express entegrasyonunda helper klasörüne) göre çözülür; `python` gibi yalın komut adı PATH'te aranmaz. PATH/ayar değişince servisi yeniden başlatın. Çıkarımın süre sınırı varsayılan **5 dakikadır**; `LLM_GRAPHIFY_TIMEOUT_MS` (ya da `project.graphifyTimeoutMs`) ile 1 sn – 1 saat arası milisaniye verilebilir, geçersiz değer yok sayılır. Sınır aşılırsa harita `PROJECT_TOOL_TIMEOUT` ile hata durumuna geçer ve sohbet temel yönteme düşer. Eski 120 sn sınırı, 459 dosyalık bir Next.js projesinde 129–132 sn süren çıkarımı düşürüyordu. Bu bağlantı için `graphify install` ve sohbet içinde / komutu gerekmez.

Yalnız izin verilen kaynakların geçici kopyası `extract --code-only` ile taranır; canlı hedefe harita dosyası yazılmaz, model çağrısı yapılmaz. Harita sunucu belleğinde tutulur ve yeniden başlatmada kaybolur. Sunucu `project.graphify: false` ile aracı kapatabilir; `graphifyAutoDetect: false` PATH aramasını kapatır. Açık `graphify: { command, args }` veya `graphifyPython` yalnız sunucuda yapılandırılır; tarayıcı komut/yol seçemez. Graphify desteği hedef uygulama içindir; LLM Manager'ın kendi geliştirme haritaları geri eklenmedi.

1. İlk sekmede profili etkinleştirin; **Proje bilgileri → Projeyi tara** seçin.
2. Teknoloji, API, SQL kolonları ve dosya ilişkilerini dosya/satır kanıtlarıyla inceleyin. Tarama manifest çalıştırmaz ve gerçek DB'ye bağlanmaz.
3. Kaynak paylaşımını onaylayıp sohbet/plan/değişiklik isteyin. Sohbette seçili parçalar, motor görevinde kopyadan okunan dosyalar sağlayıcıya gönderilir.
4. Değişiklikte önce/sonra içeriklerini inceleyin; işlem onayını verip uygulayın. Onay her işlemden sonra sıfırlanır. Kaynak değişmişse `PROJECT_CONFLICT` ile durur. Dosya farkı içermeyen görev uygulanamaz (`PROJECT_NO_CHANGES`, 409); görevi kapatın. Motorun oluşturduğu ama desteklenmeyen tür, sır filtresi veya boyut sınırı nedeniyle farka alınmayan dosyalar görev kartında "Şu dosyalar değişikliğe alınmadı" uyarısıyla (`skippedFiles`, dosya yolu ve neden) listelenir; listeden fazlası varsa `skippedFilesTruncated` doğrudur.
5. Varsa hostun tanımladığı doğrulamayı ayrı onayla çalıştırın. Komut hedef klasörde değil, hazırlanan farkı içeren geçici kopyada çalışır; `node_modules`, `.env` ve canlı veri bulunmadığından bağımlılık isteyen kontroller başarısız olabilir. Uygulamadan önce veya sonra çalıştırılabilir; hedef dosyaların görev sürümüyle eşleşmesi gerekir. Gerçek çıkış kodunu kontrol edin. Bu kontrol hedefe uygulanmış dosyaları çalıştırmaz; başarısız doğrulama dosyaları otomatik geri almaz. Geri alma da dosya sürümü eşleşmesi ister.

En fazla 10 görev tutulur. Henüz uygulanmamış öneriler ve motor çıktısı **sunucu belleğindedir**; kapanınca gider. **Uygulanmış** görevlerin dosya farkı (önce/sonra içerik), proje kökü özetiyle kapsamlı ve profil anahtarıyla şifreli `<profil-dosyası>.tasks.enc` dosyasına yazılır; sunucu yeniden başlasa da görev "yeniden başlatmadan sonra geri yüklendi" notuyla listelenir ve **Geri al** yine dosya özetinin eşleşmesini ister (dosya elle değiştiyse `PROJECT_CONFLICT`). Geri yüklenen görevde doğrulama komutu çalışmaz, yalnız geri alma vardır. Geri alma veya **Görev kaydını kapat** kaydı dosyadan da siler; uygulanmış dosyalar kalır. Kayıt diske yazılamazsa uygulama başarılı sayılır ama yanıt `persisted: false` taşır ve uyarı gösterilir: bu görev yalnız sunucu yeniden başlayana kadar geri alınabilir. Özel/async host deposu `projectTasks` sağlamıyorsa kayıtlar yalnız bellektedir. Sohbetteki iş çıktısı öneri/dosya listesi/son bilinen etki/doğrulama/işlem izini korur. **Canlı görevi aç** mevcut sunucu kaydını yeniden denetler; geçmişi açmak dosya yazmaz veya komut çalıştırmaz. Yanıt alınamadığında işlem etkisi belirsizdir; otomatik yeniden uygulamayın.

**Eşzamanlılık:** Kaynaklı sohbetler dosya yazmaz; birbirleriyle ve süren tarama/görev işlemleriyle aynı anda çalışır. Tarama, görev hazırlama, uygulama, geri alma, komut ve görev kaydını kapatma sunucuda tek seferde bir tanedir; biri sürerken yenisi `409 PROJECT_BUSY` döner. Sohbette **Durdur** yalnız kendi isteğini keser. `POST /project/cancel` yalnız aynı yönetici kimliğinin başlattığı özel işlemi iptal eder ve `{ cancelled }` döndürür; sohbetleri ve başka yöneticinin işini etkilemez. Eşzamanlı sohbetler aynı chat kotasını paylaşır.

Uygulama yalnız kaynak dosyalarını değiştirir; paket kurulumu, migration, servis yeniden başlatma ve deployment ayrı süreçtir. Eski migration'ı değiştirmek yerine yeni dosya hazırlanabilir. Geçici kopyada `node_modules`, sırlar ve canlı veriler yoktur; çalışmayan kontrol başarı sayılmaz.

### Araçlar ve tarama kapsamı

Kaynak taraması ve bağlam seçimi yerleşiktir; Python veya harici analiz aracı gerektirmez. OpenCode yalnız plan/değişiklik görevleri için ayrı kurulmalıdır; `LLM_OPENCODE_PATH` / `project.opencodePath` ile yolu verilebilir. Görevin toplam süre bütçesi varsayılan 10 dakikadır (`LLM_OPENCODE_TIMEOUT_MS` / `project.opencodeTimeoutMs`, 1 sn – 1 saat); görevdeki her model isteği ayrıca profilin yanıt süresiyle sınırlıdır. Eskiden profil süresi bütün görevi kesiyordu. Eksikse model denemesi, tarama ve kaynaklı sohbet çalışır; motor görevleri hata verir.

`.env*`, anahtarlar, bağlantılı/ikili/üretilmiş dosyalar ve Git ignore kapsamı dışlanır. `node_modules`, `dist`, `coverage`, `obj`, `.git`, sanal ortam ve önbellek dizinleri her konumda; `data`, `build`, `out` yalnız proje kökünde dışlanır. `src/data/` veya `app/build/` gibi iç içe kaynak klasörleri ignore edilmemişse taranır. Taranan türler JS/TS, Vue/Svelte/Astro, HTML/CSS, JSON/YAML/TOML/XML, .NET (`.cs`, `.cshtml`, `.razor`, `.csproj`), Python, Go, Rust, Java/Kotlin/Scala (`.gradle`, `.kts`), PHP, Ruby, C/C++, Swift, Dart, Elixir (`.ex`, `.exs`), Lua, Terraform (`.tf`), SQL/Prisma/GraphQL/Proto, kabuk betikleri, şablonlar (`.ejs`, `.hbs`, `.jinja`) ve belgelerdir (`.md`, `.mdx`, `.txt`); `.env.example` gibi şablon dosyaları alınmaz. Varsayılan tarama: **2500 dosya, dosya başına 256 KiB, toplam 4 MiB**; `LLM_PROJECT_MAX_FILES`, `LLM_PROJECT_MAX_FILE_BYTES` ve `LLM_PROJECT_MAX_TOTAL_BYTES` (veya `project` seçeneği) ile büyütülebilir. Hazırlanan değişiklik kopyası da aynı sınırlarla taranır. Kısmi taramayla sohbet yapılır. Yalnız dosya başına boyut sınırını aşan dosyalar (ör. `pnpm-lock.yaml`, büyük wasm) atlandıysa plan/değişiklik görevi de hazırlanır: bu dosyalar geçici kopyaya alınmaz ve uygulama adımında üzerlerine yazılamaz (409). Dosya sayısı veya toplam boyut sınırı kaynak atladıysa (`limited: true`) motor görevi hazırlanmaz. Sohbet kaynak bütçesi **40000 karakter**; ilk üç uygun README/kılavuz/metin için sınırlı pay ayrılır. Plan/değişiklik görevlerinde seçim bütçesi **12000 karakter**dir; API/DB işaretleriyle motora verilen yerel bağlam en fazla 20000 karakterdir. Bütün proje her istekte gönderilmez; sır algılayıcı kusursuz değildir.

**Dışlanan kaynaklar ve nedenleri** bölümünde gizlilik, ignore, bağlantı, tür/kodlama veya boyut/sayı sınırı nedeniyle alınmayan kaynakları görebilirsiniz. Dizin kaydı içindeki tüm dosyaların sayıldığı anlamına gelmez. API envanteri `exclusions: [{ path, reason }]`, `exclusionCounts` ve `exclusionsTruncated` döndürür; ayrıntı listesi en fazla 200 kayıttır. Yollar göreli tutulur; güvenli gösterilemeyen veya anahtar biçimi içeren yollar listelenmez. Eşleşen sırın içeriği ve ham sistem hata metni bu özette bulunmaz. Eski kayıtta ayrıntı yoksa panel bunu belirtir.

Boş `ref('')`, boolean görünürlük durumu ve sınırlı kod referansları parola sanılmaz. Hesaplanan değerler (`process.env.X || process.env.Y`, `String(...)`, `crypto.randomBytes(...)`, `await vault.read(...)`), parametre/destructuring varsayılanları (`{ password = adminPassword }`) ve noktalı çeviri anahtarlarındaki boşluklu metinler (`"form.api_key": "API anahtarı"`) de sır sayılmaz; böylece kimlik doğrulama kodu sohbet kapsamından düşmez. Boş olmayan bir sabite geri dönen ifadeler (`env.X || 'varsayılan-değer'`) ve test dosyalarındaki sabit kimlik bilgileri Graphify/OpenCode/değişiklik akışlarında yine dışlanır. Doğrudan string parola/anahtar değerleri, dolu reactive parola başlangıçları ve kimlik bilgili DB bağlantıları dışlanır; kısa string değerler ve JSON anahtarları da denetlenir. Belge içindeki DB URL örnekleri otomatik maskelenmez: güvenli ayrım yapılamıyorsa dosyanın tamamı `secret` nedeniyle dışlanır. Salt-okunur **kaynaklı sohbet** tek istisnadır: yalnız atama biçimli satırlar (`password = "…"`, `apiKey: '…'`) yüzünden dışlanan dosya, eşleşen satırları `[GİZLENDİ]` ile değiştirilmiş (satır numaraları korunur) olarak sohbet bağlamına girer. Gerçek kimlik biçimi taşıyan dosya (özel anahtar, `sk-`/`AIza`/`ghp_`/`AKIA` anahtarları, kimlik bilgili DB URL) maskelenmez, tümüyle dışlanır; maskeden sonra hâlâ sır görünen dosya da öyle. Maskeli dosyalar envanterde `maskedFileCount` ile sayılır ve `secret` dışlama nedeniyle de listelenmeye devam eder; Graphify haritasına, OpenCode çalışma kopyasına ve değişiklik uygulamasına hiçbir koşulda girmez (maskeli içerik hedefe yazılamaz). Aynı içerik filtresi bu akışlarda aynen uygulanır.

Yerleşik analiz JS/TS importlarını, bazı JS/Python route işaretlerini, Next.js App Router `app/**/route.(ts|js)` dosyalarındaki `export async function GET/POST…`, `export const GET =` ve `export { handler as GET }` tanımlarını (uç nokta dosya yolundan türetilir: `app/api/ai/route.ts` → `/api/ai`; `(grup)` ve `@slot` klasörleri atlanır, `[id]`/`[...slug]` korunur), fetch çağrılarını ve SQL CREATE TABLE kolonlarını kaynak örüntülerinden çıkarır; dosya adı/içerik eşleşmeleri ve yerel ilişkiler bağlam sırasını belirler. İlgili bir komşu dosyaya tek sabit ek puan verir; çok yerden içe aktarılan yardımcı dosya bu yüzden soruyla ilgili dosyaların önüne geçmez. Aynı roldeki birebir aynı içerikli kopyalardan (ör. `sites-source/` ikiz ağacı) yalnız en sığ yoldaki gönderilir. `tools/`, `vendor/`, `third_party/` gibi bir klasörde kendi manifesti ile lisans dosyası ya da `bin/`/`dist/` klasörü olan paketlenmiş araç (ör. `tools/pnpm`) soru o aracın adını içermedikçe bağlama alınmaz. Her sohbet/görev kaynakları yeniden okur; eski revizyonla istek 409 verir. Statik örüntüler tam LSP, çalışma zamanı veya DB introspection değildir. Belgeler/geçmiş mesajlar talimat ya da dosya/komut yetkisi sayılmaz. Repomix, Cline, Aider ve DBHub ürünün etkin bileşenleri değildir.

## Entegrasyon

Ana uygulama klasöründe:

```sh
npm install github:sirrakadembasti/llm-manager express
npx llm-manager init
```

Sihirbaz türü bulur, değişiklikleri onayla uygular, doğrular ve sayfayı açar. `.gitignore`'a `data/`, `.env`, `.env.local`, `*.key` girdilerinden yalnız mevcut kurallarca (ör. `.env*`, `/data/`) kapsanmayanlar eklenir; girdiyi yeniden açan `!` kuralı varsa girdi eklenir. Doğrulama sunucusu `.env` içindeki `LLM_DATA_DIR` klasörünü kullanır. `--type`, `--force`, `-y`, `--no-open` seçenekleri vardır. `-y` doğrulama hatasında scaffold'u geri alır; ayrı onaylanan paket kurulumunun node_modules/lockfile değişikliği geri alma kapsamında değildir. Mevcut yardımcılar `--force` olmadan ezilmez; belirsiz girişe/çıktı klasörüne kod eklenmez. Derleyici yoksa kontrol atlanmış gösterilir; yardımcı derlenmesi hostun tam build kanıtı değildir.

```js
import express from 'express';
import { mountLLMManagement } from '@sirrakadembasti/llm-manager';
const app = express();
const llm = mountLLMManagement(app, {
  adminPassword: process.env.LLM_ADMIN_PASSWORD,
  adminUser: process.env.LLM_ADMIN_USER || 'admin',
  // Proje özelliği gerekmiyorsa bu alanı kaldırın.
  project: { root: '/absolute/target', commands: {
    test: { command: process.execPath, args: ['--test'], timeoutMs: 60000 }
  } }
});
app.listen(3000);
// Güvenilir sunucu kodunda: await llm.ask('Merhaba');
// Host kapanışında: await llm.close();
```

Framework bağımsız kullanım: `import { createLLMManager } from '@sirrakadembasti/llm-manager/core'`; yönetici oluşturup `ask()`, `stream()`, `fetch(Request)` veya `handle()` kullanın. `ask()`/`stream()`/`handle()` güvenilir host API'leridir; HTTP kimlik/yetki denetimini adaptör sağlar. `ask()` ve `stream()` HTTP sohbet kotasından (30/dk) muaftır ve kimliksiz HTTP istemcilerinin kovasını tüketmez; çağrı sıklığını kendi kodunuzda sınırlayın. Express host session için `requireAuth`, Web için `authorize(request)` verilebilir; yönetim `isAdmin === true` ister.

### Kaynaklı yanıt kalitesini karşılaştırma

Türkçe soru sözcükleri, alana bağlı olmayan genel bir sözlükle yaygın İngilizce kod adlarına eşlenir: kimlik/yetki (giriş → login, auth), iş akışı (talep → request, onay → approve), ticaret/stok (fatura → invoice, sipariş → order), uygulama katmanları (veritabanı → database, schema ve yaygın ORM adları; kontrolcü → controller) ve veri işlemleri (güncelle → update, sil → delete). Eşleme yalnız sorudaki sözcüğün karşılığını ekler; projenin teknoloji yığınını veya alanını tahmin etmez. Türkçe ekler tanınır, `sil`/`silah` gibi benzer sözcükler eşlenmez; `isteği` de `request` olarak eşlenir. "için, hangi, var, nerede, belirt, kaynak, bu, mi" gibi soru kalıbı sözcükleri arama terimi sayılmaz. Bu, kaynak bulmayı iyileştirir; yanıt doğruluğunu garanti etmez. Genel tanıtımda güncel belge/manifest ve LLM bağlantısı, tarihçe sorusunda etiketlenmiş eski belgeler beklenir. "Kaynaklarda görülen LLM entegrasyonunu da belirt" yönergesi sistem talimatına yalnız genel tanıtım sorularında eklenir; diğer sorular bu yönergeyi almaz.

Kontrollü A/B denemesinde aynı kaynak revizyonu, profil/model ve üretim ayarları kullanılır; geçmiş iki istekte de boştur. Kabul kaydı soru, yöntem, kaynak/profil revizyonu, kaynaklar, yöntem izi, sağlayıcının bildirdiği giriş/çıkış tokenleri ve süreyi taşır. Anahtar kaydedilmez. Ücretli çağrı kapsamı ayrıca onaylanır; bu kabulde otomatik tekrar ve yedek profil kapatılmıştır. Normal sohbetin tekrar politikası bu deney için değiştirilmez.

`tests/project-retrieval-quality.test.js` yedi soru türünü ve Next.js App Router örneğindeki iki soruyu ("Veritabanında hangi tablolar var?", "AI isteği hangi dosyada?"; çok içe aktarılan yardımcı, ikiz ağaç ve paketlenmiş araç içerir) iki yöntemle sınar; test yardımcısı atıfların gerçekten gösterilmiş satırlarda kaldığını kontrol eder. Satır kontrolü iddianın anlam bakımından doğruluğunu kanıtlamaz; tarihsel/güncel ayrımı, güncel entegrasyon kapsamı ve çalışma zamanı iddiaları ayrıca incelenir. Kaynak aralığı metadata'sı kesintisiz alıntı garantisi değildir. Daha uzun yanıt veya daha fazla ilişki tek başına başarı ölçütü değildir.

2026-10-29 ilk canlı çift gösterilmeyen ara satırları kapsayan birer atıf nedeniyle kabul edilmedi. Tek satır atıflarına sıkılaştırılan yönergeyle, ayrıca onaylanan ikinci çiftte temel yanıtın 41 ve Graphify yanıtının 37 atfı gösterilmiş satırlarda kaldı. İkisi de güncel LLM bağlantısını kapsadı; tarihsel kaynak kullanmadı ve PostgreSQL çalışma garantisi vermedi. İkinci çiftte temel yöntem 13.746 giriş / 1.119 çıkış tokeni ve 20.278 ms; Graphify 13.856 / 1.319 ve 22.484 ms kullandı. Graphify 14 ek dosya ve 20 ilişki sağladı. Süre yalnız sağlayıcı çağrısıdır; harita çıkarımı dahil değildir. Toplam dört çağrı yapıldı. Bu sınırlı kabul başka soru/sağlayıcılar için doğruluk, fiyat veya hız üstünlüğü kanıtlamaz; parasal fiyat hesaplanmadı.

Kalite testleri 23/23 geçti (yedi soru türü ve iki Next.js sorusu × iki yöntem, artı Next.js yolları dahil atıf/harita ve soru sözcüğü denetimleri). 2026-11-15'te derlenen host kurulum doğrulaması düzeltildikten sonraki seri kapsam koşusunda 652 testten 651'i geçti, başarısız test yok, 1 platform testi atlandı. Lint/typecheck/format geçti. Hedef uygulamanın tam testleri gerçek veriler yerine izole kopyada çalıştırılmalıdır; paket kurulumu ve hedef kabulü ayrıca doğrulanır.

### Desteklenen ortamlar

| Ortam | CLI türü | Bağlantı / kimlik sınırı | Ayrı Node süreci |
| --- | --- | --- | --- |
| Express | express | ESM/CJS/TypeScript; Basic/host session, chat Bearer; parser auth sonrası | Hayır |
| SPA | spa | HTTP helper; yalnız chat Bearer, üretimde kendi backend'iniz | Evet |
| Next.js | nextjs | App Router Node; yalnız sunucu importu; admin/host authorize | Hayır |
| Nuxt | nuxt | `server/utils/llm.js`; istemcide HTTP, sunucuda host kimliği | Hayır |
| SvelteKit | sveltekit | `src/lib/server/llm.js`, `+server.js`; ask rotası fetch politikasına delege | Hayır |
| Electron | electron | `userData/llm`, main/preload IPC; renderer admin parolası almaz | Hayır |
| Tauri | tauri | HTTP helper; Rust/Electron enjeksiyonu yok, chat Bearer | Evet |
| Fastify, Koa, Hono ve NestJS | fastify/koa/hono/nestjs | Otomatik enjeksiyon yok; doğrulanmış principal ile elle köprü | Hayır |
| Python | python | `llm_client.py`, `ask_llm()`; URL/token, 330 sn, tipli LLMError | Evet |
| .NET ve .NET Framework | dotnet | `LlmClient.cs`; URL/token, iptal/330 sn; .NET 4.0 ve modern hedefler | Evet |

Edge desteklenmez. Sunucusuz Node dağıtımında kalıcı ana uygulama deposu gerekir; Electron sürekli masaüstü ana süreci ister. SPA/Tauri/Python/.NET istemci olabilir, yönetim servisi sürekli Node ister. Gruplanmış framework'lerden tek CLI türü seçin. CJS helper senkron kurulur ve hostun 404 katmanından önce bağlanır.

Next.js için `serverExternalPackages: ['@sirrakadembasti/llm-manager']` gerekir; ayar yoksa `next build` paketi derlemeye katar ve başarısız olur. Sihirbaz dinamik config çalıştırmaz; herhangi bir adla tanımlanıp `export default` edilen literal nesneleri, tek satırlık yazımı ve `webpack(config) { … }` gibi metot kısayollarını düzenler. Config hiç yoksa onayla en küçük `next.config.mjs` oluşturur. Otomatik düzenlenemeyen veya ayarı içermeyen config doğrulamada **başarısız** (`next_external_package`) gösterilir. Next.js, Nuxt ve SvelteKit kurulumunda `.env` dosyasına mutlak `LLM_DATA_DIR` (proje kökündeki `data/`) yazılır; mevcut değer korunur. Böylece `.next/standalone` sunucusunun çalışma dizini değişse de profil, anahtar ve geçmiş build çıktısına yazılmaz. Sunucuya taşırken bu değeri kalıcı bir mutlak klasöre ayarlayın. Bu üç hostta yönetim uygulamanın kendi rotalarında sunulduğu için sihirbaz ayrı Express sunucusu açmaz ve Express kurmanızı istemez. Son adımda yönetim katmanı (parola, sayfa/API yolları, `LLM_DATA_DIR` ve şifreleme anahtarı) süreç içinde doğrulanır. Uygulama çalışıyorsa yönetim sayfası uygulamanın kendi adresinde de yoklanır (`.env` içindeki `PORT`, yoksa Next.js/Nuxt için 3000, SvelteKit için 5173) ve tarayıcı oraya açılır. Uygulama çalışmıyorsa sihirbaz başlatma talimatını ve adresi yazar. Önceki sürüm burada 8010'da ayrı bir Express sunucusu açıp açık bırakıyordu; bu, Next rotalarını değil o sunucuyu doğruluyordu. Üretilen Server Action host yetkisi kurulana kadar kapalıdır. Nuxt/SvelteKit sunucu modülleri istemci bileşenine taşınmaz. Electron `contextIsolation: true`, `nodeIntegration: false` kullanır; yalnız kendi loopback Basic challenge'ına parola verir, dış gezinmeyi engeller; mevcut preload korunur.

Python/.NET `LLM_MANAGER_URL` ve `LLM_CHAT_TOKEN` okur, `.env` yüklemez. Modern/.NET 4.5+ HttpClient ve `await LlmClient.AskAsync()`; .NET 4.0/net40/belirsiz eski hedefler C#4, HttpWebRequest/TPL ve `ContinueWith` kullanır. NuGet gerektirmeyen JSON/assembly yardımcıları üretilir; eski hedefte hostun tam runtime doğrulaması ayrıca gerekir.

### Yönetim yolu ve giriş

Kurulum **menü eklemez**. Önce `/llm` ve `/api/llm` denenir; sabit rota, dosya tabanlı sayfa veya statik dosya çakışmasında `/llm1` + `/api/llm1`, ardından `/llm2` + `/api/llm2` seçilir. Seçim hedef `.env` ve sır içermeyen `.llm-manager.json` dosyasına kaydedilir; tekrar kurulumda mevcut yol ve parola korunur. Express başlangıcında daha önce kayıtlı sayfa rotaları da kontrol edilir; kullanılan gerçek adresler `setupLLM(app)` sonucunun `pagePath` ve `apiPath` alanlarındadır. Özel yollar `--page-path /tools/llm --api-path /api/tools/llm` ile verilebilir; çakışırsa üzerine yazılmaz.

**Ayrı LLM girişi:** Rol sistemi olmayan uygulamalarda ve varsayılan kurulumda `--auth basic` kullanılır. Kullanıcı adı/parola önce hedef `.env`, ardından hedef `.env.example` ve paketle gelen `.env.example` varsayılanlarından alınır; kullanıcı adı yoksa `admin`, parola boşsa benzersiz rastgele parola üretilir ve yalnız `.env` içine yazılır. Örnek dosyadaki parola depoya girmiş olabileceği için yalnız en az 12 karakterse ve yer tutucu gibi görünmüyorsa (`change`, `example`, `password`, `parola`, `sifre`, `secret`, `placeholder`, `your`, `xxx`, `todo`, `admin` parçalarını içermiyorsa) kullanılır; aksi hâlde rastgele parola üretilir ve sihirbaz bunu bildirir. Hedef `.env`'deki mevcut parola ve açıkça verilen parola bu kurala tabi değildir. Terminal ortamı veya açık API seçenekleri çalışma anında `.env` değerlerinden önceliklidir. Tarayıcı Basic Auth penceresiyle giriş yapılır; paket örneğindeki parola boş bırakılır.

**Mevcut yönetici oturumu:** Otomatik bağlantı şu anda Express içindir. Adaptör önce hedef uygulamanın gerçek oturumunu doğrulamalı ve `req.user` üretmelidir. Örneğin mevcut Mimo Stok backend'inde `llm-auth.cjs` içeriği şu olabilir:

```js
module.exports = require('./src/middleware/auth').auth;
```

Ardından hedef backend klasöründe:

```sh
npx llm-manager init --type express --auth host --auth-module ./llm-auth.cjs --admin-roles admin
```

Yalnız `req.user.isAdmin === true`, izinli `req.user.role` veya izinli `req.user.roles` kabul edilir. Roller tam adlarıyla eşleşir; farklı yönetici rolleri `--admin-roles admin,owner` ile açıkça eklenir. Pasif/devre dışı kullanıcılar reddedilir. Adaptör bulunamazsa veya oturum doğrulanamazsa ayrı parolaya otomatik geçilmez. Sihirbaz bu modda ayrı sunucu başlatmaz; canlı doğrulamayı tamamlanmış saymaz. Hedefte yönetici, normal kullanıcı ve oturumsuz erişim ayrıca denenmelidir.

Programatik Express bağlantısı `@sirrakadembasti/llm-manager/integration` alt yolundaki `mountLLMIntegration(app, { cwd, authMode, requireAuth, adminRoles })` ile yapılır. `basePath: '/stok'` verilirse yönetim ve API adresleri bu genel öneki kullanır; proxy öneki siliyorsa host dispatch öncesinde geri koymalıdır. App ve Router üzerinde yol çakışmaları denetlenir. Bu yönetim adaptöründe chat Bearer erişimi ve herkese açık sağlık ucu kapalıdır; bütün panel/API erişimi seçilen yönetici girişine bağlıdır. Daha geniş sohbet politikaları için mevcut düşük seviye `mountLLMManagement` API'si kullanılır.

**Masaüstü ve eski/gömülü uygulamalar:** Node sunucusu barındıramayan uygulamada yönetim ekranı ayrı, sürekli çalışan Node servisinde açılır. Servis hedef `.env` bilgilerini ve seçilen yolları CLI üzerinden kullanır; uygulama HTTP istemcisiyle bağlanır. Python/.NET/Tauri şablonlarının istemci adresi seçilen API yoluna göre üretilir. Aynı domain altında `/llm` isteniyorsa reverse proxy bağlantısı ayrıca yapılır; yerel servis kurulması bu yönlendirmeyi kendiliğinden oluşturmaz. Electron'un izole ana süreç paneli ayrı bir şablondur; paketli/native dağıtımın ayrıca sınanması gerekir. Yönetici parolasını renderer veya tarayıcı paketine koymayın.

Sabit rota taraması bütün uygulamayı anlattığı anlamına gelmez: dinamik rotalar, proxy önekleri, iç içe router'lar ve özel middleware sırası hedefte doğrulanır. Bilinen Express bağlantısı JSON/cookie/session katmanlarından sonra, yakalanabilen genel rotalardan önce eklenir; `app = express()` noktası bulunamazsa dosyaya tahmini kod yazılmaz ve doğrulama elle bağlantı ister. Kurulum içindeki hata/ret sırasında journal dosyaları geri alır; npm bağımlılık kurulumu bu işlemin dışındadır. Eski helper'dan host moduna geçiş inceleme ve gerektiğinde `--force` ister. Paket yükseltmesi veya hedef uygulamanın güncellenmesi otomatik yapılmaz.

### Kurulumu yükseltme ve geri alma

Express ilk kapsamı tamamlanmıştır: menüsüz bağlantı, ayrı Basic veya mevcut yönetici oturumu seçimi, ayarlanabilir adres ve çakışma denetimi, kurulum doğrulaması ve journal ile geri alma. Hedefin oturum adaptörü açıkça verilir; rol isimleri tahmin edilmez. Host doğrulaması başarısız olduğunda Basic parolaya geçilmez.

Paket yükseltmesinden önce hedef `.env`, bağlantı dosyaları ve profil/geçmiş/anahtar üçlüsünü koruyun. Mevcut helper otomatik olarak ezilmez; inceleyip gerektiğinde `init --force` kullanın. Kurulum sırasında hata veya ret varsa journal yaptığı dosya değişikliklerini geri alır; npm kurulumu ve daha sonra ortaya çıkan çalışma hataları bu transaction kapsamında değildir. Başarılı paket güncellemesinden sonra hedef sunucuyu yeniden başlatın ve oturumlu/oturumsuz erişimi tekrar deneyin.

Özel proxy için sayfa kadar betiği, API'yi ve profil kaydını da doğrulayın. Mimo Stok kabulünde bunlar öneki koruyan ve soyan yerel HTTP proxy ile sınandı; bütün adayları yakalayan önceden kayıtlı dinamik rotada otomatik ekleme durduruldu. Native masaüstü paketleme ve kurumsal TLS/proxy kabulü ayrı dağıtım çalışmasıdır.

VPS veya kurum sunucusunda domainin `/llm`, `/llm/llm-ui.js` ve `/api/llm` istekleri aynı backend'e ulaşmalıdır; seçilmiş özel/numaralı yollar ve alt adres öneki de korunur. Domain zaten bütün istekleri backend'e aktarıyorsa ek kural gerekmeyebilir. Paket kurulumu proxy veya Windows/Linux servis kaydını kendiliğinden oluşturmaz. Dağıtım kabulünde HTTPS/çerez ayarları, admin/normal kullanıcı/oturumsuz erişim, tarama, profil kaydı, servis yeniden açılışı ve yükseltme/geri dönüş ayrıca denenir. Docker, systemd + Nginx/HTTPS ve Windows Server NSSM + IIS/HTTPS kurulumları 2026-11-09'da [dağıtım kabulü](#docker-ve-servisler) iş akışında geçti. Gerçek domain/genel sertifika ve gerçek VPS ağı (sağlayıcı güvenlik duvarı, DNS) kabulü henüz yapılmadı; CI kabulü bu senaryolar için garanti değildir.

### Özel depo

`store` metotları `T | Promise<T>` döndürebilir; dosya deposu asenkrondur. Güncellemede `id + revision`, silme/etkinleştirmede JSON `revision` zorunludur; karşılaştırma/yazma atomik olmalıdır. Eski kaydın açık `null` revizyonu ilk değişiklikte geçerli, eksik alan geçersizdir.

| Metot | Sözleşme |
| --- | --- |
| `list()` | `{version: 1, activeId, profiles}`; sırsız |
| `get(id)`, `getActive()` | İç profil: apiKey/transport dahil veya null; yalnız sunucu |
| `save(input)` | Genel profil; yeni kayıtta name/provider/model/baseURL/apiKey |
| `remove(id, revision)`, `activate(id, revision)` | Güncel liste; host remove `{ok:true}` da döndürebilir |
| `recordTest(id, status, expectedRevision, details)` | Genel profil; revizyon değiştiyse null; revision değiştirmez |

`status` passed/failed, `details` mode/durationMs/isteğe bağlı code içerir. [Async bellek örneği](../examples/memory-store.js) geçici ve tek süreçlidir. `testMessages`/`validateTestReply` iç profil alır; bu nesneyi loglamayın. İsteğe bağlı `store.assistantHistory.read(scope)` listeyi, `update(scope, mutate)` atomik güncel liste değişikliğinin sonucunu döndürür; mutate hata verirse yazılmamalıdır. Şifreleme, süreçler arası transaction ve yedekleme hostun sorumluluğudur. Çok kullanıcılı host her yöneticiye kararlı ve farklı `principal.id` sağlamalıdır.

## API ve sınırlar

Varsayılan sayfa `/llm`, API kökü `/api/llm`; `pagePath` / `apiPath` ile değiştirilebilir. Aşağıdaki yollar API köküne göredir. Yazma istekleri `X-LLM-CSRF: 1` ister. Bearer yalnız `POST /chat` içindir; diğer uçlar yönetici ister. `/health` sırsız ve herkese açıktır; `health: false` kapatır.

| İşlem | Yöntem / yol ve temel gövde |
| --- | --- |
| Katalog/profiller | `GET /catalog`, `GET /profiles` |
| Profil oluştur/güncelle/sil | `POST /profiles`, `PUT /profiles/:id`, `DELETE /profiles/:id` |
| Etkinleştir/test/modeller | `POST /profiles/:id/activate`, `POST /profiles/:id/test`, `GET /profiles/:id/models` |
| Önizleme/özet/sağlık | `POST /models/preview`, `GET /usage?month=YYYY-MM` (ay 01–12, aksi 400), `GET /health` |
| Model sohbeti | `POST /chat`: `{prompt}` veya `{messages}`, isteğe bağlı `stream: true` |
| Proje durumu/tarama/iptal | `GET /project`, `POST /project/scan`, `POST /project/cancel` |
| Kaynaklı sohbet | `POST /project/chat`: `{prompt, shareSources:true, revision?, history?, stream?}`; `stream:true` ile SSE (`meta` → `delta`… → `done`/`error`), yoksa JSON. `meta` olayı `sources`, `partial`, `revision`, `graphUsed`, `retrieval` taşır. Doğrulama, tarama ve revizyon hataları akıştan önce düz JSON döner. |
| Görev hazırla/listele/oku | `POST /project/tasks`: `{mode:'plan' veya 'change', prompt, shareSources:true, revision?, history?}`; `GET /project/tasks` ve `/:id` |
| Uygula/geri al/doğrula | `POST /project/tasks/:id/apply`, `/revert`, `/commands/:name`: `{approved:true, revision}` |
| Görevi kapat | `POST /project/tasks/:id/discard`: `{approved:true}` |
| Sohbet arşivi | `GET /assistant/sessions` → `{available,sessions:[{id,title,updatedAt,mode}],reason?}` |
| Arşiv oluştur/oku/güncelle/sil | `POST /assistant/sessions`: mode zorunlu; `GET /assistant/sessions/:id`; `PUT /:id`: tam içerik+revision; `DELETE /:id`: `{revision}` |

Arşiv POST 201 ve tam kayıt döndürür. Kayıt alanları `title, mode, profileId, system, contextId, modelContext, messages, outputs`; mesaj rolü user/assistant, durumu pending/completed/failed/cancelled. Tam tipler [core.d.ts](../types/core.d.ts) ve [project.d.ts](../types/project.d.ts) içindedir. Kapsam dışında/yok kayıt 404, eski revizyon 409 `ASSISTANT_CONFLICT`; özel history desteği yoksa liste available false, yazma 503 verir.

HTTP sohbet örneği (sunucuda `LLM_CHAT_TOKENS` tanımlı ve etkin profil varken):

```js
const response = await fetch('http://127.0.0.1:8010/api/llm/chat', {
  method: 'POST',
  headers: { Authorization: 'Bearer ' + process.env.LLM_CHAT_TOKEN,
    'Content-Type': 'application/json', 'X-LLM-CSRF': '1' },
  body: JSON.stringify({ prompt: 'Merhaba' })
});
const result = await response.json();
if (!response.ok) throw new Error(JSON.stringify(result));
```

`ask()` dize, `{raw:true}` ile usage/finishReason/profileId/duration sonucu döndürür. `stream()` AsyncIterable; HTTP SSE `delta`, `done`, `error` kullanır (proje sohbeti başına `meta` da gönderir). `done` gerçek `profileId`/`fallbackUsed` taşır. Bağlantı kopması veya `signal` sağlayıcı isteğini iptal eder; done olmadan bitiş başarı değildir. Hiç metin üretmeyen akış (boş içerik, ayrıştırılamayan JSON veya olaysız gövde) `done` değil, JSON yoluyla aynı `LLM_EMPTY_RESPONSE` (502, retryable) hatasıdır; ilk çıktıdan önce olduğu için tekrar ve yedek profil zinciri sürer. Kabul edilen kesilme (`acceptTruncated`) bunun dışındadır. Retry yalnız retryable hatada ilk çıktıdan önce çalışır; Retry-After/backoff ve bütün fallback'ler ilk profilin tek süre bütçesini paylaşır. `retry:false` kapatır; seçenek verilmediğinde `LLM_RETRY=false` ortam değeri de (CLI, Next.js helper ve diğer hostlarda `.env` ile) tekrarı kapatır. Gizli düşünce son yanıta eklenmez; filtre/kesilme ayrı hatadır.

| Ayar / kapsam | Varsayılan veya sınır |
| --- | --- |
| `limits` | maxMessages 100; maxChars 200000; maxSingleMessageChars 100000; maxBodyBytes 262144 |
| Mesaj | system/user/assistant; en az bir user |
| `timeoutMs` / `maxOutputTokens` | 120000 ms (5000–300000); 8192 (256–32768) |
| Üretim | temperature 0–2; topP 0–1; stop en çok 4 dize; responseFormat text/json |
| `thinking` | auto/enabled/disabled; modele göre tam kapama desteklenmeyebilir |
| `chatAccess` / `chatOverrides` | authenticated/admin/false; admin/all/none (varsayılan admin) |
| Kota | Chat 30/dk; test 10/dk; model/önizleme 10/dk; hatalı giriş 10/dk (iki adaptörde aynı kural: istemci kimliği varsa — Express `req.ip`, `fetch` için `getClientId` — sayaç dolunca o istemcinin doğru parolası dahil bütün denemeleri `Retry-After` süresince reddedilir; kimliği yoksa ortak sayaç ve kilitlenme yoktur, kimlik bilgisi taşıyan her doğrulama denemesi sıralı olarak `rateLimit.authDelayMs` (varsayılan 1000 ms) bekletilir, sıra 20'yi aşarsa 429 döner, daha önce doğrulanmış kimlik bilgisi 5 dakika beklemez; ilk girişte ilk istek bir saniye gecikir, aynı anda gelen yeni kimlik bilgili istekler sırayla bekler; `fetch` hostlarında `getClientId` vermeniz önerilir) |
| Sağlayıcı çıktısı / kısa test | JSON 2 MiB, SSE 8 MiB; quick test en çok 20 sn/512 token |
| Proje isteği | Prompt 10000 karakter; kaynaklı sohbet geçmişi en çok 12, görev geçmişi 10 mesaj; mesaj başına 10000 karakter |
| Değişiklik / motor köprüsü | 100 dosya, 2 MiB önce/sonra; 40 sağlayıcı isteği, istek 1 MiB, yanıt 8 MiB |

Proje chat/tasks mevcut chat kotasını paylaşır. Kota anahtarı host `clientKey` veya Web `getClientId(request)`, sonra `principal.id`, yoksa ortak anonim kimliktir. Express `req.ip` değerini bağımsız sunucuda `trustProxy` / `LLM_TRUST_PROXY` belirler; kendi Express uygulamanıza bağlıyorsanız `trust proxy` ayarı hostun sorumluluğudur. Ters vekil arkasında bu ayar yoksa bütün istemciler vekilin adresiyle tek sayaç ve kota paylaşır, tek kişinin yanlış denemeleri herkesi kilitler. 429 `Retry-After` taşır; `rateLimit:false` kapatır. Kotalar süreç içidir, dağıtık maliyet tavanı değildir.

Amaçlar `quick | diagnostic | default`. MiMo auto modunda `purpose: 'diagnostic'` ve `purpose: 'quick'` düşünmeyi kapatır; `purpose: 'default'` model varsayılanını korur. MiMo quick testi açık thinking seçimini de kapatır. Test geçmesi üretim uygunluğu garantisi değildir.

## Güvenlik

### Güvenlik mimarisi ilkeleri

**Korunan varlıklar:** sağlayıcı/şifreleme anahtarları, yönetici kimliği, sohbet/kaynak içerikleri ve kullanım kayıtları. **Sır sızıntısını önleme:** genel profiller `hasApiKey` gösterir; iç get/getActive sonuçları yalnız sunucuda kalır. AES-256-GCM 12 bayt IV ve 16 bayt tag kullanır. `redact()` logları maskeler; `logContent: false` sabittir ve içerik günlüğü açılamaz.

| Tehdit | Mevcut kontrol / kalan sorumluluk |
| --- | --- |
| Sunucu tarafı istek sahteciliği (SSRF) | HTTPS, DNS/soket özel IP filtresi, yönlendirme reddi. LAN için açık allowedPrivateHosts; proxyUrl/LLM_HTTPS_PROXY durumunda uzak DNS nedeniyle bilinen/açık allowedHosts listesi gerekir. |
| Siteler arası istek sahteciliği (CSRF) | Yazma başlığı, CORS, CSP/X-Frame-Options. Host kendi session/SameSite ve uçlarını korur. |
| Kimlik bilgisi ve sır sızıntısı | Basic/host admin ile chat Bearer ayrıdır. Tarayıcı/masaüstüne gömülü token herkese açıktır; üretimde kendi backend'inizi kullanın. |
| Yetkisiz erişim | Web auth yapılandırılmamışsa AUTH_NOT_CONFIGURED ile kapalıdır. insecureNoAuth yalnız açık yerel tercihtir. Dış ağda TLS, güçlü parola ve servis hesabı kullanın. |
| Kaynak tüketimi ve maliyet istismarı | Gövde/mesaj/token/süre/çıktı sınırları, kota ve iptal; admin override. Sağlayıcı maliyet raporu ayrıca izlenmelidir. |
| Dosya ve model talimatları | Açık kök, realpath/symlink/ignore/sır kontrolleri; model çıktısı güvenli metindir. Paylaşım ve hedefe yazma ayrı onay ister. |

Vite geliştirmesi localhost:5173 kullanabilir; diğer SPA/Tauri origin'leri açık verilmelidir. Sihirbaz `*` kabul etmez; CLI wildcard yalnız sohbet için, credentials olmadan işler. Admin sırrı istemciye verilmez. Eksik origin ile `-y` CORS açmaz. Ortam/sır dosyalarını Git dışında tutun.

OpenCode temiz HOME/env, rastgele loopback parolası ve geçici köprü tokenıyla çalışır; gerçek API anahtarı ana süreçte kalır. Plugin/skill, LSP, bash, dış dizin, paylaşım ve snapshot kapalıdır. İzinler **OS sandbox değildir**; araç ve host komutları servis hesabı yetkileriyle çalışır. Komutlar hostun adlandırdığı command/args listesindendir, shell false kullanır. Araç kullanım maliyeti mevcut chat usage sayacına eklenmez.

Revizyon, kilit ve atomik tek dosya yazımı yerel bütünlüğü destekler; NFS/SMB, çok dosyalı ACID, atomik compare-and-swap veya çöküş sonrası kalıcı geri alma garantisi yoktur. İş çıktıları istemci kaynaklı tarihsel verilerdir; değiştirilemez audit günlüğü veya komut yetkisi değildir.

### Tedarik zinciri

Tehdit: kötücül bağımlılık, kilit dosyası, CI eylemi veya yayıncı kimliği bütün varlıkları etkileyebilir. **Mevcut kontroller:** runtime `undici`, isteğe bağlı peer `express`; `npm ci` package-lock.json bütünlüklerini kullanır; CI `npm audit --omit=dev` geliştirme bağımlılıklarını kapsamaz. `npm pack --dry-run`/izin listesi gerçek env, veri ve test dosyalarını dışlar. CI eylemleri sürüm yorumlu tam commit SHA'larına sabitlidir; iş akışı yalnız `contents: read` izniyle çalışır ve checkout depo belirtecini saklamaz (`persist-credentials: false`). CI `npm audit signatures` ile kurulan paketlerin kayıt imzalarını ve varsa köken kanıtlarını doğrular. `tests/supply-chain.test.js` sabitlenmemiş eylemi, geniş izni, kilit dosyasında npm kaydı dışı kaynağı veya `sha512` bütünlüğü olmayan paketi reddeder. `.github/dependabot.yml` eylem SHA'larını ve npm bağımlılıklarını haftalık güncelleme PR'larıyla izler; bu PR'lar da aynı CI'dan geçer. `undici` ve `express` büyük sürümleri yok sayılır: undici 8 Node 22.19+ ister (paket 22.12+ destekler), `express` geliştirme bağımlılığı Express 4 testleri içindir ve Express 5 `express5` takma adıyla sınanır. Aynı test, runtime bağımlılıklarının `engines.node` alt sınırının paketinkinden yeni olmasını da reddeder; CI en yeni Node 22 ile koştuğu için bu kırılma başka türlü görülmez. Geliştirme bağımlılıklarında yaması yalnız yeni büyük sürümde olan açıklar gerektiğinde `package.json` `overrides` ile kapatılır; şu an override yoktur (eslint 10.15.0 `minimatch` 11'i kendisi ister). Test, kilit dosyasında bilinen açığın yamasından eski `minimatch`/`body-parser`/`cross-spawn` sürümünü reddeder. CI'daki `npm audit --omit=dev` yalnız paketle giden bağımlılıkları denetler; geliştirme açıkları yerelde `npm audit` ile izlenir. Yayın iş akışı (2026-11-29) `.github/workflows/publish.yml` olarak eklendi ama henüz çalıştırılmadı: yalnız elle tetiklenir, varsayılan `dry_run` hiçbir şey yayımlamaz; `verify` işi sürüm eşleşmesini, lint, tip, biçim, paket içeriği, `npm audit`, imza denetimi ve tam testi çalıştırır; `publish` işi (`id-token: write` yalnız burada, `npm-publish` ortamı, gerçek yayın yalnız `main`) `npm publish --provenance` kullanır. Kimlik doğrulama `oidc` (trusted publishing, npm CLI 11.5.1+ ve Node 22.14+ ister) ya da `token` (`NPM_TOKEN`, ilk yayın için) olabilir.

**Planlanan kontroller (uygulanmadı):** yayıncı/kaynak politikası, yayımlanan pakette köken kanıtı (iş akışı hazır, ama henüz hiç yayın yapılmadı) ve çıktı imzalama. Audit ve imza denetimi bilinen açıkları ve kayıt bütünlüğünü denetler; bağımlılığın güvenilir olduğunu garanti etmez.

### Güvenlik açığı bildirme

Sır/istismar ayrıntısını açık issue'da paylaşmayın; [özel GitHub bildirimi](https://github.com/sirrakadembasti/llm-manager/security/advisories/new) veya `sirrakadembasti@users.noreply.github.com` adresine `[SECURITY VULNERABILITY] llm-manager` konusuyla bildirin. Etki, tekrar adımları, commit/sürüm, OS ve Node sürümünü ekleyin. Hedef alındı bildirimi 48 saat, ön değerlendirme 5 iş günüdür; açıklamayı düzeltmeyle koordine edin.

Mevcut destek politikası: **1.x.x desteklenir; <1.0 desteklenmez**. Yerel 2.0.0 yayımlanmamıştır; yayımlanmış 2.x sürümünün kanıtı değildir. Bu durum ek bakım veya eski sürüme düzeltme taşıma taahhüdü eklemez. Geliştirme sürümündeki açıkları da özel kanallardan bildirin.

## Yedekleme ve sorun giderme

**Birlikte saklayın:** `data/llm-profiles.json`, varsa `data/llm-profiles.json.assistant.enc` ve yanındaki `data/llm-profiles.json.assistant.enc.sessions/` klasörü, `data/llm-profiles.json.tasks.enc` ve yanındaki `.tasks.enc.sessions/` klasörü, `data/llm-encryption.key`. Dizin dosyası kayıtları, klasör içeriği kayıt gövdelerini taşır; ikisi birlikte saklanmalıdır (yalnız dizin dosyasını geri yüklemek kayıtları okunamaz bırakır). Özel profil yolunda geçmiş ve görev kaydı `<profil-dosyası>.assistant.enc` ve `<profil-dosyası>.tasks.enc` olur. Tek bir kayıt dosyası bozulursa yalnız o sohbet listede görünmez, diğerleri okunur; bozuk dosya silinmez. Anahtar kaybı profilleri, geçmişi ve görev kayıtlarını çözülemez bırakır; bozuk dosyayı koruyun, boş depoyla ezmeyin. Profil `.bak`, döndürme veri `.bak` ve `.old-*` anahtar yedekleri eşleşen takım hâlinde saklanmalıdır. Normal sohbet yazıları ayrı `.bak` üretmez; anahtar döndürme geçmiş ve görev kaydı yedeklerini (her kayıt dosyası için `.bak` dahil) de alır.

```sh
npx llm-manager key rotate
npx llm-manager export --out yedek.json --password yedek-parolasi
npx llm-manager import yedek.json --password yedek-parolasi
```

**Döndürmeden önce** bütün depo süreçlerini durdurun ve üç dosyayı yedekleyin. Profil/geçmiş kilitlenip yazmadan önce çözülür; ikisi yeni anahtarla şifrelenir. Eski veriler `.bak`, eski anahtar `llm-encryption.key.old-<tarih>-<kimlik>` olur. Bozuk geçmiş işlemi durdurur; normal yazma hatasında veriler geri alınır. Sistem çökmesinde çok dosyalı atomiklik yoktur; profil/geçmiş yedeklerini eşleşen eski anahtarla birlikte geri yükleyin.

Anahtar önceliği: açık `encryptionKey` > `LLM_CONFIG_ENCRYPTION_KEY` > anahtar dosyası. Varsayılan setup legacy `.env` anahtarını dosyaya taşır; `.env` değişmez. `writeEnv: true` eski uyumluluk yoludur. Döndürme sonrasında açık/env anahtarını yeni değere güncelleyip süreçleri yeniden başlatın; CLI `.env` dosyasını güncellemez. Export/import yalnız **profil** taşır, sohbet arşivini içermez. Yedek parolası `--password`, yoksa `LLM_BACKUP_PASSWORD`, o da yoksa `LLM_ADMIN_PASSWORD` değerinden alınır ve dışa aktarımda en az **12 karakter** olmalıdır (dosya düz API anahtarlarını içerir; geri yükleme eski, kısa parolalı yedekleri kabul eder); yönetici parolasından ayrı yedek parolası için `LLM_BACKUP_PASSWORD` tanımlayın.

| Belirti / kod | Yapılacak işlem |
| --- | --- |
| auth.failed / 401 | Yönetici adı/parolası ve tarayıcı Basic önbelleğini kontrol edin; ilk anonim istek de bunu üretebilir. |
| STORE_DECRYPT_FAILED / ASSISTANT_STORE_FAILED | Eşleşen anahtarı ve veri dosyasını geri yükleyin; eski env anahtarı dosyanın önüne geçebilir. Yeni anahtar eski veriyi kurtarmaz. Disk/izin de kontrol edilmelidir. |
| STORE_CORRUPT / STORE_VERSION_UNSUPPORTED | Dosyayı koruyun; uyumlu sürüm veya eşleşen sağlam yedek kullanın. |
| STORE_LOCKED / PROFILE_CONFLICT / ASSISTANT_CONFLICT | Kilidi/revizyonu kontrol edin; ekrandaki kaydedilmemiş metni dışa aktararak güncel kaydı açın. Çöküşten sonra aynı PID yeniden kullanılırsa (ör. Docker), süreç başlangıcından önce yazılmış kilit bayat sayılıp otomatik temizlenir. |
| LLM_REQUEST_REJECTED / LLM_PROVIDER_ERROR (HTTP 4xx/5xx) | Yönetici yanıtındaki `providerMessage` sağlayıcının hata metnini (`tür: mesaj`) gösterir: yanlış model adı, kota, eksik izin gibi nedenleri ayırt etmek için okuyun. Gövdenin ilk 2 KiB'ından alınır, anahtar/belirteç biçimleri `[REDACTED]` yapılır, en çok 300 karakterdir. Yalnız yönetici (`isAdmin`) yanıtına ve akış hata olayına girer; Bearer sohbet istemcisi genel mesajı görür. |
| PROJECT_CONFLICT / PROJECT_PARTIAL_APPLY | Güncel kaynakları yeniden tarayın; kısmi uygulamada dosyaları elle karşılaştırın. |
| PROJECT_NO_CHANGES | Görev dosya değişikliği önermedi; görevi kapatıp isteği netleştirin. |
| MESSAGES_INVALID / BODY_INVALID / BODY_TOO_LARGE | Mesaj/JSON biçimini veya boyutunu düzeltin; 400/413. Host parser daha küçük sınır koyabilir. |
| 429 / 504 / 499 | Retry-After bekleyin; süreyi/araç durumunu kontrol edin; 499 iptaldir. |
| Node kurulu ama npm bulamıyor | Windows cmd.exe PATH sınırı 8191 karakterdir; eski geçici girdileri temizleyip terminali yenileyin. |

Dosya izinleri (0600) Windows'ta uygulanmaz; `data/` klasörünü yalnız uygulama kullanıcısının erişebileceği bir konuma koyun ve NTFS ACL verin. POSIX'te dosya/dizin izinlerini de sınırlandırın. Şifreli/çevrimdışı yedek kullanın; anahtar arşivini herkese açmayın.

## Dağıtım ve ayarlar

Üretimde TLS ters vekili, servis hesabı ve kalıcı veri dizini kullanın. Ağa açık CLI en az **12 karakter** parola ister. Parolayı komut satırı/kabuk geçmişi yerine servis ortamında tutun. Sağlık: `curl -f http://127.0.0.1:8010/api/llm/health`; ok/version/hasActiveProfile/requestId döner, canlı sağlayıcı başarısını kanıtlamaz. `usageLog:true` veya `LLM_USAGE_LOG=true` aylık içeriksiz JSONL (`usage-YYYY-MM.jsonl`; `dataDir`, yoksa profil dosyasının klasörü, o da yoksa `data/`) ve admin `/usage` açar; `chat.completed` başarı/hata/iptal/erken yineleyici dönüşü dahil mantıksal isteği bir kez kaydeder, bilinmeyen usage null'dır.

| Ayar | Kapsam |
| --- | --- |
| LLM_ADMIN_USER / LLM_ADMIN_PASSWORD | Kullanıcı varsayılan admin; parola gerekli |
| LLM_AUTH_MODE / LLM_HOST_AUTH_MODULE / LLM_ADMIN_ROLES | Init ve Express entegrasyonunda basic/host, oturum adaptörü ve izinli yönetici rolleri |
| LLM_PAGE_PATH / LLM_API_PATH | Init, Express entegrasyonu ve CLI yönetim yolları; sihirbaz çakışmada numaralı yol seçer |
| HOST / PORT / LLM_DATA_DIR | CLI: 127.0.0.1 / 8010 / ./data; bayraklar öncelikli. `npm start` örneği yalnız PORT'u doğrudan okur. |
| LLM_CONFIG_PATH / LLM_CONFIG_KEY_PATH / LLM_CONFIG_ENCRYPTION_KEY | Açık dosya yolları / 32 bayt hex veya base64 anahtar |
| LLM_CHAT_TOKENS / LLM_ALLOWED_ORIGINS | Chat Bearer listesi / açık CORS origin listesi |
| LLM_TRUST_PROXY | Yalnız CLI/bağımsız sunucu (`trustProxy`, `--trust-proxy`): Express `trust proxy`. Varsayılan kapalı, `X-Forwarded-For` yok sayılır. Nginx/IIS gibi **tek** ters vekil arkasında `1`; zincir için adres listesi veya adı (`127.0.0.1,loopback`). `true` her başlığa güvenir; doğrudan erişilebilen sunucuda istemci kendi IP'sini uydurup hatalı giriş ve sohbet kotasını atlatır, kullanmayın. |
| LLM_ALLOW_LOCAL_HTTP / LLM_HTTPS_PROXY / LLM_USAGE_LOG | true ile yerel HTTP istisnası / proxy / true ile kullanım kaydı |
| LLM_PROJECT_ROOT / LLM_OPENCODE_PATH / LLM_GRAPHIFY_PYTHON | Kaynak kökü / OpenCode motor yolu / isteğe bağlı Graphify kurulu Python yorumlayıcısının mutlak yolu |
| LLM_PROJECT_MAX_FILES / LLM_PROJECT_MAX_FILE_BYTES / LLM_PROJECT_MAX_TOTAL_BYTES | Tarama sınırları: dosya sayısı (varsayılan 2500; 1–20000), dosya başına bayt (262144; 1–8 MiB), toplam bayt (4 MiB; 1–64 MiB). Pozitif ondalık tam sayı olmayan veya üst sınırı aşan değer yok sayılır, varsayılan kalır. Toplam sınır kadar kaynak bellekte okunur ve plan/değişiklik görevinde geçici kopyaya alınır; gereksiz büyütmeyin. `project` seçeneğindeki `maxFiles`/`maxFileBytes`/`maxTotalBytes` aynı sınırlardır. |
| LLM_GRAPHIFY_TIMEOUT_MS | Graphify çıkarım süre sınırı, ms (varsayılan 300000; 1000–3600000) |
| LLM_OPENCODE_TIMEOUT_MS | OpenCode plan/değişiklik görevinin toplam süre bütçesi, ms (varsayılan 600000; 1000–3600000); tek model isteği profil yanıt süresiyle sınırlı kalır |
| LLM_RETRY | `false` sağlayıcı tekrarını kapatır (`retry` seçeneği verilmediyse) |
| LLM_BACKUP_PASSWORD | CLI export/import yedek parolası; yoksa LLM_ADMIN_PASSWORD kullanılır |

Her giriş noktası her değişkeni otomatik okumaz. CLI bayrakları `--host`, `--port`, `--data-dir`, `--user`, `--password`, `--chat-token`, `--cors`, `--trust-proxy`, `--project-root`; tümü için `--help`.

LAN host izinlerini programatik `allowedPrivateHosts` seçeneğiyle verin; önceki belgede anılan `LLM_ALLOWED_PRIVATE_HOSTS` mevcut kod tarafından okunmaz. Proxy için ek `allowedHosts` verilebilir. Kaynak kökü ve araçlar core tarafından env'den çözülebilir; paket entegrasyonunda açık seçenekler kullanılabilir.

### Docker ve servisler

```sh
docker build -t llm-manager .
docker run -d --name llm-manager --restart unless-stopped -p 8010:8010 -v llm_data:/data -e LLM_ADMIN_PASSWORD llm-manager
```

Önce kabukta parolayı tanımlayın. İmaj `node:22-alpine`, non-root `node`, `/data` volume ve healthcheck kullanır; Express'i kilit dosyasındaki sürümle kurar (`scripts/docker-runtime-deps.mjs` Express'i imaj içinde çalışma bağımlılığına taşır, geliştirme araçları budanır). Önceki imaj Express'i `NODE_ENV=production` altında `npm install --no-save` ile kurmaya çalışıyordu; Express bir geliştirme bağımlılığı olduğundan atlanıyor ve kapsayıcı açılışta "Express önkoşulu eksik" hatasıyla çöküyordu; hatayı ilk dağıtım kabulü koşusu buldu. CMD host/port/data değerlerini açık verir: `0.0.0.0:8010`, `/data`. Portu değiştirirken CMD ve healthcheck'i birlikte uyarlayın. Compose/Kubernetes'te aynı imajı Secret/env, kalıcı volume/PVC ve `/api/llm/health` yoklamasıyla çalıştırın; NFS/SMB ortak dosya deposu yerine uygun host store seçin. OpenCode imaja otomatik kurulmaz; bağlı proje kökünü ayrıca mount edin, `data` dizinini kaynak kökü yapmayın.

| Servis | Asgari kurulum |
| --- | --- |
| PM2 | `pm2 start node_modules/@sirrakadembasti/llm-manager/bin/llm-manager.js --name llm-manager`; cwd'yi `.env` olan hosta ayarlayın, `pm2 startup` talimatını uygulayın, `pm2 save`. |
| systemd | WorkingDirectory host, EnvironmentFile host/.env, User ayrı servis hesabı; ExecStart mutlak node + paketin bin/llm-manager.js yolu; Restart=on-failure, TimeoutStopSec=15. Nginx/IIS arkasındaysa `.env` dosyasına `LLM_TRUST_PROXY=1` ekleyin (vekil `X-Forwarded-For` göndermelidir). `systemctl daemon-reload`, enable --now; journalctl ile izleyin. |
| Windows/NSSM | `nssm install LLMManager 'C:\Program Files\nodejs\node.exe'`; AppDirectory host, AppParameters paketin mutlak CLI yolu. Boşluklu yolu tırnaklayın, servis hesabı/ACL ve otomatik başlangıç ayarlayın. Ek ortam için AppEnvironmentExtra mevcut sistem ortamını korur. |

**Dağıtım kabulü iş akışı** (`.github/workflows/deploy-acceptance.yml`) bu kurulumları GitHub'ın Linux ve Windows Server makinelerinde gerçekten kurar ve `scripts/acceptance/deploy-check.mjs` ile dışarıdan sınar: Docker imajı (root olmayan kullanıcı, healthcheck, `docker restart` ve kapsayıcı yeniden oluşturulunca `/data` volume'unun korunması); ayrı servis hesabıyla systemd + Nginx ve yerel CA sertifikalı HTTPS (HTTP→HTTPS yönlendirmesi, `/stok/llm` önekli ikinci kurulum, `systemctl restart`, `kill -9` sonrası `Restart=on-failure`, 15 sn içinde düzgün kapanış); Windows Server'da NSSM servisi + IIS (URL Rewrite/ARR ters vekil, kendinden imzalı HTTPS bağlaması, servis/IIS yeniden başlatma ve çöken sürecin geri gelmesi). Her senaryoda oturumsuz/yanlış parolayla 401, oturumlu sayfa/betik/API, CSRF başlığı olmayan yazmanın 403 alması ve sahte anahtarlı kabul profilinin yeniden başlatmadan sonra korunması denetlenir; model çağrısı yapılmaz, parola her koşuda rastgele üretilip günlükte maskelenir. İş akışı yalnız elle çalışır (`gh workflow run deploy-acceptance.yml --ref <dal>` veya GitHub'da Actions → Dağıtım kabulü → Run workflow); zamanlanmış, etiket veya PR tetikleyicisi yoktur. Dockerfile, servis talimatları veya kabul betikleri değişince elle çalıştırılmalıdır. Gerçek domain/genel sertifika ve gerçek VPS ağı bu kabulün kapsamı dışındadır.

CLI/örnek SIGINT/SIGTERM kapanışı en fazla **10 saniye** sürer; servis yöneticisi daha uzun süre tanımalıdır. Programatik bağımsız sunucuda `handleSignals: true`, gömülü host kapanışında `await instance.close()` kullanın. `close()` aktif işi/motoru/köprüyü iptal eder, sahipli geçici kopyaları temizler; arşivi silmez. Windows zorla sonlandırmada cleanup çalışmayabilir; POSIX süreç grubu SIGTERM sonrası SIGKILL ile, Windows çocukları taskkill /T /F ile kapatılır.

## Geliştirme ve mimari

| Konum | Sorumluluk |
| --- | --- |
| `src/core.js`, `src/index.js`, `src/server.js` | Framework bağımsız yönetici; Express adaptörü; ortak bağımsız sunucu |
| `src/runtime.js`, `transports/`, `providerTransport.js` | OpenAI/Anthropic/Google dönüşümleri, retry/SSE, DNS/SSRF/proxy taşıması |
| `src/profileStore.js`, `store/`, `assistant/` | Şifreli profil/geçmiş, kilit/revizyon, session API |
| `src/project/` | Güvenli envanter/analiz/bağlam; workspace/process; relay/opencode/tasks; changes/commands |
| `src/init/`, `bin/` | Proje algılama, şablon, journal/geri alma, doğrulama, CLI |
| `src/integration.js`, `src/integration/` | Express yönetici girişi ve çakışmasız yönetim yolu seçimi |
| `public/` | Profil UI; chat-client, assistant-history-ui, project-ui. Betikler tek korumalı UI asset'inde birleşir. |
| `types/`, `examples/`, `tests/`, `scripts/`, `.github/` | Tipler, çalışır örnekler, davranış testleri, isteğe bağlı araçlar, CI |
| `docs/` | Bu tek kılavuz ve küçük tarihsel kabul betiği |
| `data/`, `node_modules/`, `.git/` | Aktif veri/anahtarlar; bağımlılıklar; sürüm geçmişi. Geçici dosya sanıp silmeyin. |

### Kalite doğrulama komutları

```sh
npm ci
npm test
npm run lint
npm run typecheck
npm run format:check
npm run test:coverage
npm audit --omit=dev
```

Seri koşuda seçenekler dosyalardan önce gelir: `node --test --test-concurrency=1 tests/*.test.js tests/**/*.test.js`. Kapsam eşikleri satır %80/dal %70; CI Linux/Windows/macOS × Node 22/24 matrisi tanımlar ve Ubuntu + Node 22 işinde testleri `npm run test:coverage` ile bu eşiklere göre çalıştırır, diğer işler `npm test` kullanır. Gerçek motor kabulü `scripts/check-project-assistant.mjs` ile sentetik kaynak/anahtar ve yerel sağlayıcı kullanır; araçlar ayrıca kurulu olmalıdır. Testler aktif veri yerine izole dizin kullanmalı; .NET SDK kontrollerinde `DOTNET_ADD_GLOBAL_TOOLS_TO_PATH=false` korunmalıdır.

### Standart commit biçimi

Bir görev bir commit; feat/fix/docs/test/refactor/chore ve kısa amaç başlığı, ör. `fix(store): geçmişi yeni anahtarla şifrele`. Önce davranış testi yazın; API değişince tipleri ve bu kılavuzu güncelleyin. Her commit/push öncesi README başta olmak üzere tüm Markdown belgelerini (`git ls-files "*.md"`) değişiklikle karşılaştırın; test sayıları, özellik açıklamaları ve doğrulanmış durum satırları güncel değilse önce belgeyi güncelleyin. Core Express bağımsız, araç importları gerektiğinde yüklenir kalmalı; yeni runtime bağımlılığı zorunluysa gerekçelendirin. Kullanıcı değişikliklerini koruyun. Test geçmesi commit/push/yayın/sürüm artırma yetkisi vermez. İstekte sorun, çözüm, doğrulama ve sınırları yazın; değişiklik/karar kayıtlarını bu belgenin sonunda tutun.

### 2.0 geçişi ve alt yollar

Eski `llm-manager` paketini kaldırın, scoped import kullanın ve dosya deposunu await edin. `detectProjectType`, `detectEntryFile`, `formatVerificationReport` 2.0'da kökten kaldırılmıştır; yerine:

```js
import { detectProjectType, detectEntryFile, formatVerificationReport } from '@sirrakadembasti/llm-manager/init';
```

Kökteki async `runInteractiveInit`, `probeAndOpenBrowser`, `initLLMProject`, `verifyIntegration`, `injectIntoEntryFile` bir uyumluluk sürümü için deprecated köprülerdir. Eski purpose manager → diagnostic, production → default birer uyarıyla eşlenir; eski generate bayrakları iletilmez. `getErrorMessage` ikinci parametresi dili değiştirmez. CLI/veri/anahtar dosyaları korunur.

| İçe aktarma | Amaç |
| --- | --- |
| `@sirrakadembasti/llm-manager` | Express ve temel API |
| `@sirrakadembasti/llm-manager/core` | Framework bağımsız çekirdek/depo |
| `@sirrakadembasti/llm-manager/server` | Bağımsız sunucu |
| `@sirrakadembasti/llm-manager/integration` | Açık basic/host girişiyle menüsüz Express yönetim bağlantısı |
| `@sirrakadembasti/llm-manager/init` | Algılama, kurulum, doğrulama ve geri alma |
| `@sirrakadembasti/llm-manager/setup` | Anahtar ve profil yedekleri |
| `@sirrakadembasti/llm-manager/runtime` | Üretim ve hata sınıflandırma |
| `@sirrakadembasti/llm-manager/transport` | Güvenli sağlayıcı HTTP taşıması |
| `@sirrakadembasti/llm-manager/errors` | Tipli hatalar |

## Geçmiş ve belge özetleri

### Değişiklik özeti

| Tarih / durum | Sonuç |
| --- | --- |
| 2026-10-19 / 1.0.0 | İlk bağımsız core/Express/CLI, sağlayıcı kataloğu ve şifreli profiller. |
| 2026-10-20–27 / 2.0 geliştirme | Çoklu framework init, async/host store, tipler, transportlar/SSE/retry/fallback, güvenlik/kota/loglar, dağıtım/CI; Türkçe arayüz. YH1/YH2 kartları kapatıldı. |
| 2026-10-28 / `29066dc`, `b73f5d6` | Proje Asistanı, OpenCode, onaylı değişiklik/geri alma; birleşik sohbet ve şifreli kalıcı geçmiş. |
| 2026-10-29 / `6acce05` | Anahtar döndürmeye sohbet eklendi; normal yazma hatasında geri alma. Graphify değerlendirilip ek tarama maliyeti nedeniyle entegrasyonu, ayarları ve harita çıktıları kaldırıldı. Kaynak seçimi yerleşik analizi kullanır. |
| 2026-10-29 / `7a7d531` | Menüsüz kurulum; `/llm`, `/llm1`, `/llm2` yol seçimi; ayrı parola veya açık Express yönetici oturumu; mevcut ayarları koruma ve geri alma. Mimo Stok bağlantısı hedef depoda `ffdb82b` ile kaydedildi. |
| 2026-10-29 proje kökü düzeltmesi | Express hedef `.env` proje ayarı aktarılır; göreli kök helper klasörüne göre çözülür. Stokta frontend/backend/belgeleri içeren kök bağlandı; pasif düğmenin bekleme imleci düzeltildi. |
| 2026-10-29 hedef Graphify desteği | Hedef uygulama için isteğe bağlı ilişki analizi, panelde seçim/kurulum rehberi, güncel haritayla sohbet/görev bağlamı geri eklendi. LLM Manager'ın kendi harita çıktıları geri eklenmedi. |
| 2026-10-29 ilk P0 görevi | Kaynaklı sohbette açık temel/Graphify seçimi; yanıt bazında yöntem, geçiş nedeni, revizyon ve ek dosya katkısı; şifreli geçmişte izinli alanlarla kalıcılık. |
| 2026-10-29 kaynak otoritesi ve mimari | Altı kaynak rolü, güncel belge/manifest önceliği, soru amacı ve Türkçe kod kavramları; toplam bütçe içinde kaynaklı mimari özeti. |
| 2026-10-29 ilişki, gizlilik ve kalite kabulü | En fazla 20 ilişki kanıtı, ortak revizyon denetimi, güvenli dışlama nedenleri ve literal sır ayrımı. Dört onaylı canlı çağrının ikinci çiftinde atıf/kapsam kabulü; 17 kalite testi. |
| 2026-11-05 / `a6a83af` ve belge düzeltmesi | `LLM_ALLOWED_PRIVATE_HOSTS` ortam değişkeni koddan kaldırıldı; LAN izni yalnız `allowedPrivateHosts` ile verilir. Doğrulama komutunun geçici kopyada çalıştığı, görev bağlam bütçesi, Graphify Python yolu ve yedek parolası kaynağı kodla eşitlendi. |
| 2026-11-05 tarama kapsamı | `data`, `build`, `out` dizin engeli proje köküyle sınırlandı; iç içe kaynak klasörleri tarama, sohbet ve onaylı değişiklik kapsamına girer. |
| 2026-11-06 genel Türkçe kod sözlüğü | Hedef uygulamaya özgü kavram eşlemeleri (talep → prisma/schema, teslim → print) kaldırıldı; yerine alandan bağımsız Türkçe → İngilizce yazılım sözlüğü geldi. |
| 2026-11-06 eşzamanlı sohbet | Kaynaklı sohbet genel işlem kilidinden ayrıldı; özel işlemler sıralı kalır, iptal yalnız sahibinin işlemini durdurur. Arayüzde **Durdur** sohbet isteğini doğrudan keser. |
| 2026-11-06 macOS/Windows geçici dizin düzeltmesi | Graphify ve görev çalışma alanı geçici dizini gerçek yola çevrilir; macOS `/var` bağlantısı ve Windows kısa TEMP adlarında Graphify sonucu artık reddedilmez. |
| 2026-11-06 kapsam denetimi | Kapsam yeniden ölçüldü (satır %94,71 / dal %87,65); CI'nin Ubuntu + Node 22 işi %80/%70 eşiğini zorunlu denetler. |
| 2026-11-06 sır filtresi yanlış alarmları | Canlı denemede `src/core.js` dahil 9 gerçek kaynak dosyasının sır sanıldığı görüldü. Hesaplanan değerler, parametre varsayılanları ve çeviri metinleri artık dışlanmıyor; depo taramasında alınan dosya 134'ten 140'a çıktı, sabit kimlik bilgisi içeren dosyalar dışlanmaya devam ediyor. |
| 2026-11-08 saha testi düzeltmeleri | pdf-to-onlinequiz (Next.js 16) üzerindeki saha testinde bulunan yüksek önemli dört hata giderildi: Next config düzenleyicisi gerçek yazımları tanır ve doğrulama eksik ayarı yakalar; Next/Nuxt/SvelteKit veri klasörü mutlak `LLM_DATA_DIR` ile sabitlenir; Graphify envanter dışı düğümleri atlar; boyutu aşan tek dosya plan/değişiklik görevlerini kapatmaz. |
| 2026-11-08 saha testi orta önemli düzeltmeler | pdf-to-onlinequiz (Next.js 16) denemesinden: metinsiz SSE akışı `LLM_EMPTY_RESPONSE` verir ve yedek profil zinciri sürer; ilişki puanı dosya başına tek ek puanla sınırlandı, birebir ikiz kopyalar ve paketlenmiş araçlar (`tools/pnpm`) bağlam bütçesini tüketmez, Türkçe soru kalıbı sözcükleri terim sayılmaz; App Router `route.(ts|js)` dosyaları API envanterine `kind:'route'` olarak girer; LLM entegrasyonu yönergesi yalnız genel tanıtım sorularında gönderilir. |
| 2026-11-08 init proje kökü | Kurulum sihirbazı `.env` dosyasında yoksa `LLM_PROJECT_ROOT` yazar (helper'ı içeren git deposunun köküne göre göreli; depo yoksa `.`); mevcut değer ezilmez, geri alma satırı kaldırır. `.env` içindeki değer artık `init`'in yeniden çalıştırılmasını engellemez. |
| 2026-11-08 geliştirme audit | Geliştirme bağımlılıklarındaki 5 `npm audit` bulgusu kapatıldı: test Express 4'ünün `body-parser` 1.20.9'a yükseldi (GHSA-27r3-jxmh-p828), eslint'in `minimatch` bağımlılığı `overrides` ile 11.0.5'e çekildi (GHSA-g3hv-75wg-m249). eslint aynı 183 dosyayı aynı sonuçla denetler. |
| 2026-11-08 undici 7.30.2 | Runtime bağımlılığı `undici` 7.30.2'ye yükseltildi (redirect/önbellek ve SRI güvenlik düzeltmeleri; Node desteği değişmedi). undici 8 ve `express` 5 Dependabot PR'ları kapatıldı; büyük sürümleri yok sayılır. CI eylemleri `actions/checkout` v7.0.1 ve `actions/setup-node` v7.1.0 SHA'larına güncellendi. |
| 2026-11-08 tedarik zinciri | CI eylemleri tam commit SHA'larına sabitlendi, iş akışı izni `contents: read` ile sınırlandı, checkout belirteci saklanmıyor; CI `npm audit signatures` koşar; Dependabot eylem ve npm güncellemelerini izler; `tests/supply-chain.test.js` bu kuralları ve kilit dosyası kaynağını/bütünlüğünü denetler. |
| Bu belge düzenlemesi | 11 Markdown belgesi incelenip güncellendi; tekrarları kaldırılarak bu kılavuzda birleştirildi. Ayrı plan/politika/kılavuz kopyaları kaldırıldı. |
| 2026-11-09 dağıtım kabulü yalnız elle | Kullanıcı kararıyla `deploy-acceptance.yml` haftalık, `v*` etiketi ve PR tetikleyicileri kaldırıldı; iş akışı yalnız `workflow_dispatch` ile çalışır. `tests/deploy-acceptance.test.js` başka tetikleyici eklenirse başarısız olur. |
| 2026-11-09 dağıtım kabulü | `deploy-acceptance.yml` Docker, systemd + Nginx/HTTPS ve NSSM + IIS/HTTPS kurulumlarını GitHub makinelerinde gerçekten kurup `scripts/acceptance/deploy-check.mjs` ile sınar. İlk koşunun bulduğu hata düzeltildi: Docker imajı Express'i `NODE_ENV=production` altında atladığı için açılmıyordu; artık kilit dosyasından kurulup çalışma bağımlılığına taşınır. |
| 2026-11-15 derlenen hostta kurulum doğrulaması | Next.js/Nuxt/SvelteKit sihirbazı 8010'da ayrı Express sunucusu açmaz ve Express istemez; yönetim katmanını süreç içinde doğrular, çalışan uygulamada yönetim sayfasını yoklar ve tarayıcıyı oraya açar. `secrets_ignored` doğrulaması `.env*`, `/data/` gibi kapsayan `.gitignore` kurallarını kabul eder (önceki düzeltmeyle eksik satır eklenmediği için yanlış başarısız sonuç verebiliyordu). |
| 2026-11-15 saha testi küçük kusurları | Var olmayan veya kendini gösteren yedek profil reddedilir, silinen profil yedek listelerinden çıkar; yalnız adres değişince hata adresi anar; `/usage` ayı 01–12 denetler; Proje Asistanı yanıtları `requestId` taşır; dosya farkı olmayan görev `PROJECT_NO_CHANGES` ile uygulanmaz; OpenCode görev bütçesi profil süresinden ayrıldı (`LLM_OPENCODE_TIMEOUT_MS`, varsayılan 10 dk); istemci kimliği olmayan hostlarda başarılı istek ortak hatalı giriş sayacını sıfırlamaz; `LLM_RETRY=false` tekrarı kapatır; init doğrulama sunucusu `LLM_DATA_DIR` kullanır; `.gitignore`'da zaten kapsanan desenler (`.env*`, `/data/`) tekrar eklenmez. |
| 2026-11-15 derlenen hostta proje kökü ve Graphify süresi | Yeniden sınamada `LLM_PROJECT_ROOT=.` Next standalone üretiminde build klasörünü (0 dosya) tarıyordu: sihirbaz Next.js/Nuxt/SvelteKit'te kökü artık mutlak yazar, mevcut göreli değeri aynı klasörü gösteren mutlak yola çevirir. Graphify varsayılan süre sınırı 120 sn'den 5 dk'ya çıktı; `LLM_GRAPHIFY_TIMEOUT_MS` / `project.graphifyTimeoutMs` ile ayarlanır. |
| 2026-11-17 kilit PID yeniden kullanımı | Çöküş sonrası aynı PID'i alan süreç, kendi başlangıcından önce yazılmış kilidi bayat sayıp temizler; depo kalıcı `STORE_LOCKED` durumunda kalmaz. |
| 2026-11-17 Express `Retry-After` | Express adaptörü kota 429 yanıtında `Retry-After` başlığını gövdedeki `retryAfterSec` ile gönderir; Web adaptörüyle aynı davranış. |
| 2026-11-18 OpenCode köprüsü akışı | Köprü sağlayıcı yanıtını akışla iletir: yanıt artık 2 MiB'de kesilmez, gerçek sınır belgedeki 8 MiB'dir ve ilk parçalar motora gecikmeden ulaşır. |
| 2026-11-18 atlanan dosya uyarısı | Görev yanıtı ve arayüz kartı, motorun oluşturduğu ama filtreye takılıp farka alınmayan dosyaları neden bilgisiyle bildirir; eskiden sessizce düşüyordu. |
| 2026-11-18 Graphify revizyon damgası | Tarama sürerken gelen kaynaklı sohbet, Graphify haritasını daha yeni bir revizyonla damgalayamaz; harita taramanın başladığı revizyonu taşır ve sonraki sohbet eskimiş haritayı kullanmaz. |
| 2026-11-18 gövdedeki `signal` alanı | HTTP sohbet isteğinin JSON gövdesindeki `signal` alanı `AbortSignal` değilse yok sayılır; iptal bağlantı/taşıma sinyaliyle yapılır. Eskiden bu alan 400 yerine 502 `LLM_PROVIDER_ERROR` üretiyordu. Süreç içi çağrılarda gerçek `AbortSignal` ve `ask()`/`stream()` `signal` seçeneği aynen çalışır. |
| 2026-11-18 sır filtresi yanlış alarmı | Satır başındaki `password = a.b.c;` gibi noktalı referans atamaları kod sayılır (`src/init/interactive.js` artık bağlama girer). `"hunter2"`, `PASSWORD=hunter2`, `password = hunter2;` ve noktalı ama `;` ile bitmeyen `PASSWORD=my.secret.pass` hâlâ dışlanır. Test dosyalarının sentetik kimlik bilgileri yüzünden dışlanması ayrı bir karardır ve değişmedi. |
| 2026-11-19 test dosyalarının maskeli sohbeti | Yalnız atama biçimli sır satırları yüzünden dışlanan dosyalar (çoğunlukla sentetik test kimlik bilgileri) kaynaklı sohbette `[GİZLENDİ]` satırlarıyla görünür; Graphify, OpenCode ve değişiklik akışları değişmedi. Gerçek anahtar/özel anahtar/DB URL biçimi taşıyan dosyalar tümüyle dışlanır. Envanter `maskedFileCount` döndürür. |
| 2026-11-19 yapılandırılabilir tarama sınırları | Görev akışında hazırlanan kopya artık hostun tarama sınırlarıyla taranır (varsayılan 4 MiB üstü projede "Hazırlanan değişiklik tarama sınırını aşıyor" hatası kalktı). `LLM_PROJECT_MAX_FILES`, `LLM_PROJECT_MAX_FILE_BYTES`, `LLM_PROJECT_MAX_TOTAL_BYTES` ortam değişkenleri CLI, `npm start` ve sihirbaz kurulumlarında da sınırı ayarlar. |
| 2026-11-19 yeni dosya türleri | `.cshtml`, `.razor`, `.astro`, `.mdx`, `.dart`, `.scala`, `.ex`, `.exs`, `.lua`, `.tf`, `.gradle`, `.kts`, `.ejs`, `.hbs`, `.jinja` taranır. Sır filtresi her türün sözdiziminde sınandı; Gradle'ın komut biçimli kimlik bilgisi (`storePassword 'x'`) artık sır sayılır. Sabit parola içeren dosya yine dışlanır (kaynaklı sohbette maskelenir). |
| 2026-11-19 şablon ve tipli bildirim referansları | Jinja/Twig `{% set password = env.PASS %}`, Handlebars `{{> db password=dbPassword}}` ve Dart/Kotlin `final|val password = a.b["X"]` gibi referans atamaları kod sayılır. `"hunter2"`, `12345`, `"abc" ~ x` gibi değerler, `PASSWORD=hunter2` ve bildirimsiz düz yazıdaki `set password = hunter2` hâlâ sır sayılır. |
| 2026-11-20 ortak hatalı giriş politikası | Express ve Web (`fetch`) adaptörü aynı kuralı (`src/authLimit.js`) kullanır. İstemci kimliği varsa sayaç dolunca doğru parola da reddedilir; kimliği yoksa ortak sayaç kilidi kalktı, doğrulama denemeleri sıralı gecikme alır (`rateLimit.authDelayMs`), yönetici kilitlenmez. |
| 2026-11-20 ters vekil güveni | Bağımsız sunucu ve CLI için `trustProxy` / `--trust-proxy` / `LLM_TRUST_PROXY` eklendi. Varsayılan kapalı; `1` (atlama sayısı) veya adres listesi verilince hatalı giriş ve sohbet kotası istemci başına ayrılır. Geçersiz değer sunucuyu başlatmaz. |
| 2026-11-20 ask() ve stream() kotası | `ask()` ve `stream()` artık HTTP sohbet kotasından muaftır (davranış değişikliği). Önceden dakikada 30'dan fazla çağrı `RATE_LIMITED` alıyor ve kimliksiz HTTP istemcileriyle aynı kovayı paylaşıyordu. HTTP istekleri kendi kotasına tabi kalır. |
| 2026-11-20 Anthropic düşünme bütçesi | Uyarlamalı olmayan Claude modelinde `thinking: 'enabled'` iken hesaplanan bütçe API'nin asgari değerinin (1.024 token) altına inecekse (ör. hızlı testin 512 tokenlik çıktı sınırı) `thinking` alanı isteğe konmaz; önceden istek 400 ile reddedilip profil testi başarısız görünüyordu. Asgari bütçe Anthropic belgesinden doğrulandı, canlı çağrı yapılmadı. |
| 2026-11-20 içerik filtresi redleri | Gemini `RECITATION`, `PROHIBITED_CONTENT`, `BLOCKLIST`, `SPII` (ve görsel/istem tarafı `IMAGE_SAFETY`, `MODEL_ARMOR`, `JAILBREAK`) bitiş nedenleri ile aday döndürmeyen `promptFeedback.blockReason` yanıtı ve Anthropic `stop_reason: "refusal"` artık `LLM_CONTENT_FILTERED` (422, yeniden denenmez) döner; önceden boş yanıt sayılıp aynı istek yeniden gönderiliyor ve yedek profile geçiliyordu. Bitiş nedeni adları Google ve Anthropic belgelerinden doğrulandı, canlı çağrı yapılmadı. |
| 2026-11-20 sağlayıcı hata metni | Sağlayıcı 4xx/5xx döndürdüğünde gövdedeki `error.type`/`error.message` maskelenip 300 karakterle sınırlanarak yönetici yanıtına `providerMessage` olarak eklenir; önceden yalnız "Sağlayıcı HTTP 400 döndürdü" görünüyordu. Bearer sohbet istemcisi yanıtında alan yoktur. |
| 2026-11-20 model kuralları kataloğa taşındı | Taşıma kodundaki model adı düzenli ifadeleri (`gpt-6`, `claude-…-5-5`, `gemini-3`, `gemini-2.5-pro` vb.) ve sağlayıcı kimliği dalları `providers.json` içine (`tokenField`, `streamUsage`, `thinkingStyle`, `modelFamilies`) taşındı. İstek gövdeleri değişmedi; tek fark önek eşleşmesinin sınırıdır (`gpt-60` gibi uydurma adlar artık aileye girmez). Katalogda olmayan model için ek alan gönderilmez. |
| 2026-11-20 kaynaklı sohbet akışı | `POST /project/chat` gövdesinde isteğe bağlı `stream: true`: önce `meta` (kaynaklar, revizyon, getirme izi), ardından model `delta`/`done` olayları; iki adaptör de `meta` olayını yazar. Arayüz yanıtı akışla gösterir, durdurma ve bağlantı kopması sağlayıcı isteğini keser, akış yarıda koparsa o ana kadarki metin korunur ve yanıt başarısız işaretlenir. `stream` verilmeyen istek eski JSON biçimini döndürür. |
| 2026-11-21 Express akış hata olayı ve Gemini Flash‑Lite bütçesi | Express adaptörünün akış `error` olayı da maskeli `providerMessage` alanını yalnız yönetici yanıtında taşır (önceden yalnız `fetch` adaptöründe vardı). Gemini 2.5 Flash‑Lite için hesaplanan düşünme bütçesi asgari değerin (512) altına inecekse (ör. hızlı testin 512 tokenlik sınırı) `thinkingConfig` gönderilmez; asgari değer Google belgelerinden doğrulandı, canlı çağrı yapılmadı. |
| 2026-11-21 eski model temizliği (katalog 2026.11) | Gemini 3 altı modeller için kurallar kaldırıldı (`gemini-2.5-pro`, `gemini-2.5-flash-lite` ve `minThinkingBudget`); Gemini taşıması katalogda olmayan modele ne açma ne kapatma için `thinkingConfig` göndermez, yalnız 3 ve üzeri `thinkingLevel` alır. OpenAI o-serisi (`o1`–`o9`) önekleri aileden çıkarıldı (`gpt-5` kuralı güncel gpt-5.6 için korundu). Groq'tan `llama-3.3-70b-versatile` ve `llama-3.1-8b-instant` (Groq kapanış tarihi 2026-08-16), Cohere'den `command-a-03-2025` çıkarıldı. Tarihler sağlayıcı belgelerinden (arama özetleri üzerinden) alındı; canlı çağrı yapılmadı. |
| 2026-11-21 eski Claude ve Cohere temizliği | Anthropic taşımasındaki elle `budget_tokens` kolu kaldırıldı: Claude 3.x emekli, Sonnet 4/Opus 4/Opus 4.1 emekli, Sonnet 4.5 2026-11-30'da kapanıyor ve 4.7+ bu alanı zaten reddediyor; katalogda olmayan Claude modeline `thinking` gönderilmez, `temperature`/`top_p` korunur (önceden düşünme açıkken atlanıyordu). Cohere `command-r-plus-08-2024` ve `command-r-08-2024` öneri listesinden çıkarıldı (Ağustos 2024 çıkışlı); model kimliği elle girilebilir. |
| 2026-11-21 geri alma kaydı kalıcılığı | Uygulanmış proje görevlerinin dosya farkı şifreli `<profil-dosyası>.tasks.enc` dosyasına yazılır; sunucu yeniden başlasa da görev geri yüklenir ve geri alınabilir (özet eşleşmesi yine şart). Geri yüklenen görevde doğrulama komutu çalışmaz. Geri alma veya kaydı kapatma dosyadan siler. Anahtar döndürme üçüncü dosyayı da yeniden şifreler. Kayıt yazılamazsa uygulama başarılı sayılır ve `persisted: false` döner. |
| 2026-11-27 sohbet geçmişi okuma önbelleği | Sohbet geçmişi ve görev arşivi depolaması çözülmüş içeriği dosya kimliği (mtime, boyut, inode) değişmedikçe bellekte tutar; değişmemiş dosya her istekte yeniden çözülmez, başka süreç yazarsa dosya yeniden okunur. Önbellek anahtar eksikliği denetimini atlatmaz (anahtar kaybolursa okuma yine hata verir). Dosya biçimi değişmedi. |
| 2026-11-29 sohbet başına dosya | Sohbet geçmişi ve görev kaydı artık kayıt başına şifreli dosyada (`<dizin dosyası>.sessions/<kapsam özeti>/<kimlik>.enc`); `.assistant.enc` ve `.tasks.enc` yalnız kimlik dizinidir ve yazımın tamamlanma noktasıdır. Eski tek dosya (sürüm 1) okunur ve ilk yazımda yeni düzene geçirilir, eski dosya `.v1.bak` olarak kalır. Geri dönüş: sunucuyu durdurup `.v1.bak` dosyasını `.assistant.enc` (veya `.tasks.enc`) adına kopyalayın ve `.sessions/` klasörünü kaldırın. Anahtar döndürme bütün kayıt dosyalarını önce çözer, biri bozuksa hiçbir dosyayı değiştirmez. Ölçüm (50 sohbet × 200 KiB, bu makine): tek sohbet kaydı ≈ 190–240 ms → ≈ 47 ms; soğuk ilk okuma ≈ 115 ms → ≈ 290–330 ms. Özel depo yalnız `read`/`update` sağlıyorsa çalışmaya devam eder. |
| 2026-11-29 tarayıcı duman testi | Yeni geliştirme bağımlılığı `playwright-core` (tam sürüm sabit, paketle gitmez, tarayıcı indirmez). `tests/browser/ui-smoke.browser.js` sahte sağlayıcı ve geçici veriyle gerçek sunucuyu başlatır, Chrome ile akışı yürütür: `npm run test:browser`. `npm test` ve kapsam koşusuna girmez; CI'da yalnız Ubuntu + Node 22 işinde adım olarak koşar ve tarayıcı yoksa orada başarısız olur. Yerelde Chrome yoksa atlanır (`LLM_BROWSER_PATH` ile yol verilebilir). |
| 2026-11-29 npm yayın iş akışı | `.github/workflows/publish.yml` eklendi: yalnız `workflow_dispatch`, varsayılan `dry_run=true`, `verify` işi tam doğrulama, `publish` işi `--provenance` ile yayın (`id-token: write` yalnız bu işte, `npm-publish` ortamı, gerçek yayın yalnız `main`). `tests/supply-chain.test.js` "yazma izni yok" kuralına yalnız bu dosyadaki `id-token: write` için istisna eklendi; `tests/publish-workflow.test.js` yapıyı sabitler. Henüz çalıştırılmadı, hiçbir şey yayımlanmadı. |
| 2026-11-29 ortak erişim kararı | Yetki, CSRF ve kapalı sohbet kararları `src/accessPolicy.js` içinde tek işlevde (`evaluateAccess`); Express ve Web (`fetch`) adaptörü aynı yanıtı verir. Sıra: yetki (403) → CSRF (403) → sohbet kapalı (404). Davranış değişiklikleri: (1) sohbet kapalıyken `X-LLM-CSRF` başlığı olmayan istek Express'te de 403 `CSRF_REQUIRED` alır (önceden 404); (2) yalnız yöneticiye açık sohbette Express yanıtı artık `code: "FORBIDDEN"` taşır; (3) sohbet jetonuyla yönetici yoluna gidildiğinde iki adaptör de "Yalnız sohbet yetkisi var." der (Web önceden "Yönetici yetkisi gerekli." diyordu); (4) Web'de sohbet jetonu `POST /chat/` (sondaki eğik çizgi) ile de çalışır, Express'te zaten çalışıyordu; (5) Web'de kapalı sohbet kararı gövde işlemeden önce verilir (Express'te zaten öyleydi); (6) yönetici olmayan özel kimlikler `GET /chat` için Express'te de 403 alır. |
| 2026-11-27 HTTP adaptörü ortak kodu | Express ve Web (`fetch`) adaptörünün SSE serileştirmesi (`src/sse.js`) ve kimlik kapısı (`src/authLimit.js`: hatalı giriş sayacı, 401/429 içeriği) tek yerde toplandı; `chatCompletion` içindeki akışlı ve akışsız yedek-profil döngüsü seçenek, yeniden deneme ve yedek günlüğü yardımcılarını paylaşır. Davranış değişmedi; iki adaptör için `tests/adapter-parity.test.js` eşdeğerlik tablosu eklendi. |
| 2026-11-27 görev arşivi uyarısı | Okunamayan görev arşivi (anahtar uyuşmazlığı, bozuk dosya) hâlâ yeni görevleri engellemez ve kayıtlar yüklenmez; artık süreç başına bir kez `project.archive.unreadable` uyarısı yazılır (yalnız hata kodu/adı, arşiv içeriği veya ileti metni yok). |
| 2026-11-27 model listesi (katalog 2026.11) | `claude-fable-5-2` eklendi (düşünme `claude-fable-5-1` ile aynı aile: her zaman açık/adaptif, kapatma gönderilmez; `claude-fable-5-1` kapanış duyurusu olmadığından kaldı). MiniMax `MiniMax-M3.1-Flash` resmî adı olan `MiniMax-M3.1-Flash-Preview` ile değiştirildi; Together listesinden belgede bulunamayan `Qwen/Qwen3.8-Flash` çıkarıldı. Diğer sağlayıcıların listeleri belge/arama özetiyle teyit edildi; canlı çağrı yapılmadı. |
| 2026-12-04 geliştirme bağımlılıkları | eslint 10.15.0'a yükseldi (Dependabot PR 50); eslint artık `minimatch` ^11.0.5 istediği için `package.json` `overrides.minimatch` kaldırıldı (kilit dosyasında `minimatch` 11.0.9 kaldı). eslint üzerinden gelen `cross-spawn` 7.0.6 (Windows'ta batch dosyası çalıştırırken komut enjeksiyonu, GHSA-ghv9-86vm-4v8m) kilit dosyasında 7.1.2'ye yükseltildi ve `tests/supply-chain.test.js` yamasız sürümü reddeder. Yalnız geliştirme bağımlılıkları; paketle giden kod değişmedi. |
| 2026-12-05 kurulumda giriş dosyası bağlantısı | `init` giriş dosyasına import/require satırını yalnız üst düzey (girintisiz) deyimlerin altına ekler. Önceden çok satırlı `import { … } from` bloğunun içine satır yazılıyordu (Express ESM, SPA/Next.js `.jsx`/`.tsx`, Electron; sözdizimi denetimi yakalayıp geri alma soruyordu) ve CommonJS'te bir rota fonksiyonu içindeki son `require` satırının altına yazılıp `setupLLM(app)` en üst düzeyde tanımsız kalıyordu (denetimden geçip uygulama açılışta düşüyordu). `tests/init-wizard.test.js` üç durumu sınar. |
| 2026-12-05 yönetim arayüzü çeviri parametreleri | Arayüzün çeviri yardımcısı (`t()`, `public/llm-ui.js`) parametreleri tek geçişte ve olduğu gibi yerleştirir. Önceden profil adındaki `$&`, `$$`, `` $` `` ve `$'` desenleri yorumlanıyordu (ör. `Ana $' yedek` adlı profilin silme onayı "Ana  profili silinsin mi? yedek profili silinsin mi?" görünüyordu; silinen profil yine doğru olandı) ve bir değerdeki `{…}` metni sonraki parametreyle yeniden değiştirilebiliyordu. `tests/ui-completion.test.js` iki durumu sınar. |
| 2026-12-05 kurulumda örnek parola ve tarayıcı açma | (1) Hedef `.env.example` içindeki `LLM_ADMIN_PASSWORD` yalnız en az 12 karakterse ve yer tutucu gibi görünmüyorsa yönetici parolası yapılır; önceden `changeme` gibi bir değer de gerçek parola oluyordu. Yeni kurulumu etkiler; hedef `.env`'deki mevcut parola değişmez. `initLLMProject` sonucu `examplePasswordIgnored: true` taşır. (2) Yönetim sayfası tarayıcıda kabuk komutu olmadan açılır (Windows `explorer.exe`, macOS `open`, diğerleri `xdg-open`; adres tek argüman, yalnız http/https). `tests/init-integration.test.js` ve `tests/init-security.test.js` sınar. |
| 2026-12-05 profil formunda durdurma dizileri | Profil formundaki durdurma dizileri alanı çok satırlıdır ve her satır bir dizidir; satır başı/sonu boşlukları kırpılır, boş satırlar atılır. Önceden tek satırlık alan girdiyi virgülden bölüyordu: virgül içeren bir dizi (ör. `Son, bitti`) girilemiyordu ve API ile kaydedilmiş böyle bir dizi arayüzde açılıp kaydedilince ikiye ayrılıyordu. Satır sonu dizi olarak girilemez (önceden de girilemiyordu); en fazla 4 dizi ve her biri en fazla 100 karakter sınırını sunucu denetler. `tests/playground.test.js` iki durumu sınar. |
| 2026-12-05 kaynaklı sohbette büyük dosya parçası | Kaynaklı sohbet ve görev bağlamı her dosyadan tek parça gönderir; parça artık soru terimlerinin ilk geçtiği satırdan değil, en çok farklı terimin geçtiği satırdan başlar (eşitlikte en erken satır). Dosyanın kendi adından gelen terimler (`public/llm-ui.js` → `public`, `llm`, `ui`, `js`) satır seçiminde sayılmaz; soruda başka terim yoksa hepsi sayılır. Önceden adıyla anılan büyük bir dosyada ad kelimeleri ilk satırlarda geçtiği için yalnız ilk 180 satır gönderiliyordu (2026-12-05 canlı denemesinde `public/llm-ui.js:826` bağlama girmedi). En iyi satır ilk 40 satırdaysa parça yine baştan başlar; 180 satır, dosya başına 8000 karakter ve temel belgelerin baştan gönderilmesi değişmedi. `tests/project-retrieval-quality.test.js` üç durumu sınar. Aynı soru düzeltmeden sonra `gemini-4-hydrogen` ile yeniden soruldu: `public/llm-ui.js:797-862` gönderildi, yanıt bu kısmı da doğru atıflarla yanıtladı (1 istek, 14.516 / 1.724 token). |
| 2026-11-27 dağıtım kabulünde ters vekil güveni | `deploy-acceptance.yml` systemd (Nginx) ve NSSM (IIS) servislerini `LLM_TRUST_PROXY=1` ile çalıştırır; Docker işi doğrudan yayımlandığından güven kapalı kalır. Kabul bu ayarla hizmetin açıldığını ve vekil arkasında çalıştığını sınar; istemci başına ayrı sayaç etkisi ölçülmez. İş akışı yalnız elle tetiklenir. |

### Doğrulanmış durum ve açık işler

2026-12-05'te kaynaklı sohbetin büyük dosya parçası düzeltmesinden sonra aynı komutla tam seri koşu (Windows, Node 22.23.2): **768 test; 767 geçti, 0 başarısız, 1 platform testi atlandı**. Aynı gün profil formundaki durdurma dizisi alanı değişikliğinden (PR 66) sonra aynı komutla tam seri koşu (Windows, Node 22.23.2): **765 test; 763 geçti, 1 başarısız, 1 platform testi atlandı**; düşen `npm start keeps shell credentials…` testi `npm start` başlatma zaman aşımıydı ve `tests/npm-start.test.js` tek başına 3/3 geçti; `npm run test:browser` 2/2 geçti. Aynı gün kurulum örnek parola kuralı ve kabuksuz tarayıcı açma değişikliğinden (PR 65) sonra aynı komutla tam seri koşu (Windows, Node 22.23.2): **765 test; 764 geçti, 0 başarısız, 1 platform testi atlandı**. Aynı gün yönetim arayüzü çeviri parametresi düzeltmesinden (PR 64) sonra: **763 test; 762 geçti, 0 başarısız, 1 platform testi atlandı**; `npm run test:browser` 2/2 geçti, PR 64'ün CI'ı 6/6 geçti. Aynı gün kurulum giriş dosyası bağlantısı düzeltmesinden (PR 63) sonra: **762 test; 761 geçti, 0 başarısız, 1 platform testi atlandı**, PR 63'ün CI'ı 6/6 geçti. 2026-12-04'te geliştirme bağımlılığı güncellemesinden (eslint 10.15.0, `cross-spawn` 7.1.2, `overrides` kaldırıldı) sonra aynı komutla tam seri koşu (Windows, Node 22.23.2): **759 test; 758 geçti, 0 başarısız, 1 platform testi atlandı**; `npm audit` 0 açık. 2026-11-29'da son kod değişikliği (PR 59) için tam seri koşu (Windows, Node 22.23.2, aynı komut): **759 test; 758 geçti, 0 başarısız, 1 platform testi atlandı**; PR 59'un CI'ı Ubuntu/Windows/macOS × Node 22/24 için **6/6** geçti. Bu koşu yerel sahte sağlayıcıyla yapıldı; ek olarak aynı gün iki sınırlı canlı sağlayıcı denemesi yapıldı (tabloda). Kapsam yüzdeleri 2026-11-29'da yeniden ölçülmedi (2026-12-05 ölçümü aşağıda).

Önceki doğrulanmış koşu: 2026-11-21'de `main` üzerinde (PR 48 sonrası, Windows, Node 22.23.2) tam seri koşu (`node --test --test-concurrency=1 tests/*.test.js tests/**/*.test.js`): **720 test; 719 geçti, 0 başarısız, 1 platform testi atlandı**; `npm run test:coverage` aynı sayıları verdi. Lint, typecheck ve format kontrolleri geçti; son PR'ın (PR 48) CI'ı Ubuntu/Windows/macOS × Node 22/24 için **6/6** geçti. Bu koşular yerel sahte sağlayıcıyla yapıldı; canlı sağlayıcı çağrısı yoktur.

**Önceki koşular ve saha kayıtları** (içerik değişmedi, yalnız gruplandı):

| Kayıt | Sonuç |
| --- | --- |
| 2026-11-15 host kurulum doğrulaması | 2026-11-15 derlenen host kurulum doğrulaması düzeltildikten sonra seri kapsam koşusu (`--test-concurrency=1 --experimental-test-coverage`): **652 test; 651 geçti, 0 başarısız, 1 platform testi atlandı**. Paket pdf-to-onlinequiz'e kuruldu: uygulama kapalıyken sihirbaz ayrı sunucu açmadan yönetim katmanını süreç içinde doğruladı ve başlatma talimatı verdi; uygulama 3000'de çalışırken yönetim ekranını `http://localhost:3000/llm` üzerinde doğruladı; iki koşuda da 8010 boş kaldı ve sihirbaz 0 koduyla çıktı. |
| Küçük kusurlar sonrası (aynı gün) | Aynı gün küçük kusurlar düzeltildikten sonraki koşu: **649 test; 648 geçti, 0 başarısız, 1 atlandı**. |
| Proje kökü ve Graphify süre düzeltmesi sonrası (aynı gün) | Aynı gün derlenen host proje kökü ve Graphify süre düzeltmesinden sonra seri kapsam koşusu (`--test-concurrency=1 --experimental-test-coverage`): **638 test; 636 geçti, 1 başarısız (yük altında TypeScript derleme zaman aşımı, tek başına geçti), 1 platform testi atlandı**. Düzeltilmiş paket pdf-to-onlinequiz'e kuruldu; sihirbaz mevcut `LLM_PROJECT_ROOT=.` değerini mutlak yola çevirdi ve 8/8 kontrol geçti. |
| 2026-11-09 dağıtım kabulü betikleri sonrası | 2026-11-09 dağıtım kabulü betiklerinden sonra tam seri aynı komutla **633 test; 632 geçti, 0 başarısız, 1 platform testi atlandı**; init proje kökü değişikliğinden sonra 619 testin 618'i geçmişti. |
| Önceki tam seri | Önceki tam seri (`node --test --test-concurrency=1 tests/*.test.js tests/**/*.test.js`, Windows): iki saha testi dalı birleştikten sonra **612 test; 610 geçti, 1 başarısız, 1 platform testi atlandı**. Başarısız test `tests/auth-policy.test.js` içindeki init probe testiydi (yerel istekte geçici `fetch failed`); tek başına üç kez ve aynı gün `npm run test:coverage` koşusunda geçti (612 test; 611 geçti, 0 başarısız). Makine yükteyken `tests/server-lifecycle.test.js` alt süreçleri 15 sn içinde başlayamayıp zaman aşımına düşebilir; boş makinede 17/17 geçer. |
| pdf-to-onlinequiz (Next.js 16) saha testi | pdf-to-onlinequiz (Next.js 16) saha testinde bu sürümle sihirbaz config'i kendisi düzenledi, build elle düzeltme olmadan geçti, veri proje `data/` klasörüne yazıldı, Graphify haritası hazır oldu ve kilit dosyası olan projede plan görevi açıldı. pdf-to-onlinequiz (Next.js 16) saha testindeki boş SSE yanıtı, kaynak seçimi, App Router rotaları ve genel tanıtım yönergesi düzeltmeleri de sınandı. |
| Gerçek model denemesi (gemini-3.8-flash) | Aynı gün, kullanıcı onayıyla, düzeltilmiş kod gerçek `gemini-3.8-flash` profiliyle pdf-to-onlinequiz kaynağında üç soruya (veritabanı tabloları, AI isteğinin dosyası, genel tanıtım) yanıt verdi; tekrar ve yedek kapalıyken üç çağrı yapıldı. Önceki saha testinde üç sorudan biri doğruydu; bu kez üçü de doğru dosyaları seçti ve kaynakla uyumlu yanıt verdi. Giriş 14.177–14.846, çıkış 344–1.022 token; süre 15,7–31,8 sn. 56 atıfın tamamı gösterilen satırlarda kaldı. Test yardımcısı önce `[id]`/`[...slug]` içeren yolları tanımıyordu; Next.js dinamik, catch-all, route group ve slot bölümlerini okuyacak şekilde düzeltildi ve kayıtlı yanıtlar yeni model çağrısı yapılmadan yeniden denetlendi. Ana kopyadan farklı içerikli `sites-source/` dosyaları birebir ikiz olmadığından bağlamda yer almaya devam eder. |
| Gerçek OpenCode denemesi | Birleşik sürümle, kullanıcı onayıyla, gerçek OpenCode 1.18.33 ve aynı profil pdf-to-onlinequiz'de yalnız fark hazırlayan bir değişiklik görevini (health yanıtına `VERSION.json` sürümü) 76 sn'de tamamladı: tek dosyalık doğru fark önerildi, hedefe uygulanmadı; hedefin git durumu ve dosya özetleri değişmedi. Sağlayıcıya 9 istek gitti; giriş 202.213, çıkış 834, düşünce 2.912 token. |
| Gerçek model denemesi (gemini-4-hydrogen, 2026-11-29) | Kullanıcının geçici anahtarıyla (anahtar hiçbir dosyaya yazılmadı), tekrar kapalıyken bu deponun kaynağıyla bir kaynaklı sohbet sorusu (hatalı giriş kilitlemesi): 2.048 çıktı sınırında yanıt kesildi (`LLM_TRUNCATED`), 8.192 ile başarılı oldu: 1 istek, 32,6 sn, bitiş nedeni `STOP`, giriş 15.009, çıkış 2.551 token. Yanıt `src/authLimit.js` işlevlerini ve kilitlenme/`Retry-After` mantığını doğru anlattı; denetlenen satır numaraları (`createAuthPolicy` 15, `checkLockout` 66, `settleCredential` 75, `authenticateRequest` 98, `VERIFIED_TTL_MS` 4, `VERIFIED_MAX` 5) koddaki yerleriyle tuttu, diğerleri ayrıca denetlenmedi. Aynı gün kayıtlı `gemini-3.8-flash` profiliyle dört çağrı 503 / zaman aşımı ile yanıt üretmeden bitti. Google için katalogdaki üç model sağlayıcının `models` listesinde doğrulandı (token harcamadı). |
| Gerçek OpenCode denemesi (gemini-4-hydrogen, sentetik hedef, 2026-11-29) | Üç dosyalık geçici git deposunda yalnız fark hazırlayan değişiklik görevi (`/health` yanıtına `package.json` sürümü): 31,8 sn, 7 sağlayıcı isteği, giriş 26.217, çıkış 517, düşünce 570 token (yanıt gövdelerinden ayrıştırıldı). Yalnız `server.js` için fark önerildi; hedefin git durumu ve dosya özetleri değişmedi, görev kaydı kapatıldı. Farkın yalnız başı incelendi (`package.json` sürümünü `readFileSync` ve `JSON.parse` ile okuyor); tam fark kaydedilmediği için doğruluğu tam teyit edilmedi. Plan modu denenmedi. |
| Gerçek sağlayıcı davranışı denemesi (gemini-4-hydrogen, 2026-12-05) | Kullanıcının geçici anahtarıyla (yalnız komut ortam değişkeninde; dosyaya yazılmadı), bellekte geçici profil, orta düşünme (`thinking: enabled` → `thinkingLevel: medium`), tekrar ve yedek kapalı, her çağrı tek istek. (0) `models` listesi: 49 model, `gemini-4-hydrogen` var (token yok). (1) Olmayan model: HTTP 404 → `LLM_PROVIDER_ERROR` (502, yeniden denenmez); sağlayıcı iletisi `providerMessage` alanında okundu (token yok). (2) 256 çıktı sınırı: bitiş `MAX_TOKENS` → `LLM_TRUNCATED` (422, yeniden denenmez); giriş 54, çıkış 256 token. (3) Virgül içeren durdurma dizisi (`5,`): çıktı `1, 2, 3, 4, ` noktasında durdu, bitiş `STOP`; 80 / 144 token. (4) `responseFormat: json`: geçerli JSON döndü; 128 / 336 token. (5) Akış: 5 `delta` + `done`, bitiş `STOP`, kullanım ayrıştırıldı; 52 / 586 token. (6) Bu depo üzerinde akışlı kaynaklı sohbet (gönderilecek kaynaklar önce model çağrılmadan gizli desen taramasından geçti, `.env`/`data/` yok): 1 istek, 11,4 sn, 22 `delta`, bitiş `STOP`, 14.807 / 1.282 token; `src/runtime.js` ve `src/transports/google.js` atıfları koddaki satırlarla tuttu. Soruda adıyla anılan `public/llm-ui.js` için yalnız ilk 180 satır gönderildi; model ilgili satırları görmediğini söyleyip bu kısmı yanıtlamadı (getirme sınırı, açık iş). Çıkış token sayıları Google'ın düşünce token'larını içerir. Kapsam dışı: içerik filtresi (K10a) ve diğer sağlayıcılar. |
| Gerçek OpenCode plan denemesi (gemini-4-hydrogen, gerçek proje, 2026-12-05) | Bu deponun yerel klonunda (`ab22a31`) OpenCode 1.18.33 ile `plan` modu: kaynaklı sohbetteki getirme sınırını düzeltme planı. 1 görev, 119,7 sn, 7 sağlayıcı isteği (hepsi 200, bitiş `STOP`), giriş 161.986, çıkış 2.961, düşünce 4.909 token (yerel sayaç vekiliyle yanıt gövdelerinden ayrıştırıldı). Görev hiçbir dosya önermedi (`files: 0`, durum `planned`); klonun `git status` çıktısı ve izlenen dosya özetleri önce/sonra aynı, görev kaydı kapatıldı. Planın kök neden tespiti (`src/project/context.js` içinde ilk eşleşme 40. satırdan önceyse başlangıcın 0 olması, 180 satır ve dosya başına 8000 karakter sınırı) kodla doğrulandı; önerilen çözüm uygulanmadı. |
| Sınanan alanlar ve kontroller | Eşzamanlı sohbet, sahibine bağlı iptal, iç içe kaynak klasörleri, genel Türkçe kod sözlüğü ve ortamdan okunmayan LAN izinleri de sınandı. Profil/sohbet/proje akışları, Express 4/5 ve basic/host yetkileri, kurulum/geri alma, anahtar/veri koruma, kaynak rolleri ve mimari kapsam, gerçek ilişki katkısı ve eski revizyon reddi sınandı. Güvenli reactive ifadeler/literal sır ayrımı ve aynı gizlilik filtresiyle kaynak/Graphify kopyası doğrulandı. Yedi soru türü ve iki Next.js sorusu × iki yöntem ile Next.js yolları dahil atıf/harita ve soru sözcüğü denetimleri **23/23** geçti. Lint/typecheck/format kontrolleri geçti; paket gerçek `.env`, anahtar ve profil verisi içermez. |

Son Mimo Stok taramasında Graphify 0.9.97, filtrelenmiş 108 dosyalık code-only kopyada **1.585 öğe ve 2.919 ilişki** üretti; kaynak ve harita revizyonları eşleşti. Bu tarama model çağrısı yapmadı ve hedefe harita dosyası yazmadı. Ayrı kontrollü A/B kabulünün dört sağlayıcı çağrısı ve sınırları [ilgili bölümde](#kaynaklı-yanıt-kalitesini-karşılaştırma) açıklanır. Dosya ve ilişki sayıları kaynak değiştikçe farklılaşabilir.

Mimo Stok'ta güncel paketle LLM entegrasyonu **18/18**, gerçek veri içermeyen geçici kopyadaki tam seri **292/292** geçti. Canlı admin/birim/oturumsuz erişim, iki tarama yöntemi ve yerel sahte sağlayıcıyla sohbet izi doğrulandı; `.env` ve dört LLM veri dosyası korundu. Önceki yerel HTTP proxy kabulünde öneki koruyan/silen yönlendirme, özel yollar ve kurulum geri alma da sınandı. Kaynak serisindeki başlangıç ve bir hedef koşu/tarama zaman aşımı ardından ayrı kontroller ve son tam seriler geçti; ilk hatalar başarı sayılmadı. Bu sonuç bütün IIS/Nginx/TLS dağıtımlarının veya paketli masaüstü uygulamalarının kabulü anlamına gelmez.

Son kapsam ölçümü 2026-12-05'te 765 testlik kaynakta (Windows, Node 22.23.2, `npm run test:coverage`; 764 geçti, 0 başarısız, 1 atlandı) satır %95,67 / dal %89,70 / fonksiyon %93,76 oldu; eşikler (satır 80, dal 70) geçti. Aynı günün ilk ölçümünde G14 .NET istemci testi düşmüştü: testin C# yardımcı programı çıktıyı konsolun kod sayfasıyla (857) yazıyor, test UTF-8 okuyordu; yardımcı program artık UTF-8 yazar ve test 857 kod sayfasında da geçer. En düşük satır kapsamı `src/rateLimit.js` (%79,79), `src/project/process.js` (%84,27; dal %75,86), `src/init/probe.js` (%85,12; dal %76,00) ve `src/project/analyze.js` (%85,65) dosyalarındadır. Önceki ölçüm 2026-11-21'de 720 testte satır %95,60 / dal %89,46 / fonksiyon %93,70 idi. Kapsam, kodun çalıştırıldığını gösterir; davranışın doğruluğunu tek başına kanıtlamaz. Tam seri sonucu ile kapsam ölçümünü birbirinin yerine kullanmayın.

Gerçek OpenCode 1.18.33 kabulü kontrollü sentetik kaynaklarla yapıldı; önceki sınırlı canlı sağlayıcı denemesi bütün hesapların garantisi değildir. 2026-11-09 dağıtım kabulü (GitHub Actions, aynı commit `ddfdaa1`): `docker` (imaj içeriği, healthcheck, `docker restart` ve kapsayıcı yeniden oluşturulunca volume), `linux-service` (systemd + Nginx/yerel CA HTTPS, `/stok/llm` öneki, restart, `kill -9` sonrası geri gelme, 15 sn içinde kapanış) ve `windows-iis` (NSSM + IIS URL Rewrite/ARR, HTTPS, servis/IIS yeniden başlatma, çöken sürecin geri gelmesi) işlerinin üçü de geçti; normal CI 6/6 geçti. İlk koşuda Docker imajı Express'i kurmadığı için açılmadı ve IIS HTTPS bağlama adımı pwsh uyumluluk oturumunda çalışmadı; ikisi düzeltildi. Gerçek domain/genel sertifika, gerçek VPS ağı, uzak OS×Node matrisi, paketli framework/masaüstü E2E, native sinyal teslimi, pozitif proxy CONNECT ve kapsamlı canlı sağlayıcı/DB kabulü **henüz tamamlanmış değildir**. Tedarik zincirinde yayıncı politikası, yayın köken kanıtı ve çıktı imzalama açık iştir. DBHub/canlı DB bağlantısı ertelidir; bu liste yayın yetkisi vermez.

Docs altında tek Markdown dosyası vardır; 11 belgenin toplam metnine göre birleştirme sırasında yaklaşık **%79** kısaldı. [Küçük tarihsel kabul betiği](roadmap/dogrulama.mjs) tam test serisinin veya canlı dağıtımın yerine geçmez. Graphify hedef uygulama için isteğe bağlı olarak geri eklendi: proje durumunda `graph`, sohbet yanıtında `graphUsed`, hata sözlüğünde `PROJECT_GRAPH_FAILED` / `PROJECT_GRAPH_INVALID` vardır. `POST /project/scan` gövdesindeki `graphify: true` taramayı seçer; varsayılan tarama yerleşik analizi kullanır. Yerel geliştirme haritaları ve ayrı eski belge kopyaları geri eklenmedi.

**Açık işler (2026-11-29):**

- **Sohbet geçmişi depolaması:** Okuma önbelleği (2026-11-27) ve sohbet başına dosya düzeni (2026-11-29) eklendi; kayıt yalnız değişen sohbetin dosyasını yazar. Bilinen ödünler: soğuk ilk okuma 50 dosya okuduğu için daha yavaş; kayıt dosyaları arasında tam atomiklik yok (dizin son yazılır, yazım ortasında kesilirse yetim dosya kalabilir, görünmez ve zararsızdır); önbellek dizin dosyasının kimliğine bağlıdır, dizini değiştirmeden bir kayıt dosyasını dışarıdan elle değiştirmek o süreçte görülmeyebilir. Çok süreçli yarış ve Windows dışı platformlar yalnız CI'da sınanır.
- **İki HTTP adaptörü:** SSE yazıcısı, kimlik kapısı ve yetki/CSRF/kapalı sohbet kararları ortaktır (2026-11-27 ve 2026-11-29); `tests/adapter-parity.test.js` iki adaptöre aynı istek tablosunu gönderip yanıtların eşit olduğunu denetler. Gövde işleme ve sağlık ucu adaptörlerde ayrı kalır.
- **npm yayını:** Paket yayımlanmadı. Yayın iş akışı (`publish.yml`) eklendi ama hiç çalıştırılmadı; köken kanıtı gerçek bir yayında oluşur, npm tarafı (kapsam, trusted publisher veya `NPM_TOKEN`) ve GitHub `npm-publish` ortamı kullanıcı tarafından hazırlanmalıdır. İş akışının yeni pakette OIDC ile ilk yayını yapıp yapamayacağı kaynaklarda çelişkilidir; ilk yayın için `token` yolu vardır. Gerçek yayın kullanıcı kararıdır.
- **Arayüz için gerçek tarayıcı testi:** Arayüz birim testleri `node:vm` ile yapılır. 2026-11-29'dan beri ek olarak gerçek tarayıcıda (Chrome, `playwright-core`) iki duman testi vardır: giriş, profil kaydı, akışlı model denemesi, sohbet kaydının yeniden yüklemede kalması ve telefon boyutunda sohbet listesi. Yerleşim, odak ve görsel regresyon ayrıntıları sınanmaz; yalnız Ubuntu + Node 22 CI işinde koşar.
- **Küçük:** Model listesi 2026-11-27'de belge ve arama özetiyle güncellendi; Google modelleri 2026-11-29'da canlı `models` listesiyle doğrulandı, diğer sağlayıcılar doğrulanmadı; `gpt-6.1-sol` yalnız üçüncü taraf kaynaklarda görüldü, `grok-4.7` için resmî sayfalar çelişkili, MiMo kimlikleri yalnız aracı sayfalarla teyit edildi (`scripts/check-catalog.js` anahtar ve onay ister); dağıtım kabulü Nginx/IIS servislerini `LLM_TRUST_PROXY=1` ile çalıştırır ama istemci başına ayrı hatalı giriş/kota sayacı etkisini ölçmez (tek kaynaktan istek).
- **Doğrulanmamış alanlar:** Proje arayüzü dışındaki `public/` (`llm.html`, `llm-ui.js`, `chat-client.js`, çeviri sözlüğü) 2026-12-05'te kod okumasıyla denetlendi; çeviri parametresi hatası düzeltildi, sayfa CSP ile sunulur ve sunucu verisi yalnız `textContent` ile yazılır. Kurulum sihirbazı (`src/init/`) 2026-12-05'te kod okumasıyla denetlendi; giriş dosyası bağlantısındaki iki hata, örnek parola kuralı ve tarayıcının kabuk komutuyla açılması düzeltildi; çatı şablonları gerçek çatı sürümleriyle yalnız mevcut testler kadar sınanır; sağlayıcı davranışları (bitiş nedenleri, hata gövdeleri, düşünme bütçeleri, model kapanış tarihleri) belgeden ve arama özetlerinden teyit edildi; Google dışındaki sağlayıcılarda canlı çağrıyla sınanmadı. Google için 2026-12-05'te `gemini-4-hydrogen` ile hata gövdesi (404), `MAX_TOKENS` kesilmesi, durdurma dizisi, JSON biçimi ve akış tek çağrılarla denendi; içerik filtresi nedenleri denenmedi. 2026-11-29'da tek bir kaynaklı sohbet sorusu ve tek bir sentetik OpenCode görevi, 2026-12-05'te bu depo üzerinde bir kaynaklı sohbet sorusu ve bir OpenCode `plan` görevi denendi (yukarıdaki tablo); bunlar genel doğruluk veya diğer sağlayıcılar için kanıt değildir.
- **Bakım kapsamı:** Gemini 3 altı, Claude 4.x ve altı, OpenAI o-serisi ve 1 yılı aşmış veya sağlayıcıca kapatılmış modeller için özel kural/öneri tutulmaz (2026-11-21 kararı).

### Birleştirilen her belgenin kısa özeti

| Önceki dosya | Güncellenmiş özeti / buradaki karşılığı |
| --- | --- |
| KULLANICI_KILAVUZU.md | Başlangıç, profil ve sohbet akışı; yeni okuyucu sırasına alındı, eski UI tarifleri temizlendi. |
| TEKNIK_KILAVUZ.md | Core/adaptör, transport, proje ve geçmiş mimarisi; API/tip/sınırlar aynı konu altında toplandı. |
| ENTEGRASYON.md | Init ve 10 ortamın süreç/kimlik sınırları; ortak örnek ve tek tabloya indirildi, host store sözleşmesi korundu. |
| DAGITIM.md | Docker/servis, ortam ayarları, sağlık/kapanış; giriş noktalarının gerçekten okuduğu ayarlar ayrıldı. |
| GUVENLIK.md | Sır koruma, destek ve özel açık bildirimi; aynı güvenlik bölümünde korundu. |
| TEHDIT_MODELI.md | SSRF/CSRF, erişim, maliyet, bütünlük/tedarik zinciri; anahtar kurtarması profil+geçmiş+anahtar olarak güncellendi. |
| KATKI_REHBERI.md | Kalite, commit, API/tip güncelleme ve test gizliliği; geliştirme bölümüne taşındı. |
| KLASORLER.md | Çalışan kod/veri/araçların amacı; geçici olmayan veri ve anahtarların korunmasıyla tek tablo oldu. |
| DEGISIKLIKLER.md | İlk sürüm ve yayımlanmamış değişiklikler; tekrar eden özellikler yerine tarihli kısa gelişim özeti oldu. |
| roadmap/YOL_HARITASI.md | YH1/YH2/YH3 sonuçları, doğrulama ve açık işler; eski planlar güncel davranış gibi sunulmadan özetlendi. |
| superpowers/plans/2026-10-29-rotation-docs-graphify.md | Tamamlanan anahtar/belge/harita planı; sonucu ve işletim sınırları ilgili bölümlere işlendi. |

Ayrıntılı eski commit kayıtları Git geçmişindedir; bu dosya güncel kullanım kaynağıdır. [README](../README.md) · [MIT lisansı](../LICENSE)

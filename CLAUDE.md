# LLM Manager — Claude için çalışma notları

Kullanıcıyla ve commit/PR metinlerinde **Türkçe** yazın. Ayrıntılı davranış için önce `README.md` ve
`docs/KULLANICI_KILAVUZU.md` okunur; bu dosya yalnız kodda/belgede kolayca görülmeyen çalışma kurallarını tutar.

## Proje

- Node.js 22.12+ ESM, Express isteğe bağlı. LLM sağlayıcı/profil yönetimi + **Proje Asistanı** (hedef uygulamayı
  tarayıp kaynaklı sohbet, Graphify ilişkileri, OpenCode görevleri).
- Çekirdek `src/core.js` (`createLLMManager`), Express bağlantısı `src/integration*`, sağlayıcılar `src/providers.js`
  ve `src/providerTransport.js`, Proje Asistanı `src/project/`, arayüz `public/`, CLI `bin/`, testler `tests/`.
- Modül haritası (kodla doğrulandı): `src/transports/{openai,anthropic,google}.js` istek gövdesi ve yanıt ayrıştırma;
  `src/catalog/providers.json` sağlayıcı listesi **ve** modele özel kurallar (`tokenField`, `streamUsage`,
  `thinkingStyle`, `modelFamilies` — aile alanları `disableThinking` (`false` = kapatılamaz, yerel hata), `enabledEffort`,
  `samplingWithThinking`, `rejects` (reddedilen alan yerel `RUNTIME_OPTIONS_INVALID`; sessizce atılmaz), `thinking`; ilk
  eşleşen aile kazanır, sıra önemlidir; arama `modelFamily()` ile `src/providers.js`'te) — taşımalarda model adı düzenli
  ifadesi yoktur, `tests/catalog-capabilities.test.js` bunu denetler; `src/authLimit.js` Express ve Web (`fetch`)
  adaptörünün ortak hatalı giriş politikası; `src/runtime.js` sağlayıcı çağrısı, hata sınıflama, SSE ayrıştırma;
  `src/profileStore.js` + `src/store/` şifreli profil ve yan dosyalar (`<profil-dosyası>.assistant.enc` sohbet geçmişi
  dizini, `<profil-dosyası>.tasks.enc` uygulanmış görevlerin geri alma kaydı dizini; ikisi de yalnız kapsam → kayıt kimlikleri
  tutar, her sohbet/görev kaydı `<dizin dosyası>.sessions/<kapsam özeti>/<kimlik>.enc` dosyasındadır; dizin yazımın
  tamamlanma noktasıdır); anahtar döndürme/yedek `src/setup.js` profil, iki dizin ve bütün kayıt dosyalarını birlikte işler; `src/init/` kurulum sihirbazı; `src/project/{index,tasks,changes,files,policy,retrieval,...}.js`
  Proje Asistanı (kaynaklı sohbet `stream: true` ile `meta` → `delta` → `done` akar).
- İki HTTP adaptörü (`src/core.js` Web `fetch`, `src/index.js` Express): SSE serileştirmesi `src/sse.js`, kimlik kapısı
  (hatalı giriş sayacı, 401/429 içeriği) `src/authLimit.js`, yetki/CSRF/kapalı sohbet kararları (`evaluateAccess`)
  `src/accessPolicy.js` içinde ortaktır; adaptörler yalnız yanıtı kendi biçimlerinde yazar. Gövde işleme ve sağlık ucu
  adaptörlerde ayrı kalır. Kapı kuralı değişince `tests/access-policy.test.js` tablosuna ve `tests/adapter-parity.test.js`
  eşdeğerlik testine satır ekleyin.
- Bakım kapsamı (kullanıcı kararı, 2026-11-21): Gemini 3 altı, Claude 4.x ve altı, OpenAI o-serisi ve genel olarak
  **1 yılı aşmış veya sağlayıcıca kapatılmış modeller** için kural/öneri eklenmez; katalogda olmayan modele ek istek alanı
  gönderilmez (güvenli varsayılan). Yeni model ailesi `modelFamilies`'e belge teyidiyle eklenir.
- Gizlilik filtresi `src/project/policy.js` (`projectPath`, `hasProjectSecret`, `skipDirectory`): gevşetmek gizlilik
  değişikliğidir; "gerçek sır hâlâ yakalanıyor" testleri eklenmeden değiştirilmez.

## Kurallar

- `.env`, `data/` altındaki profil/anahtar dosyaları ve sırlar **görüntülenmez**, çıktıya yazılmaz.
- Kullanıcı açıkça istemedikçe **ücretli model çağrısı** yapılmaz (canlı sağlayıcı testi dahil).
- Belgedeki iddia kodla doğrulanır. Arşivler güncel davranış, planlar tamamlanmış iş, statik analiz çalışma kanıtı
  sayılmaz.
- Hata düzeltme ve özelliklerde önce **başarısız test** yazılır, sonra kod.
- Davranış değişince `docs/KULLANICI_KILAVUZU.md` (ve gerekiyorsa `README.md`) aynı değişiklikte güncellenir;
  test sayıları/kapsam değerleri yalnız gerçekten koşturulan sonuçtan yazılır.
- Her commit/push öncesi README başta olmak üzere tüm Markdown belgeleri (`git ls-files "*.md"`: `README.md`,
  `docs/KULLANICI_KILAVUZU.md`, `CLAUDE.md`) değişiklikle karşılaştırılır: test sayıları, özellik açıklamaları,
  kurulum notları ve doğrulanmış durum satırları güncel değilse önce belge güncellenir, sonra commit/push yapılır.
  Yalnız kılavuzu güncellemek yetmez.

## Doğrulama komutları

```sh
node --test --test-concurrency=1 "tests/*.test.js" "tests/**/*.test.js"  # tam seri koşu (önerilen)
node --test tests/project-policy.test.js                                  # tek dosya
npm run test:browser      # gerçek tarayıcı duman testi (Chrome gerekir; `npm test` içinde değildir)
npm run lint
npm run typecheck
npm run format:check      # düzeltmek için: npx prettier --write <dosya>
npm run test:coverage     # eşik: satır 80, dal 70
```

- Bu Windows makinesinde paralel koşuda (`npm test`) `npm-start` ve `project-startup` testleri, makinede başka
  süreçler çalışırken zaman aşımına düşebilir. Önce seri koşuyla ya da tek başına doğrulayın; gerçek hata sanmayın.
- `tests/auth-policy.test.js` içindeki init probe testi de yükte geçici `fetch failed` verebilir; tek başına
  tekrar koşturun.
- Yeni git worktree'de `node_modules` yoktur: lint/typecheck üst klasördekini bulup geçer, ama kurulum/derleme
  testleri (`init-*`, `real installed host`, CLI paketi) `MODULE_NOT_FOUND` ile düşer. Önce worktree'de `npm ci`.
- Prettier `*.md` dosyalarını denetlemez.
- Tam seri koşu bu makinede ~7–10 dk sürer (arka planda koşturun). Yük altında tek seferlik düşüşler görüldü
  (`project-api` içinde "development tasks…" testi bir kez 500 verdi, `server-lifecycle` zaman aşımı); tek başına
  ve ikinci tam koşuda geçiyorsa geçici sayılır, ama sessizce geçmeyin: sonuçta belirtin.
- Windows'ta dosya sistemi büyük/küçük harf duyarsızdır (`Views/` = `views/`): test fixture'larında yalnız harf
  farkıyla ayrışan dizin kurmayın. Git Bash `/tmp` ile Node'un çözdüğü `/tmp` farklıdır; geçici dosya için oturumun
  scratchpad dizinini kullanın.
- Betik/heredoc içinde ters eğik çizgili diziler (satır sonu, rakam sınıfı) kaybolabilir; `$&` gibi desenler
  `String.replace` ile yorumlanabilir: toplu düzenlemede Edit aracını ya da `replace(a, () => b)` biçimini kullanın.
- Dağıtım kabulü (`.github/workflows/deploy-acceptance.yml`: Docker, systemd+Nginx/HTTPS, IIS) kullanıcı kararıyla
  **yalnız elle** çalışır; otomatik tetikleyici (schedule/tags/pull_request) eklenmez. `Dockerfile`, servis talimatı veya
  `scripts/acceptance/` değişince `gh workflow run deploy-acceptance.yml --ref <dal>` ile tetiklenir. Depo herkese açık olduğundan
  GitHub'ın standart makinelerinde Actions dakikası ücretlendirilmez; depo yeniden özel yapılırsa Windows dakikası 2,
  macOS dakikası 10 kat sayılır.
- İş akışlarında eylemler `@<40 hane SHA> # vX.Y.Z` biçiminde sabitlenir, izin `contents: read` kalır;
  `tests/supply-chain.test.js` etiketle (`@v4`) yazılan eylemi reddeder. SHA'yı `gh api repos/<eylem>/commits/<etiket>`
  ile bulun; güncellemeleri Dependabot PR'ları getirir. Dependabot `undici` ve `express` büyük sürümlerini yok sayar
  (undici 8 Node 22.19+ ister; `express` Express 4 testleri içindir). `engines.node` yükseltilmeden undici 8'e geçilmez.
- `package.json`'da `overrides` yok (eslint 10.17.0 `minimatch` ^11'i kendisi ister; override 2026-12-04'te kaldırıldı).
  Yeni bir geliştirme açığında önce kilit dosyası içi yükseltme (`npm update <paket>`), yetmezse `overrides` kullanılır; her
  durumda `tests/supply-chain.test.js` yama tablosuna satır eklenir. Geliştirme açıklarını `npm audit` (`--omit=dev` olmadan)
  ile denetleyin.
- CI (`.github/workflows/ci.yml`): Ubuntu/Windows/macOS × Node 22/24; kapsam eşiği Ubuntu + Node 22 işinde
  denetlenir. macOS'ta geçici dizin bir symlink'tir (`/var` → `/private/var`); yol karşılaştırmalarında `realpath`
  kullanın.

## Canlı (ücretli) denemeler

Kullanıcı onay verdiğinde:

- Önce model çağırmadan seçilen kaynakları eski/yeni kodla karşılaştırın; sonra çağırın.
- Tekrar ve yedeği kapatın (`retry: false`), istek ve sağlayıcının bildirdiği token sayılarını raporlayın.
- OpenCode görevlerinde yalnız fark hazırlayın (apply yok). Hedefin `git status` çıktısını ve dosya özetlerini
  önce/sonra karşılaştırın, görev kaydını kapatın.
- `.env` yalnız süreç ortamına yüklenir; değerler, anahtarlar ve profil içerikleri yazdırılmaz (yalnız ad/sağlayıcı/model).

## Katalog güncelleme yordamı

Model listesi veya aile kuralı (`src/catalog/providers.json`) değişecekse sırayla:

1. **Belge:** Context7 ile sağlayıcının güncel belgesini okuyun (`query-docs`; kimlikler: OpenAI
   `/websites/developers_openai_api`, Anthropic `/websites/platform_claude_en`, xAI `/websites/x_ai_developers`, DeepSeek
   `/websites/api-docs_deepseek`, Kimi `/websites/platform_kimi_ai`, Qwen `/websites/bailian_console_aliyun_zh_model-studio`,
   OpenRouter `/websites/openrouter_ai`; diğerleri için önce `resolve-library-id`). Sorulacaklar: yeni/kapanan model
   kimlikleri, düşünme açma/kapama değerleri, düşünmeyle birlikte reddedilen alanlar (`temperature`, `top_p`, `stop`).
   Kaynaklar çelişiyorsa ya da kimlik yalnız aracı/üçüncü taraf sayfada geçiyorsa kılavuzun değişiklik özetinde notlayın,
   doğrulanmış saymayın.
2. **Liste (token harcamaz):** `node scripts/check-catalog.js --provider <id> --json`; anahtar yalnız ortamdan. OpenRouter
   (`publicModels`) anahtarsız okunur. `missingInRemote` kapanmış/yanlış kimliği, `notInCatalog` yeni modeli, `details`
   (xAI `reasoningEffort`, OpenRouter `supportedParameters`) kural adaylarını gösterir.
3. **Önce test:** `tests/catalog-capabilities.test.js` içinde aile değerlerini ve istek gövdesini (gönderilen/atlanan alan,
   yerel `RUNTIME_OPTIONS_INVALID`) sınayan beklentiyi yazın, düştüğünü görün.
4. **Kural:** `modelFamilies`'e aile ekleyin. İlk eşleşen kazanır: daha özel önek (`gpt-6-luna`) genelden (`gpt-6`) önce.
   Alanlar: `disableThinking` (değer ya da `false` = kapatılamaz), `enabledEffort`, `samplingWithThinking`, `rejects`,
   `thinking` (`adaptive`/`level`). Bakım kapsamı dışındaki modellere kural eklenmez; taşımaya model adı düzenli ifadesi
   yazılmaz. Liste değiştiyse `catalogVersion`/`updatedAt` ve kılavuzdaki katalog tarihi güncellenir.
5. **Plan (ücretsiz):** `node scripts/live-check.mjs --provider <id> --model <model> --calls ask,stream,json,stop
   [--thinking …]` `--confirm` olmadan yalnız gidecek gövdeyi gösterir (anahtarsız da çalışır); kuralın etkisini burada görün.
6. **Canlı (ücretli, yalnız kullanıcı onayıyla):** aynı komuta `--confirm`; her çağrı tek istek. Sonuçtaki istek/token
   sayılarını raporlayın ve kılavuzun "Gerçek … denemesi" tablosuna yazın; canlı sınanmayan kural "belge teyidi" diye anılır.

## Açık işler ve devir

Güncel iş listesi yerel (takipsiz) `en-son-yeniyol-haritam.md` dosyasındadır (varsa önce onu okuyun); K16–K23 şartnameleri
ve eski kullanıcı kararları yerel `YOL_HARITASI.md` içindedir. Dosyalar yoksa bu liste ve `docs/KULLANICI_KILAVUZU.md`
"Doğrulanmış durum ve açık işler" yeterlidir. **Tamamlanan (2026-12-30 itibarıyla):** K01–K19, K21–K23 ve 2026-12-30
incelemesinin Y01–Y09 kalemleri (PR 95–102 ve GitHub ayarları); K20'de yalnız yayın iş akışı hazır. Aşağıdakilerin hiçbiri kendiliğinden
başlatılmaz; hepsi kullanıcı kararı ya da hazırlığı bekler. Yeni iş seçilirse CLAUDE.md "Git akışı"ndaki sırayla yürütülür
ve "Tasarım gerekli" kalemlerde önce yazılı plan sunulup onay beklenir. **Açık:**

- **Arka plan görevi:** OpenCode görevi tek HTTP isteğidir, bağlantı koparsa iptal olur; arka plana taşımak ertelendi
  (kullanıcı kararı, 2026-12-30: önce yalnız süre uyumu).
- **K20** npm yayını: `.github/workflows/publish.yml` eklendi (yalnız elle, varsayılan `dry_run` yalnız `verify` işinde koşar,
  `id-token: write` ve `npm-publish` ortamı yalnız gerçek yayında çalışan `publish` işinde). Deneme koşusu 2026-12-06'da geçti. Gerçek yayın **kullanıcı kararı** ve npm/GitHub tarafı hazırlığı ister; iş akışını kendiliğinden
  `dry_run: false` ile tetiklemeyin. Destek politikası ("1.x.x desteklenir") 2.0 gerçekten yayımlanınca güncellenir.
- **Canlı Proje Asistanı/OpenCode:** 2026-11-29'da tek soru ve tek sentetik görev; 2026-12-05'te bu deponun klonunda bir
  kaynaklı sohbet sorusu ve bir OpenCode `plan` görevi (7 istek, ~162 bin giriş token) denendi; bulunan getirme hatası (adıyla anılan
  büyük dosyadan yalnız ilk 180 satır) aynı gün düzeltildi. Aynı gün klonda `change` modu da denendi (5 istek, tek dosya
  önerildi, uygulanmadı); OpenCode için açık canlı iş kalmadı. Her canlı çağrı için kullanıcıdan ayrıca onay alınır (aşağıdaki notlar).
- Küçük: model listesi ve aile kuralları 2026-12-05'te Context7 ile sağlayıcı belgelerinden güncellendi (katalog 2026.12;
  OpenAI `/websites/developers_openai_api`, Anthropic `/websites/platform_claude_en`, xAI `/websites/x_ai_developers`,
  DeepSeek `/websites/api-docs_deepseek`, Kimi `/websites/platform_kimi_ai`, Qwen
  `/websites/bailian_console_aliyun_zh_model-studio`); Google modelleri canlı `models` listesiyle doğrulandı (token
  harcamadı). `grok-4.7` belgede yalnız Responses API ile listelenir (Chat Completions ile doğrulanmadı), `deepseek-flash`
  belgede `deepseek-v4-flash` ile birlikte geçer; ikisi de katalogda kalır (not kılavuzun değişiklik özetinde). Bunlar ve MiMo kimlikleri (aracı sayfalar) canlı doğrulanmadı —
  `scripts/check-catalog.js --json` (anahtarsız: yalnız `publicModels` OpenRouter) ve `scripts/live-check.mjs` (anahtar yalnız
  ortamdan; `--confirm` olmadan istek yok, plan anahtarsız çıkar) kullanılır; model çağrısı kullanıcı onayı ister. `deploy-acceptance.yml` systemd/Nginx ve NSSM/IIS servislerini
  `LLM_TRUST_PROXY=1` ile çalıştırır (Docker işinde ters vekil yoktur, güven kapalı); kabulün sınadığı: hizmet bu ayarla
  açılır ve vekil arkasında çalışır — istemci başına ayrı sayaç etkisi kabulde ölçülmez.
- **Doğrulanmamış alanlar:** `public/` (proje arayüzü dışında) ve `src/init/` 2026-12-05'te okundu (`public/llm-ui.js` `t()`
  parametre yerleştirmesi ve virgüllü durdurma dizisi girişi, `src/init/` giriş dosyası bağlantısı, örnek parola kuralı ve kabuksuz tarayıcı açma düzeltildi);
  sağlayıcı davranışları
  (bitiş nedenleri, hata gövdeleri, bütçe alt sınırları) belge/arama özetiyle teyit edildi; Google için 2026-12-05'te
  `gemini-4-hydrogen` ile 404 hata gövdesi, `MAX_TOKENS`, durdurma dizisi, JSON ve akış tek çağrılarla denendi (kılavuzdaki
  "Gerçek …denemesi" satırları; genel kanıt değil). Diğer sağlayıcılar ve içerik filtresi nedenleri canlı sınanmadı.
- Kullanıcının daha önce verdiği kararlar bu oturumda belgelendi (ör. `ask()`/`stream()` HTTP kotasından muaf, yedek parolası
  en az 12 karakter, `trustProxy` varsayılan kapalı, hedef `.env.example` parolası yalnız 12+ karakter ve yer tutucu değilse
  kullanılır — 2026-12-05); çelişen bir değişiklik yapmadan önce kılavuzun değişiklik özetine bakın.

### Yapılan işlerden bilinmesi gerekenler

- **Y02** süre: `GET /project` → `timeouts: {opencodeMs, graphifyMs}`; `public/project-ui.js` (`waitFor`) bu süre + 60 sn bekler.
  Diğer isteklerin 330 sn varsayılanı `public/llm-ui.js` `request()` içindedir.
- **Y03** süre bütçesi: her profil kendi `timeoutMs` süresiyle denenir, toplam 300 sn'yi aşmaz (kullanıcı kararı, 2026-12-30).
- **Y07** kilit: Windows'ta geçici `EPERM`/`EACCES` retleri `src/store/fileLock.js` içinde sınırlı denenir; kilit yeniden
  görülünce (`EEXIST`) sayaç sıfırlanır. OpenCode'un 30 sn başlatma sınırına yalnız gerçek şikâyet olursa dokunulur.
- **Y05** sohbet boyutu: `MAX_SESSION_BYTES` (220000) hem `src/assistant/history.js` hem `public/assistant-history-ui.js`
  içindedir; birlikte değiştirilir.
- **K16** sohbet geçmişi/görev kaydı: `.assistant.enc` ve `.tasks.enc` yalnız kimlik dizini, kayıtlar
  `<dosya>.sessions/<kapsam özeti>/<kimlik>.enc`; dizin yazımın tamamlanma noktasıdır, kapsam sonucu dizin kimliğiyle
  önbelleğe alınır (`src/store/assistantHistory.js`, `updateOne`/`applySession`). 50 × 200 KiB'de tek sohbet kaydı ≈ 190–240 ms
  → ≈ 47 ms; soğuk ilk okuma ≈ 115 ms → ≈ 290–330 ms. Sürüm 1 tek dosya ilk yazımda geçer, `.v1.bak` kalır; anahtar döndürme
  (`src/setup.js`) bütün kayıt dosyalarını önce çözer. Çok süreçli yarış ve Windows dışı platformlar yalnız CI'da sınanır.
- **K19** erişim kararı: yetki → CSRF → sohbet kapalı sırası `src/accessPolicy.js` içindedir (`evaluateAccess`); kural değişince
  `tests/access-policy.test.js` ve `tests/adapter-parity.test.js` birlikte güncellenir.
- **K23** tarayıcı testi: `playwright-core` (tam sürüm sabit, yalnız geliştirme bağımlılığı, tarayıcı indirmez) + sistemdeki
  Chrome; `tests/browser/ui-smoke.browser.js`, `npm run test:browser`, CI'da yalnız Ubuntu + Node 22 işinde. Tarayıcı yoksa
  yerelde atlanır, CI'da (`CI` tanımlıyken) başarısız olur; yol için `LLM_BROWSER_PATH`. Kapsam yalnız duman akışı.
- **K20** `publish.yml`: `expected_version` `package.json` ile eşleşmeli; `auth` = `oidc` (trusted publishing, npm 11.5.1+/Node
  22.14+; yeni pakette ilk yayın için çalışıp çalışmadığı belgelerde çelişkili) ya da `token` (`NPM_TOKEN`). `publish` işinde
  bağımlılık kurulmaz ve girdiler kabuğa doğrudan gömülmez; bu kurallar `tests/publish-workflow.test.js` ile sabittir.

### Çalışma notları (bu makine, oturumlardan)

- **Canlı (ücretli) deneme:** Kullanıcı açıkça isteyince yapılır. Kullanıcı geçici anahtar verirse yalnız komutun ortam
  değişkeninde kullanılır; dosyaya, profile, belgeye ve çıktıya yazılmaz. Kayıtlı profile dokunmamak için bellekte geçici
  profil kullanın. `retry: false`, istek ve token sayılarını raporlayın. Düşünen modellerde (ör. `gemini-4-hydrogen`)
  `maxOutputTokens` 2048 yetmeyip `LLM_TRUNCATED` verdi, 8192 yetti. `gemini-3.8-flash` yoğunlukta art arda 503/zaman aşımı verdi:
  aynı modele art arda istek göndermeyin, kullanıcıya sorun. `models` listesi uç noktası token harcamaz.
- **Kimlik ve gizlilik:** Model çağırmadan önce seçilen kaynakları sahte `ask` ile alıp gizli desen taramasından geçirin
  (`createProjectAssistant`'a sahte `ask`/`stream` verilebilir).
- **PR akışı:** PR açınca `mcp__ccd_pr__get_status`; Auto-fix yalnız kullanıcı isterse açılır (`set_monitor` `url` ister).
  CI başarıyla bitince uygulama uyandırmaz; kullanıcı "CI bitti mi?" diye sorunca durum bir kez okunur, `gh` ile yoklanmaz.
  Birleşmeden hemen sonra durum aracı eski ("açık, 6 bekliyor") görüntü verebilir; birleşmeyi `git log`/`origin/main` ile doğrulayın.
- **Yerel koşu:** Tam seri koşu (~8 dk) arka planda; `sleep` ve zincirleme bekleme engellidir, bildirim beklenir. Sonuçta düşen test
  olursa tek başına koşturup geçiciyse (CLI başlatma zaman aşımları) PR metninde belirtin; belge testleri (`tests/security-docs.test.js`)
  belge ifadelerini sabitler, kılavuz bölümlerini değiştirirken onları da koşturun.
- **Araç tuzakları:** Betik/heredoc içinde ters eğik çizgi kaybolur (Edit aracını kullanın); `npm pack --dry-run` dosya bırakmaz;
  yerel `YOL_HARITASI.md` takipsizdir, commit'e girmez ve her işte elle güncellenir.
- **"Önce başarısız test" istisnası:** Zaten çalışan davranışı yalnız sınayan duman testi ilk koşuda geçer; bunu gizlemeyin,
  testin gerçekten bir şeyi sınadığını bilerek bozulmuş bir beklentiyle gösterin ve PR metninde yazın.

## Git akışı

- `main`'e doğrudan commit atılmaz; her iş ayrı dalda (`fix/...`, `feat/...`, `docs/...`) yapılır, PR ile
  birleştirilir. Commit ve push yalnız kullanıcı isteyince yapılır. Yerel doğrulama (lint, typecheck, format,
  tam seri test) her iki iş sınıfında da commit öncesi yapılır.
- `main` GitHub'da korumalıdır (2026-12-31, kullanıcı onayıyla; yöneticiler dahil): PR ve altı CI işinin geçmesi zorunlu,
  onaylayan kişi gerekmez, zorla gönderme ve silme kapalı. İş adları (`test (ubuntu-latest, 22.x)` …) kurala yazılıdır:
  `ci.yml` matrisi değişirse koruma kuralı da güncellenmelidir, yoksa PR'lar birleşemez. İki iş sınıfında da birleştirme
  altı işin geçmesini bekler; kuralı aşmak için koruma kapatılmaz:
  - **Çekirdek iş** (`src/`, `bin/`, `types/`, `scripts/`, `.github/`, bağımlılıklar; güvenlik, gizlilik, yol,
    dosya sistemi, süreç ve CLI gibi platforma duyarlı kod): dal → push → PR → altı CI işinin bitmesi beklenir,
    sonuç (geçti/kaldı ve nedeni) raporlanır → kullanıcı onayıyla birleştirilir. Platform farklarını (ör. macOS
    `realpath`) yalnız CI yakalar.
  - **Küçük iş** (yalnız Markdown belge, yalnız test, kod davranışını değiştirmeyen yazım/yorum düzeltmesi):
    dal → push → PR yine açılır; birleştirme onayı CI bitmeden alınabilir, birleştirme altı iş geçince yapılır.
  - İş sınıfından emin değilseniz çekirdek iş sayın. Bir iş hem kod hem belge içeriyorsa çekirdektir.
  - Push, iş bitince tek seferde yapılır (her commit'te değil); dal GitHub'a gitmeden CI, PR ve yedek olmaz.
- Commit mesajı: Conventional Commits + Türkçe açıklama, ör. `fix(project): sır filtresindeki yanlış alarmları gider`.
- Birleştirilen dal yerelde ve GitHub'da silinir; yerel `main`, `origin/main` ile eşitlenir.

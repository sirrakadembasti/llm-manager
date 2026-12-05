import fs from 'node:fs';
import { configureNext } from './next-config.js';
import { execFileSync } from 'node:child_process';
import { packageInstalled } from './compiler.js';
import { INSTALL_SPEC, EXPRESS_SPEC, needsHostPackage, standalonePrerequisite } from './standalone.js';
import { PKG, COMPILED_HOSTS } from './project.js';
import readline from 'node:readline/promises';
import path from 'node:path';
import { readEnv } from '../envFile.js';
import { detectProjectType, detectEntryFile } from './detect.js';
import { initLLMProject } from './project.js';
import { injectIntoEntryFile } from './inject.js';
import { verifyIntegration, formatVerificationReport } from './verify.js';
import { probeAndOpenBrowser, probeCompiledHost } from './probe.js';
import { createChangeJournal } from './journal.js';
import { resolveInitOrigins } from './origins.js';
function isDeclined(answer) {
  const normalized = String(answer ?? '')
    .trim()
    .toLowerCase();
  return normalized === 'h' || normalized === 'hayır' || normalized === 'hayir';
}

export async function runInteractiveInit({
  cwd = process.cwd(),
  type,
  password,
  adminUser,
  authMode,
  hostAuthModule,
  adminRoles,
  pagePath,
  apiPath,
  allowedOrigins,
  port = 8010,
  hostPort,
  force = false,
  yes = false,
  openBrowser = true,
  autoCloseServer = false,
  handleSignals = false,
  askQuestion,
  logger = console.log,
  browserOpener,
  installRunner = execFileSync
} = {}) {
  const journal = createChangeJournal(cwd);
  let rl = null;
  const promptUser = promptText => {
    if (yes === true) return 'e';
    if (typeof askQuestion === 'function') {
      return askQuestion(promptText);
    }
    if (!rl) {
      rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    }
    return rl.question(promptText);
  };

  try {
    // Adım 1: Algılama ve Onay
    let detectedType = type || detectProjectType(cwd);
    if (
      !type &&
      fs.existsSync(path.join(cwd, 'package.json')) &&
      fs.readdirSync(cwd).some(name => name.endsWith('.csproj'))
    ) {
      if (yes) throw new Error('Node ve .NET birlikte bulundu: --type ile proje tipini açıkça seçin.');
      const choice = await promptUser('Node veya .NET? (node/dotnet): ');
      if (choice.trim().toLowerCase() === 'dotnet') detectedType = 'dotnet';
    }
    if (detectedType === 'unknown') throw new Error('Proje çatısı tanınamadı: --type ile proje tipini açıkça seçin.');
    if (['fastify', 'koa', 'hono', 'nestjs'].includes(detectedType))
      logger(
        detectedType +
          ': llm.fetch(request) / llm.handle({ method, resource, body, isAdmin }) ile elle bağlayın. Otomatik enjeksiyon yapılmaz.'
      );
    if (detectedType === 'tauri')
      logger('Tauri: HTTP istemcisi; yönetim sunucusunu ayrı süreçte npm run llm ile başlatın.');
    if (detectedType === 'electron')
      logger(
        'BrowserWindow webPreferences.preload için preload.cjs kullanın; renderer: window.llm.ask(prompt). Anahtar girişi: openLLMPanel().'
      );
    if (detectedType === 'nextjs')
      logger('Next.js: kalıcı disk veya host store gerekir; sunucusuz dosya deposu kalıcı değildir.');
    const entryFile = detectEntryFile(cwd, detectedType);
    logger(
      `\n[Adım 1/4] Algılanan senaryo: ${detectedType} | Hedef dosya: ${entryFile || '(otomatik bağlantı dosyası bulunamadı)'}`
    );
    const step1Answer = await promptUser('Onaylıyor musunuz? (E/h): ');
    if (isDeclined(step1Answer)) {
      logger('Kurulum kullanıcı tarafından iptal edildi.');
      return { aborted: true, step: 'detect' };
    }

    // Dependency installation is an explicit prerequisite, outside scaffold rollback.
    if (needsHostPackage(cwd, detectedType)) {
      const install = async (spec, label) => {
        logger('Host kurulumu, package-lock ve node_modules scaffold geri alma işleminde korunur.');
        if (yes) {
          logger('Host projede npm install ' + spec + ' çalıştırın.');
          return false;
        }
        const answer = await promptUser(label + ' (npm install ' + spec + ')? (e/H): ');
        if (!/^(e|evet|y|yes)$/i.test(String(answer).trim())) return false;
        installRunner('npm', ['install', spec], { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
        return true;
      };
      if (!packageInstalled(cwd, PKG) && (await install(INSTALL_SPEC, 'Paket projeye kurulsun mu'))) {
        if (!packageInstalled(cwd, PKG))
          throw new Error('Paket kurulumu doğrulanamadı; host node_modules klasörünü kontrol edin.');
      }
      // Next.js/Nuxt/SvelteKit yönetimi kendi rotalarında sunar; ayrı Express sunucusu ve Express gerekmez.
      if (packageInstalled(cwd, PKG) && !COMPILED_HOSTS.includes(detectedType) && !standalonePrerequisite(cwd)) {
        logger('Canlı yoklama ve bağımsız yönetim sunucusu için desteklenen Express gerekir.');
        if (await install(EXPRESS_SPEC, 'Express projeye kurulsun mu')) {
          if (!standalonePrerequisite(cwd))
            throw new Error('Express kurulumu doğrulanamadı; host bağımlılıklarını kontrol edin.');
        }
      }
    } else if (['spa', 'tauri'].includes(detectedType)) {
      logger('HTTP istemcisi: yönetim sunucusunu Node host projesinde ayrıca kurup başlatın.');
    }
    // Adım 2: Dosya Oluşturma, Otomatik Kod Ekleme ve Kontrol Onayı
    if (['spa', 'tauri'].includes(detectedType)) {
      allowedOrigins = resolveInitOrigins(cwd, allowedOrigins);
      if (!allowedOrigins && !yes) {
        allowedOrigins = await promptUser(
          'İzin verilen istemci origin adresi (ör. http://localhost:3000; boş: CORS kapalı): '
        );
      }
      if (!allowedOrigins) logger('CORS kapalı; istemci origin adresini LLM_ALLOWED_ORIGINS ile ayarlayabilirsiniz.');
    }
    const initRes = initLLMProject({
      cwd,
      type: detectedType,
      password,
      adminUser,
      authMode,
      hostAuthModule,
      adminRoles,
      pagePath,
      apiPath,
      allowedOrigins,
      force,
      journal
    });
    if (initRes.examplePasswordIgnored)
      logger(
        '.env.example içindeki LLM_ADMIN_PASSWORD kısa veya yer tutucu gibi göründüğü için kullanılmadı; rastgele parola üretildi.'
      );
    const writtenEnv = readEnv(path.join(cwd, '.env'));
    password = writtenEnv.LLM_ADMIN_PASSWORD;
    logger(
      writtenEnv.LLM_PROJECT_ROOT
        ? `Proje Asistanı kökü: LLM_PROJECT_ROOT=${writtenEnv.LLM_PROJECT_ROOT} (${path.isAbsolute(writtenEnv.LLM_PROJECT_ROOT) ? 'mutlak yol' : 'sunucunun çalışma dizinine göre'}; .env içinde değiştirilebilir).`
        : 'Proje Asistanı kökü boş bırakılmış; Projeyi tara için .env içinde LLM_PROJECT_ROOT tanımlayın.'
    );
    logger(
      `Yönetim yolu: ${initRes.pagePath}; API: ${initRes.apiPath}; giriş: ${initRes.authMode}. Menü değiştirilmez.`
    );
    if (detectedType === 'nextjs') await configureNext({ cwd, journal, promptUser, yes, logger, packageName: PKG });
    const injectRes = injectIntoEntryFile({
      cwd,
      type: detectedType,
      entryFile,
      esm: /\.tsx?$/i.test(entryFile || '') ? undefined : initRes.esm,
      journal
    });

    if (initRes.targetFramework) logger('Hedef çatı: ' + initRes.targetFramework + ' (' + initRes.targetFamily + ')');
    if (injectRes.reason) logger(injectRes.reason);
    logger('\n[Adım 2/4] Oluşturulan dosyalar ve kod eklemeleri:');
    if (initRes.createdFiles.length > 0) {
      logger(`📄 Oluşturulan dosyalar: ${initRes.createdFiles.join(', ')}`);
    } else {
      logger('📄 Yardımcı bağlantı dosyaları zaten mevcut.');
    }
    if (injectRes.diffPreview) {
      logger(`📝 ${injectRes.entryFile} dosyasına eklenen satırlar:\n${injectRes.diffPreview}`);
    } else if (injectRes.alreadyIntegrated) {
      logger(`📝 ${injectRes.entryFile} dosyası zaten entegre edilmiş.`);
    }

    const step2Answer = await promptUser(
      'Yapılan eklemeleri kontrol ettiniz mi, iç doğrulama adımına geçilsin mi? (E/h): '
    );
    if (isDeclined(step2Answer)) {
      journal.rollback();
      logger('Değişiklikler geri alındı (rollback).');
      return { aborted: true, rolledBack: true, step: 'inject' };
    }

    // Adım 3: Otomatik İç Kontrol
    const verification = verifyIntegration({ cwd, type: detectedType, entryFile });
    const reportText = formatVerificationReport(verification);
    logger(`\n[Adım 3/4] Otomatik İç Kontrol Raporu:\n${reportText}`);
    if (!verification.ok) {
      logger('\n❌ İç doğrulama başarısız oldu. Lütfen yukarıdaki çözüm önerilerini uygulayın.');
      const rollbackAnswer = yes ? 'e' : await promptUser('Değişiklikler geri alınsın mı? (E/h): ');
      const rolledBack = !isDeclined(rollbackAnswer);
      if (rolledBack) journal.rollback();
      return { ok: false, step: 'verify', verification, rolledBack };
    }

    // Host sessions cannot be verified using standalone Basic credentials.
    if (initRes.authMode === 'host') {
      logger(
        'Host oturumu adaptörü bağlandı. Hedef uygulamayı başlatıp yönetici ve yetkisiz kullanıcı ile erişimi doğrulayın; ayrı parola sunucusu başlatılmadı.'
      );
      return {
        ok: true,
        type: detectedType,
        entryFile,
        initRes,
        injectRes,
        verification,
        probe: {
          ok: false,
          url: initRes.pagePath,
          status: 0,
          startedServer: false,
          openedBrowser: false,
          skipped: true,
          reason: 'Host oturumuyla canlı doğrulama gerekli.'
        }
      };
    }
    // Adım 4: Canlı yönetim yoklaması ve tarayıcı açma
    if (COMPILED_HOSTS.includes(detectedType)) {
      const hostProbe = await probeCompiledHost({
        cwd,
        type: detectedType,
        hostPort,
        password,
        adminUser: readEnv(path.join(cwd, '.env')).LLM_ADMIN_USER,
        pagePath: initRes.pagePath,
        apiPath: initRes.apiPath,
        openBrowser,
        browserOpener
      });
      const hostName = { nextjs: 'Next.js', nuxt: 'Nuxt', sveltekit: 'SvelteKit' }[detectedType];
      if (hostProbe.hostVerified) {
        logger(`\n[Adım 4/4] ✅ Yönetim ekranı ${hostName} uygulamasında doğrulandı (${initRes.pagePath}).`);
        logger(`🌐 Yönetim Adresi: ${hostProbe.url}`);
      } else if (hostProbe.inProcess) {
        logger(
          `\n[Adım 4/4] ✅ Yönetim katmanı süreç içinde doğrulandı (parola, ${initRes.pagePath} ve ${initRes.apiPath} yolları, veri klasörü).`
        );
        logger(
          `${hostName} uygulaması çalışmıyor; ayrı sunucu açılmaz. Uygulamayı başlatın (ör. npm run dev) ve ${hostProbe.url} adresini açın.`
        );
      } else {
        logger(`\n[Adım 4/4] ❌ Yönetim katmanı doğrulanamadı; .env içindeki LLM_* değerlerini kontrol edin.`);
      }
      if (hostProbe.ok) logger('Parola .env dosyasında LLM_ADMIN_PASSWORD olarak saklandı.');
      return { ok: hostProbe.ok, type: detectedType, entryFile, initRes, injectRes, verification, probe: hostProbe };
    }
    const probe = await probeAndOpenBrowser({
      cwd,
      port,
      password,
      adminUser: readEnv(path.join(cwd, '.env')).LLM_ADMIN_USER,
      pagePath: initRes.pagePath,
      apiPath: initRes.apiPath,
      openBrowser,
      autoCloseStartedServer: autoCloseServer,
      handleSignals,
      startServerIfNeeded: !(['spa', 'tauri'].includes(detectedType) && !needsHostPackage(cwd, detectedType)),
      browserOpener
    });

    if (probe.ok) {
      logger(
        `\n[Adım 4/4] ✅ ${probe.startedServer ? 'Ayrı yönetim sunucusu' : 'Yönetim ekranı'} doğrulandı (${initRes.pagePath}).`
      );
      logger(`🌐 Yönetim Adresi: ${probe.url}`);
      logger('Parola .env dosyasında LLM_ADMIN_PASSWORD olarak saklandı.');
    }

    return {
      ok: probe.ok || (['spa', 'tauri'].includes(detectedType) && !needsHostPackage(cwd, detectedType)),
      type: detectedType,
      entryFile,
      initRes,
      injectRes,
      verification,
      probe
    };
  } catch (error) {
    journal.rollback();
    throw error;
  } finally {
    if (rl) {
      rl.close();
    }
  }
}

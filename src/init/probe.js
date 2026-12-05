import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PKG } from './project.js';
import { loadStandaloneServer } from './standalone.js';
import { readEnv } from '../envFile.js';
// Adres kabuk olmadan tek argüman olarak verilir; Windows'ta `cmd` argümanları yeniden ayrıştırdığı için explorer.exe kullanılır.
export function browserCommand(url, platform = process.platform) {
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Yalnız http/https adresi açılabilir.');
  const command = platform === 'win32' ? 'explorer.exe' : platform === 'darwin' ? 'open' : 'xdg-open';
  return { command, args: [parsed.href], options: { shell: false, detached: true, stdio: 'ignore' } };
}
function openDefaultBrowser(url) {
  try {
    const { command, args, options } = browserCommand(url);
    const child = spawn(command, args, options);
    child.on('error', () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

// Parola yalnız LLM Yonetimi'nin kendi 401 yanıtını veren sürece gönderilir: o portta başka bir uygulama
// dinliyorsa kimlik bilgisi ona sızmasın. Yönlendirmeler izlenmez.
async function fetchAdminPage(url, auth, timeoutMs) {
  const options = { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) };
  const challenge = await fetch(url, options);
  await challenge.body?.cancel();
  if (challenge.status !== 401 || challenge.headers.get('www-authenticate') !== 'Basic realm="LLM Yonetimi"')
    return { status: challenge.status, text: '' };
  const res = await fetch(url, { ...options, headers: { Authorization: auth } });
  return { status: res.status, text: res.status === 200 ? await res.text() : '' };
}

// Uygulamanın geliştirme sunucusu varsayılan portları (.env içindeki PORT önceliklidir).
const HOST_DEFAULT_PORTS = { nextjs: 3000, nuxt: 3000, sveltekit: 5173 };

// Next.js/Nuxt/SvelteKit yönetimi kendi rotalarında sunar. Ayrı Express sunucusu açılmaz:
// yönetim katmanı (parola, yollar, veri klasörü) süreç içinde doğrulanır; uygulama çalışıyorsa
// yönetim sayfası uygulamanın kendi adresinde de yoklanır.
export async function probeCompiledHost({
  cwd = process.cwd(),
  type,
  hostPort,
  password,
  adminUser,
  pagePath,
  apiPath,
  openBrowser = true,
  browserOpener
} = {}) {
  const env = readEnv(path.join(cwd, '.env'));
  adminUser ??= env.LLM_ADMIN_USER || 'admin';
  pagePath ??= env.LLM_PAGE_PATH || '/llm';
  apiPath ??= env.LLM_API_PATH || '/api/llm';
  password ??= env.LLM_ADMIN_PASSWORD;
  hostPort ??= Number(env.PORT) || HOST_DEFAULT_PORTS[type] || 3000;
  const dataDir = env.LLM_DATA_DIR ? path.resolve(cwd, env.LLM_DATA_DIR) : path.join(cwd, 'data');
  const auth = 'Basic ' + Buffer.from(adminUser + ':' + password).toString('base64');
  const marker = `data-api-base="${apiPath}"`;
  const url = `http://localhost:${hostPort}${pagePath}`;

  let inProcess;
  try {
    const { createLLMManager } = await loadHostCore(cwd);
    const manager = createLLMManager({ dataDir, adminUser, adminPassword: password, logger: { warn() {}, info() {} } });
    const request = pathname => new Request(`http://localhost${pathname}`, { headers: { authorization: auth } });
    const page = await manager.fetch(request(pagePath), { pagePath, apiPath });
    const profiles = await manager.fetch(request(`${apiPath}/profiles`), { pagePath, apiPath });
    inProcess = page.status === 200 && (await page.text()).includes(marker) && profiles.status === 200;
    await manager.close?.();
  } catch {
    inProcess = false;
  }

  let hostVerified;
  let status = 0;
  try {
    const res = await fetchAdminPage(`http://127.0.0.1:${hostPort}${pagePath}`, auth, 3000);
    status = res.status;
    hostVerified = res.status === 200 && res.text.includes(marker);
  } catch {
    hostVerified = false;
  }

  let openedBrowser = false;
  if (hostVerified && openBrowser === true) {
    try {
      if (typeof browserOpener === 'function') {
        await browserOpener(url);
        openedBrowser = true;
      } else openedBrowser = openDefaultBrowser(url);
    } catch {
      openedBrowser = false;
    }
  }
  return { ok: inProcess, inProcess, hostVerified, url, status, startedServer: false, openedBrowser };
}

async function loadHostCore(cwd) {
  const installed = path.join(cwd, 'node_modules', PKG, 'src', 'core.js');
  return await import(
    fs.existsSync(installed)
      ? pathToFileURL(fs.realpathSync(installed)).href
      : new URL('../core.js', import.meta.url).href
  );
}

export async function probeAndOpenBrowser({
  cwd = process.cwd(),
  port = 8010,
  password,
  adminUser,
  pagePath,
  apiPath,
  startServerIfNeeded = true,
  openBrowser = true,
  autoCloseStartedServer = false,
  handleSignals = false,
  browserOpener
} = {}) {
  const env = readEnv(path.join(cwd, '.env'));
  adminUser ??= env.LLM_ADMIN_USER || 'admin';
  pagePath ??= env.LLM_PAGE_PATH || '/llm';
  apiPath ??= env.LLM_API_PATH || '/api/llm';
  if (env.LLM_AUTH_MODE === 'host') {
    return {
      ok: false,
      url: pagePath,
      status: 0,
      startedServer: false,
      openedBrowser: false,
      skipped: true,
      reason: 'Host oturumu hedef uygulamada doğrulanmalıdır.'
    };
  }
  password ??= env.LLM_ADMIN_PASSWORD || crypto.randomBytes(18).toString('base64url');
  // Derlenen hostlar mutlak LLM_DATA_DIR kullanır; doğrulama sunucusu aynı klasöre yazmalı.
  const dataDir = env.LLM_DATA_DIR ? path.resolve(cwd, env.LLM_DATA_DIR) : path.join(cwd, 'data');
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid probe port');
  let url = `http://127.0.0.1:${port}${pagePath}`;
  const auth = 'Basic ' + Buffer.from(adminUser + ':' + password).toString('base64');
  let ok = false;
  let status = 0;
  let startedServer = false;
  let openedBrowser = false;
  let server;

  if (port > 0) {
    try {
      const res = await fetchAdminPage(url, auth, 3000);
      status = res.status;
      if (res.status === 200 && res.text.includes(`data-api-base="${apiPath}"`)) {
        ok = true;
      }
    } catch {
      ok = false;
    }
  }

  if (!ok && startServerIfNeeded === true) {
    const { createStandaloneServer } = await loadStandaloneServer(cwd);
    let srvInstance;
    try {
      srvInstance = await createStandaloneServer({
        port,
        host: '127.0.0.1',
        adminPassword: password,
        adminUser,
        pagePath,
        apiPath,
        chatTokens: env.LLM_CHAT_TOKENS,
        allowedOrigins: env.LLM_ALLOWED_ORIGINS || [],
        dataDir,
        handleSignals
      });
    } catch {
      srvInstance = await createStandaloneServer({
        port: 0,
        host: '127.0.0.1',
        adminPassword: password,
        adminUser,
        pagePath,
        apiPath,
        chatTokens: env.LLM_CHAT_TOKENS,
        allowedOrigins: env.LLM_ALLOWED_ORIGINS || [],
        dataDir,
        handleSignals
      });
    }
    server = srvInstance.server;
    startedServer = true;
    url = srvInstance.url;
    const actualPort = srvInstance.port;
    const catalogUrl = `http://127.0.0.1:${actualPort}${apiPath}/catalog`;

    try {
      const [pageRes, catRes] = await Promise.all([
        fetch(url, { headers: { Authorization: auth } }),
        fetch(catalogUrl, { headers: { Authorization: auth } })
      ]);
      status = pageRes.status;
      ok =
        pageRes.status === 200 &&
        catRes.status === 200 &&
        (await pageRes.text()).includes(`data-api-base="${apiPath}"`);
    } catch {
      ok = false;
    }
  }

  if (ok && openBrowser === true) {
    if (typeof browserOpener === 'function') {
      try {
        await browserOpener(url);
        openedBrowser = true;
      } catch {
        openedBrowser = false;
      }
    } else {
      openedBrowser = openDefaultBrowser(url);
    }
  }

  if (autoCloseStartedServer === true && server) {
    await new Promise(resolve => server.close(() => resolve()));
  }

  return {
    ok,
    url,
    status,
    startedServer,
    openedBrowser,
    ...(server ? { server } : {})
  };
}

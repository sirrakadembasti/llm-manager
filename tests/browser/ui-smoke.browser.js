import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createMockProvider } from '../helpers/mockProvider.js';

// Gerçek tarayıcı duman testi (K23): giriş → profil kaydet → model denemesi (SSE akışı) → sohbet kaydı → yeniden yükleme.
// Canlı sağlayıcı yoktur: model çağrısı yerel sahte sağlayıcıya gider. `npm run test:browser` ile koşar; `npm test` içinde değildir.
const root = join(import.meta.dirname, '..', '..');
const password = 'tarayici-test-parolasi';
const apiKey = 'synthetic-browser-key';

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

async function launchBrowser() {
  const attempts = [
    () => chromium.launch({ channel: 'chrome' }),
    ...(process.env.LLM_BROWSER_PATH ? [() => chromium.launch({ executablePath: process.env.LLM_BROWSER_PATH })] : []),
    () => chromium.launch()
  ];
  const errors = [];
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch (error) {
      errors.push(String(error.message).split('\n')[0]);
    }
  }
  const message = `Tarayıcı bulunamadı (Chrome kurun ya da LLM_BROWSER_PATH verin): ${errors.join(' | ')}`;
  // CI'da tarayıcı yoksa sessizce geçilmez.
  if (process.env.CI) assert.fail(message);
  return { missing: message };
}

async function startApp(t) {
  const dataDir = mkdtempSync(join(tmpdir(), 'llm-browser-data-'));
  const mock = createMockProvider();
  const { url: providerUrl } = await mock.start();
  const port = await freePort();
  const env = { ...process.env, LLM_ADMIN_PASSWORD: password, LLM_ALLOW_LOCAL_HTTP: 'true' };
  for (const name of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy'])
    delete env[name];
  const child = spawn(
    process.execPath,
    [join(root, 'bin', 'llm-manager.js'), '--port', String(port), '--data-dir', dataDir],
    { cwd: dataDir, env, stdio: 'ignore' }
  );
  t.after(async () => {
    if (child.exitCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await exited;
    }
    await mock.close();
    rmSync(dataDir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 20000;
  for (;;) {
    try {
      if ((await fetch(`${base}/api/llm/health`)).ok) break;
    } catch {
      // sunucu henüz dinlemiyor
    }
    assert.ok(Date.now() < deadline, 'sunucu 20 sn içinde başlamadı');
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  return { base, providerUrl, mock };
}

test('browser smoke: sign in, save a profile, run a model chat with streaming and keep the saved chat', async t => {
  const browser = await launchBrowser();
  if (browser.missing) return t.skip(browser.missing);
  t.after(() => browser.close());
  const { base, providerUrl, mock } = await startApp(t);

  const context = await browser.newContext({ httpCredentials: { username: 'admin', password } });
  const page = await context.newPage();
  const failures = [];
  page.on('pageerror', error => failures.push(error.message));

  await page.goto(`${base}/llm`);
  await page.locator('#profile-form').waitFor();

  await page.fill('#name', 'Tarayıcı profili');
  await page.selectOption('#provider', 'custom');
  await page.fill('#base-url', `${providerUrl}/v1`);
  await page.fill('#model', 'mock-model');
  await page.fill('#api-key', apiKey);
  await page.locator('#profile-form button[type="submit"]').click();
  await page.locator('#profiles').getByText('Tarayıcı profili').first().waitFor();

  await page.click('#project-tab');
  await page.selectOption('#project-mode', 'model');
  await page.fill('#project-prompt', 'Merhaba tarayıcı');
  await page.locator('#project-send').click();
  await page.locator('#project-conversation').getByText('mock streaming response').first().waitFor();
  const streamed = mock.getRequests().find(request => request.body?.stream === true);
  assert.ok(streamed, 'sohbet akışlı (SSE) istekle sağlayıcıya gitmeli');
  await page.locator('#assistant-session-list').getByText('Merhaba tarayıcı').first().waitFor();

  await page.reload();
  await page.click('#project-tab');
  await page.locator('#assistant-session-list').getByText('Merhaba tarayıcı').first().waitFor();
  assert.deepEqual(failures, [], 'sayfada yakalanmamış hata olmamalı');
});

test('browser smoke: the chat list opens and closes on a phone-sized screen', async t => {
  const browser = await launchBrowser();
  if (browser.missing) return t.skip(browser.missing);
  t.after(() => browser.close());
  const { base } = await startApp(t);

  const context = await browser.newContext({
    httpCredentials: { username: 'admin', password },
    viewport: { width: 375, height: 812 }
  });
  const page = await context.newPage();
  await page.goto(`${base}/llm`);
  await page.click('#project-tab');
  const toggle = page.locator('#assistant-nav-toggle');
  await toggle.waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  await page.locator('#assistant-nav').waitFor({ state: 'visible' });
  await page.click('#assistant-nav-close');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
});

test('browser: a second admin cannot silently overwrite a profile changed in another session', async t => {
  const browser = await launchBrowser();
  if (browser.missing) return t.skip(browser.missing);
  t.after(() => browser.close());
  const { base } = await startApp(t);
  const open = async () => {
    const context = await browser.newContext({ httpCredentials: { username: 'admin', password } });
    const page = await context.newPage();
    await page.goto(`${base}/llm`);
    await page.locator('#provider option[value="custom"]').waitFor({ state: 'attached' });
    return page;
  };
  const card = (page, name) => page.locator('article.card').filter({ has: page.locator('h3', { hasText: name }) });
  const idle = page => page.locator('#profile-form:not([aria-busy])').waitFor();
  const save = async page => {
    await page.locator('#profile-form button[type="submit"]').click();
    await page.locator('#notification.success, #notification.error').waitFor();
    await idle(page);
  };

  const first = await open();
  for (const name of ['Hedef', 'Diger']) {
    await first.click('#clear-form');
    await first.fill('#name', name);
    await first.selectOption('#provider', 'custom');
    await first.fill('#base-url', 'https://example.com/v1');
    await first.fill('#model', 'ilk-model');
    await first.fill('#api-key', apiKey);
    await save(first);
    await card(first, name).waitFor();
  }
  await card(first, 'Hedef').getByRole('button', { name: 'Düzenle' }).click();
  await first.fill('#max-output-tokens', '1000');

  const second = await open();
  await card(second, 'Hedef').getByRole('button', { name: 'Düzenle' }).click();
  await second.fill('#model', 'ikinci-model');
  await save(second);
  await card(second, 'Hedef').getByText('ikinci-model').waitFor();

  // İlgisiz işlem listeyi yeniler; form hâlâ eski içeriği gösterir.
  await card(first, 'Diger').getByRole('button', { name: 'Etkinleştir' }).click();
  await card(first, 'Hedef').getByText('ikinci-model').waitFor();
  await idle(first);
  await save(first);

  assert.match(await first.innerText('#notification'), /PROFILE_CONFLICT/);
  assert.match(await first.innerText('#notification'), /Düzenle/);
  assert.equal(await first.inputValue('#max-output-tokens'), '1000', 'formdaki değişiklik korunmalı');
  await card(first, 'Hedef').getByText('ikinci-model').waitFor();

  // Güncel kayıt yeniden açılınca kayıt başarılı olur ve diğer yöneticinin değişikliği kalır.
  await card(first, 'Hedef').getByRole('button', { name: 'Düzenle' }).click();
  await first.fill('#max-output-tokens', '1000');
  await save(first);
  await first.locator('#notification.success').waitFor();
  assert.equal(await first.inputValue('#model'), 'ikinci-model');
});

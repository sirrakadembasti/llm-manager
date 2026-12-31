import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import http from 'node:http';
import { createServer } from 'node:net';

const root = join(import.meta.dirname, '..');
const checkScript = join(root, 'scripts', 'acceptance', 'deploy-check.mjs');
const longScript = join(root, 'scripts', 'acceptance', 'long-request.mjs');
const run = promisify(execFile);
const password = 'kabul-test-parolasi';

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

async function startServer(port, dataDir, extra = []) {
  const child = spawn(
    process.execPath,
    [join(root, 'bin', 'llm-manager.js'), '--port', String(port), '--data-dir', dataDir, ...extra],
    {
      cwd: dataDir,
      env: { ...process.env, LLM_ADMIN_PASSWORD: password, LLM_ALLOW_LOCAL_HTTP: 'true' },
      stdio: 'ignore'
    }
  );
  return child;
}

async function stopServer(child) {
  if (child.exitCode !== null) return;
  const exited = new Promise(resolve => child.once('exit', resolve));
  child.kill();
  await exited;
}

const check = (base, phase, extra = []) =>
  run(process.execPath, [checkScript, '--base', base, '--phase', phase, '--wait', '20', ...extra], {
    env: { ...process.env, LLM_ADMIN_PASSWORD: password }
  });

test('deploy check script verifies access, CSRF and profile persistence across restarts', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'llm-deploy-check-'));
  const port = await freePort();
  let server = await startServer(port, dataDir);
  try {
    const created = await check(`http://127.0.0.1:${port}`, 'create');
    assert.match(created.stdout, /KABUL TAMAM \(create\)/);
    await stopServer(server);
    server = await startServer(port, dataDir);
    const verified = await check(`http://127.0.0.1:${port}`, 'verify');
    assert.match(verified.stdout, /KABUL TAMAM \(verify\)/);
    assert.doesNotMatch(created.stdout + verified.stdout, new RegExp(password));
  } finally {
    await stopServer(server);
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('deploy check script follows custom page and API paths behind a prefix', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'llm-deploy-prefix-'));
  const port = await freePort();
  const server = await startServer(port, dataDir, ['--page-path', '/stok/llm', '--api-path', '/stok/api/llm']);
  try {
    const result = await check(`http://127.0.0.1:${port}`, 'create', [
      '--page-path',
      '/stok/llm',
      '--api-path',
      '/stok/api/llm'
    ]);
    assert.match(result.stdout, /KABUL TAMAM \(create\)/);
  } finally {
    await stopServer(server);
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('deploy check script fails when the profile did not survive a restart', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'llm-deploy-empty-'));
  const port = await freePort();
  const server = await startServer(port, dataDir);
  try {
    await assert.rejects(check(`http://127.0.0.1:${port}`, 'verify'), error => {
      assert.match(error.stdout + error.stderr, /kabul profili bulunamadı/);
      return true;
    });
  } finally {
    await stopServer(server);
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('deployment acceptance workflow covers Docker, Nginx HTTPS with systemd and IIS', () => {
  const workflow = readFileSync(join(root, '.github', 'workflows', 'deploy-acceptance.yml'), 'utf8');
  // Kullanıcı kararı: kabul yalnız elle tetiklenir; zamanlanmış, etiket veya PR tetikleyicisi yoktur.
  const triggers = workflow.match(/^on:\r?\n((?: {2}.*\r?\n)+)/m)?.[1] ?? '';
  assert.deepEqual(
    [...triggers.matchAll(/^ {2}(\w+):/gm)].map(match => match[1]),
    ['workflow_dispatch'],
    'dağıtım kabulü yalnız workflow_dispatch ile çalışmalı'
  );
  for (const job of ['docker:', 'linux-service:', 'windows-iis:']) assert.match(workflow, new RegExp(`^  ${job}`, 'm'));
  assert.match(workflow, /docker build/);
  assert.match(workflow, /systemctl restart/);
  assert.match(workflow, /Restart=on-failure/);
  assert.match(workflow, /listen 443 ssl/);
  assert.match(workflow, /Install-WindowsFeature/);
  assert.match(workflow, /deploy-check\.mjs[^\n]*--phase verify/);
  assert.match(workflow, /::add-mask::/);
});

test('deployment acceptance runs the services behind Nginx and IIS with LLM_TRUST_PROXY=1', () => {
  const workflow = readFileSync(join(root, '.github', 'workflows', 'deploy-acceptance.yml'), 'utf8');
  // systemd servisleri aynı ortam dosyasını okur; Nginx tek ters vekildir.
  assert.match(workflow, /printf 'LLM_ADMIN_PASSWORD=%s\\nLLM_TRUST_PROXY=1\\n'[^\n]*\/etc\/llm-manager\.env/);
  // NSSM servisi IIS (URL Rewrite + ARR) arkasındadır.
  assert.match(workflow, /AppEnvironmentExtra[^\n]*LLM_ADMIN_PASSWORD=[^\n]*"LLM_TRUST_PROXY=1"/);
  // Docker işi doğrudan yayımlanır, ters vekil yoktur: güven açılmaz.
  const docker = workflow.split(/^ {2}linux-service:/m)[0];
  assert.doesNotMatch(docker, /LLM_TRUST_PROXY/);
});

test('long request script tells a proxy that waits from one that cuts the request', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'llm-deploy-long-'));
  const port = await freePort();
  const server = await startServer(port, dataDir);
  // Yanıt gelmeden 1,5 sn sonra kesen ters vekil: Nginx'in 504 davranışının küçük örneği.
  const proxy = http.createServer((req, res) => {
    const upstream = http.request({ port, host: '127.0.0.1', path: req.url, method: req.method, headers: req.headers });
    const timer = setTimeout(() => {
      upstream.destroy();
      res.writeHead(504).end();
    }, 1500);
    upstream.on('error', () => {});
    upstream.on('response', reply => {
      clearTimeout(timer);
      res.writeHead(reply.statusCode, reply.headers);
      reply.pipe(res);
    });
    req.pipe(upstream);
  });
  await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    proxy.closeAllConnections();
    proxy.close();
    await stopServer(server);
    rmSync(dataDir, { recursive: true, force: true });
  });
  const direct = `http://127.0.0.1:${port}`;
  const cutting = `http://127.0.0.1:${proxy.address().port}`;
  const long = (base, expected) =>
    run(process.execPath, [longScript, '--base', base, '--delay', '4', '--expect', expected], {
      env: { ...process.env, LLM_ADMIN_PASSWORD: password }
    });
  await check(direct, 'create');
  assert.match((await long(direct, 'ok')).stdout, /UZUN İSTEK TAMAM \(ok\)/);
  assert.match((await long(cutting, 'cut')).stdout, /UZUN İSTEK TAMAM \(cut\)/);
  await assert.rejects(long(cutting, 'ok'), error => /HTTP 504/.test(error.stdout));
});

test('deployment acceptance proves the documented proxy timeouts on Nginx and IIS', () => {
  const workflow = readFileSync(join(root, '.github', 'workflows', 'deploy-acceptance.yml'), 'utf8');
  const guide = readFileSync(join(root, 'docs', 'KULLANICI_KILAVUZU.md'), 'utf8');
  for (const setting of ['proxy_read_timeout 660s;', '/timeout:00:11:00']) {
    assert.ok(workflow.includes(setting), `iş akışı ${setting} ayarını sınamalı`);
    assert.ok(guide.includes(setting), `kılavuz ${setting} ayarını vermeli`);
  }
  const jobs = workflow.split(/^ {2}windows-iis:/m);
  for (const job of jobs) {
    assert.match(job, /long-request\.mjs[^\n]*--expect cut/);
    assert.match(job, /long-request\.mjs[^\n]*--expect ok/);
  }
});

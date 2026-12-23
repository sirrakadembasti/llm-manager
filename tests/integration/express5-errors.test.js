import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express5';
import { mountLLMManagement } from '../../src/index.js';

test('Express 5 host authenticates before parsing and preserves structured parser errors', async () => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'llm-express5-errors-'));
  let server;
  try {
    const app = express();
    mountLLMManagement(app, {
      dataDir,
      adminPassword: 'express5-test-password',
      rateLimit: false,
      bodyLimit: '1kb',
      logger: { info() {}, warn() {} }
    });
    app.use(express.json());
    server = await new Promise((resolve, reject) => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
      listener.once('error', reject);
    });
    const url = `http://127.0.0.1:${server.address().port}/api/llm/profiles`;
    for (const [body, authenticated, status, code] of [
      ['{', false, 401, 'UNAUTHORIZED'],
      [JSON.stringify({ padding: 'x'.repeat(2048) }), false, 401, 'UNAUTHORIZED'],
      ['{', true, 400, 'BODY_INVALID'],
      [JSON.stringify({ padding: 'x'.repeat(2048) }), true, 413, 'BODY_TOO_LARGE']
    ]) {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-LLM-CSRF': '1',
          'X-Request-Id': 'express5-acceptance',
          ...(authenticated
            ? { Authorization: 'Basic ' + Buffer.from('admin:express5-test-password').toString('base64') }
            : {})
        },
        body
      });
      const payload = await response.json();
      assert.equal(response.status, status);
      assert.equal(payload.code, code);
      assert.equal(payload.requestId, 'express5-acceptance');
      assert.equal(response.headers.get('x-request-id'), payload.requestId);
    }
  } finally {
    if (server) {
      server.closeAllConnections();
      await new Promise((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
    }
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('Express 5 host that parses JSON before the plugin keeps its normalized body', async t => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'llm-express5-parsed-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (req.body) req.body.name = 'Host normalized';
    next();
  });
  mountLLMManagement(app, {
    dataDir,
    adminPassword: 'express5-test-password',
    rateLimit: false,
    logger: { info() {}, warn() {} }
  });
  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.once('error', reject);
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });
  const url = `http://127.0.0.1:${server.address().port}/api/llm/profiles`;
  const headers = {
    Authorization: 'Basic ' + Buffer.from('admin:express5-test-password').toString('base64'),
    'X-LLM-CSRF': '1'
  };
  const saved = await fetch(url, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Parsed',
      provider: 'openai',
      model: 'gpt-4o',
      baseURL: 'https://api.openai.com/v1',
      apiKey: 'sk-parser-test-key'
    })
  });
  assert.equal(saved.status, 201, await saved.clone().text());
  assert.equal((await saved.json()).name, 'Host normalized');
  assert.equal((await fetch(url, { headers })).status, 200);
});

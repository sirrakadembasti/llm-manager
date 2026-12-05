import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { PROVIDERS } from '../src/providers.js';
import { checkProvider, runCatalogCheck } from '../scripts/check-catalog.js';
import { runLiveCheck } from '../scripts/live-check.mjs';

const KEY = 'sk-gizli-anahtar-yazdirilmaz';

// OpenAI uyumlu sahte sağlayıcı: model listesi xAI (`capabilities`) ve OpenRouter (`supported_parameters`) alanlarını taşır.
async function mockProvider(handler) {
  const requests = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null;
    requests.push({ method: req.method, url: req.url, auth: req.headers.authorization, body });
    handler(req, res, body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { baseURL: `http://127.0.0.1:${server.address().port}/v1`, requests, close: () => server.close() };
}

const json = (res, status, payload) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(payload));
};

const modelList = {
  data: [
    { id: 'model-a', capabilities: { reasoning_effort: ['low', 'high'], default_reasoning_effort: 'high' } },
    { id: 'model-b', supported_parameters: ['temperature', 'reasoning'] },
    { id: 'model-new' }
  ]
};

function capture() {
  const lines = [];
  const original = { log: console.log, error: console.error, warn: console.warn };
  const write = (...args) => lines.push(args.join(' '));
  console.log = console.error = console.warn = write;
  return { lines, restore: () => Object.assign(console, original) };
}

test('check-catalog: sonuç katalogda olmayan uzak modelleri ve model yetenek ayrıntılarını içerir', async () => {
  const mock = await mockProvider((req, res) => json(res, 200, modelList));
  try {
    const provider = {
      id: 'mock',
      name: 'Mock',
      transport: 'openai',
      baseURL: mock.baseURL,
      models: ['model-a', 'model-b', 'model-old']
    };
    const result = await checkProvider(provider, KEY, { allowLocalHttp: true });
    assert.deepEqual(result.missingInRemote, ['model-old']);
    assert.deepEqual(result.notInCatalog, ['model-new']);
    assert.deepEqual(result.details, {
      'model-a': { reasoningEffort: ['low', 'high'], defaultReasoningEffort: 'high' },
      'model-b': { supportedParameters: ['temperature', 'reasoning'] }
    });
  } finally {
    mock.close();
  }
});

test('check-catalog: publicModels sağlayıcısı anahtarsız ve Authorization başlığı olmadan denetlenir', async () => {
  const mock = await mockProvider((req, res) => json(res, 200, modelList));
  const out = capture();
  try {
    const providers = [
      { id: 'acik', name: 'Açık', transport: 'openai', baseURL: mock.baseURL, models: ['model-a'], publicModels: true }
    ];
    const code = await runCatalogCheck(['--json', '--allow-local-http'], { providers, env: {} });
    out.restore();
    assert.equal(code, 0);
    assert.equal(mock.requests.length, 1);
    assert.equal(mock.requests[0].auth, undefined);
    const report = JSON.parse(out.lines.join('\n'));
    assert.equal(report.providers[0].status, 'ok');
    assert.equal(report.providers[0].keyless, true);
    assert.deepEqual(report.providers[0].verified, ['model-a']);
  } finally {
    out.restore();
    mock.close();
  }
});

test('check-catalog --json: tek JSON belgesi yazar, anahtarı ve sağlayıcı hata metnindeki anahtarı göstermez', async () => {
  const failing = await mockProvider((req, res) => json(res, 401, { error: { message: `bad key ${KEY}` } }));
  const ok = await mockProvider((req, res) => json(res, 200, modelList));
  const out = capture();
  try {
    const providers = [
      { id: 'hatali', name: 'Hatalı', transport: 'openai', baseURL: failing.baseURL, models: ['model-a'] },
      { id: 'iyi', name: 'İyi', transport: 'openai', baseURL: ok.baseURL, models: ['model-a', 'model-old'] },
      { id: 'anahtarsiz', name: 'Anahtarsız', transport: 'openai', baseURL: ok.baseURL, models: ['model-a'] }
    ];
    const env = { PROVIDER_KEY_HATALI: KEY, IYI_API_KEY: KEY };
    const code = await runCatalogCheck(['--json', '--allow-local-http'], { providers, env });
    out.restore();
    assert.equal(code, 1);
    const text = out.lines.join('\n');
    assert.ok(!text.includes(KEY), 'anahtar çıktıda');
    const report = JSON.parse(text);
    assert.match(report.catalogVersion, /^\d{4}\.\d{2}$/);
    const byId = Object.fromEntries(report.providers.map(p => [p.id, p]));
    assert.equal(byId.hatali.status, 'error');
    assert.match(byId.hatali.error, /401/);
    assert.equal(byId.iyi.status, 'ok');
    assert.deepEqual(byId.iyi.missingInRemote, ['model-old']);
    assert.deepEqual(byId.iyi.notInCatalog, ['model-b', 'model-new']);
    assert.equal(byId.anahtarsiz.status, 'skipped');
  } finally {
    out.restore();
    failing.close();
    ok.close();
  }
});

test('katalog: OpenRouter model listesi anahtarsız okunur (publicModels), diğerleri anahtar ister', () => {
  const open = PROVIDERS.filter(p => p.publicModels).map(p => p.id);
  assert.deepEqual(open, ['openrouter']);
});

const chatReply = (res, body) => {
  if (body?.stream) {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'tam' } }] })}\n\n`);
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'am' }, finish_reason: 'stop' }] })}\n\n`);
    res.write(
      `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 7, completion_tokens: 2, total_tokens: 9 } })}\n\n`
    );
    res.end('data: [DONE]\n\n');
    return;
  }
  const content = body?.response_format ? '{"tamam":true}' : 'tamam';
  json(res, 200, {
    choices: [{ message: { content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 10, completion_tokens: 3, total_tokens: 13 }
  });
};

test('live-check: --confirm olmadan ücretli çağrı gönderilmez, yalnız gidecek istek gövdesi gösterilir', async () => {
  const mock = await mockProvider((req, res, body) =>
    req.url.endsWith('/models') ? json(res, 200, modelList) : chatReply(res, body)
  );
  const out = capture();
  try {
    const code = await runLiveCheck(
      [
        '--provider',
        'xai',
        '--model',
        'grok-4.7',
        '--base-url',
        mock.baseURL,
        '--allow-local-http',
        '--calls',
        'ask,json',
        '--thinking',
        'enabled'
      ],
      { env: { XAI_API_KEY: KEY } }
    );
    out.restore();
    assert.equal(code, 0);
    assert.equal(mock.requests.length, 0);
    const report = JSON.parse(out.lines.join('\n'));
    assert.equal(report.confirmed, false);
    assert.equal(report.totals.requests, 0);
    const ask = report.calls.find(c => c.call === 'ask');
    assert.equal(ask.planned, true);
    assert.equal(ask.body.reasoning_effort, 'medium');
    assert.equal(ask.body.messages, undefined);
    assert.ok(!out.lines.join('\n').includes(KEY));
  } finally {
    out.restore();
    mock.close();
  }
});

test('live-check: katalog kuralının reddettiği seçenek ağa çıkmadan yerel hata olarak raporlanır', async () => {
  const mock = await mockProvider((req, res, body) => chatReply(res, body));
  const out = capture();
  try {
    const code = await runLiveCheck(
      [
        ...['--provider', 'kimi', '--model', 'kimi-k3.1-pro', '--base-url', mock.baseURL, '--allow-local-http'],
        ...['--calls', 'ask', '--temperature', '0.4', '--confirm']
      ],
      { env: { KIMI_API_KEY: KEY } }
    );
    out.restore();
    assert.equal(code, 1);
    assert.equal(mock.requests.length, 0);
    const report = JSON.parse(out.lines.join('\n'));
    assert.equal(report.calls[0].ok, false);
    assert.equal(report.calls[0].code, 'RUNTIME_OPTIONS_INVALID');
    assert.equal(report.calls[0].requests, 0);
    assert.equal(report.totals.requests, 0);
  } finally {
    out.restore();
    mock.close();
  }
});

test('live-check --confirm: her çağrı tek istek, tekrar yok; istek ve token sayıları raporlanır', async () => {
  const mock = await mockProvider((req, res, body) =>
    req.url.endsWith('/models') ? json(res, 200, modelList) : chatReply(res, body)
  );
  const out = capture();
  try {
    const code = await runLiveCheck(
      [
        '--provider',
        'openai',
        '--model',
        'model-a',
        '--base-url',
        mock.baseURL,
        '--allow-local-http',
        '--calls',
        'models,ask,stream,json',
        '--confirm'
      ],
      { env: { OPENAI_API_KEY: KEY } }
    );
    out.restore();
    assert.equal(code, 0, out.lines.join('\n'));
    assert.equal(mock.requests.length, 4);
    assert.ok(mock.requests.every(r => r.auth === `Bearer ${KEY}`));
    const report = JSON.parse(out.lines.join('\n'));
    assert.ok(!out.lines.join('\n').includes(KEY));
    const byCall = Object.fromEntries(report.calls.map(c => [c.call, c]));
    assert.equal(byCall.models.inCatalogList, false);
    assert.equal(byCall.models.listed, true);
    assert.equal(byCall.ask.ok, true);
    assert.deepEqual(byCall.ask.usage, { inputTokens: 10, outputTokens: 3, totalTokens: 13 });
    assert.equal(byCall.stream.ok, true);
    assert.equal(byCall.stream.text, 'tamam');
    assert.equal(byCall.json.validJson, true);
    assert.equal(report.totals.requests, 4);
    assert.equal(report.totals.inputTokens, 10 + 7 + 10);
  } finally {
    out.restore();
    mock.close();
  }
});

test('live-check: sağlayıcı hatası tekrar denenmez ve anahtar sağlayıcı mesajından temizlenir', async () => {
  const mock = await mockProvider((req, res) => json(res, 503, { error: { message: `overloaded ${KEY}` } }));
  const out = capture();
  try {
    const code = await runLiveCheck(
      [
        '--provider',
        'openai',
        '--model',
        'model-a',
        '--base-url',
        mock.baseURL,
        '--allow-local-http',
        '--calls',
        'ask',
        '--confirm'
      ],
      { env: { OPENAI_API_KEY: KEY } }
    );
    out.restore();
    assert.equal(code, 1);
    assert.equal(mock.requests.length, 1);
    const report = JSON.parse(out.lines.join('\n'));
    assert.equal(report.calls[0].upstreamStatus, 503);
    assert.ok(!out.lines.join('\n').includes(KEY));
  } finally {
    out.restore();
    mock.close();
  }
});

test('live-check: anahtar yalnız ortamdan okunur; --api-key, bilinmeyen çağrı ve eksik anahtar reddedilir', async () => {
  const out = capture();
  try {
    assert.equal(await runLiveCheck(['--provider', 'openai', '--model', 'm', '--api-key', KEY], { env: {} }), 1);
    assert.equal(
      await runLiveCheck(['--provider', 'openai', '--model', 'm', '--calls', 'uydurma'], {
        env: { OPENAI_API_KEY: KEY }
      }),
      1
    );
    // Anahtar yalnız ağa çıkan çağrılar için gerekir (--confirm veya models).
    assert.equal(
      await runLiveCheck(['--provider', 'openai', '--model', 'm', '--calls', 'ask', '--confirm'], { env: {} }),
      1
    );
    assert.equal(await runLiveCheck(['--provider', 'openai', '--model', 'm', '--calls', 'models'], { env: {} }), 1);
    const before = out.lines.length;
    // Anahtarsız plan: gidecek istek gösterilir, ağa çıkılmaz.
    assert.equal(
      await runLiveCheck(['--provider', 'xai', '--model', 'grok-4.7', '--calls', 'ask', '--thinking', 'disabled'], {
        env: {}
      }),
      1
    );
    const plan = JSON.parse(out.lines.slice(before).join('\n'));
    assert.equal(plan.calls[0].code, 'RUNTIME_OPTIONS_INVALID');
    assert.equal(plan.totals.requests, 0);
    out.restore();
    const text = out.lines.join('\n');
    assert.ok(!text.includes(KEY));
    assert.match(text, /OPENAI_API_KEY/);
    assert.match(text, /uydurma/);
  } finally {
    out.restore();
  }
});

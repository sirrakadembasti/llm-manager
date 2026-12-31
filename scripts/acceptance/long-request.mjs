#!/usr/bin/env node
// Uzun istek kabulü: ters vekil arkasındaki sunucuya, yanıtı --delay sn sonra gelen tek bir istek atar.
// Sahte sağlayıcıyı kendisi 127.0.0.1 üzerinde açar; sunucuda LLM_ALLOW_LOCAL_HTTP=true gerekir. Model çağrısı yapmaz.
//
//   LLM_ADMIN_PASSWORD=... node scripts/acceptance/long-request.mjs --base https://llm.kabul.test \
//     --delay 150 --expect ok|cut [--api-path /api/llm] [--ca ca.pem]
//
// ok: vekil beklemeli, yanıt gelmeli. cut: vekil erken kesmeli ve sunucu sağlayıcı isteğini iptal etmeli.
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { parseArgs } from 'node:util';
import { Agent, fetch } from 'undici';

const { values } = parseArgs({
  options: {
    base: { type: 'string' },
    delay: { type: 'string', default: '150' },
    expect: { type: 'string', default: 'ok' },
    'api-path': { type: 'string', default: '/api/llm' },
    ca: { type: 'string' }
  }
});
const password = process.env.LLM_ADMIN_PASSWORD;
const delayMs = Number(values.delay) * 1000;
if (!values.base || !password || !(delayMs > 0) || !['ok', 'cut'].includes(values.expect)) {
  console.error('Kullanım: LLM_ADMIN_PASSWORD=... long-request.mjs --base <url> --delay <sn> --expect ok|cut');
  process.exit(2);
}

let cancelled = false;
const provider = http.createServer((req, res) => {
  req.resume();
  const timer = setTimeout(() => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'uzun' }, finish_reason: 'stop' }] }));
  }, delayMs);
  res.on('close', () => {
    clearTimeout(timer);
    cancelled ||= !res.writableEnded;
  });
});
await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve));

const dispatcher = new Agent({
  headersTimeout: 0,
  ...(values.ca ? { connect: { ca: readFileSync(values.ca, 'utf8') } } : {})
});
const headers = {
  authorization: `Basic ${Buffer.from(`${process.env.LLM_ADMIN_USER || 'admin'}:${password}`).toString('base64')}`,
  'content-type': 'application/json',
  'x-llm-csrf': '1'
};
const call = (method, path, body) =>
  fetch(`${values.base.replace(/\/+$/, '')}${values['api-path']}${path}`, {
    method,
    headers,
    dispatcher,
    body: JSON.stringify(body)
  });

let failure = '';
try {
  const saved = await call('POST', '/profiles', {
    name: 'Uzun istek kabulü',
    provider: 'custom',
    baseURL: `http://127.0.0.1:${provider.address().port}/v1`,
    model: 'kabul-model',
    apiKey: 'kabul-sahte-anahtar',
    timeoutMs: 300000
  });
  if (saved.status !== 201) throw new Error(`profil kaydedilemedi: HTTP ${saved.status} ${await saved.text()}`);
  const profile = await saved.json();
  const started = Date.now();
  const response = await call('POST', '/chat', {
    profileId: profile.id,
    messages: [{ role: 'user', content: 'kabul' }]
  });
  const text = await response.text();
  const elapsed = Date.now() - started;
  console.log(`HTTP ${response.status}, ${(elapsed / 1000).toFixed(1)} sn`);
  await call('DELETE', `/profiles/${profile.id}`, { revision: profile.revision });
  if (values.expect === 'ok') {
    if (response.status !== 200 || !text.includes('uzun') || elapsed < delayMs) failure = 'yanıt tamamlanmadı';
  } else {
    for (let i = 0; i < 50 && !cancelled && Date.now() - started < delayMs; i++)
      await new Promise(resolve => setTimeout(resolve, 100));
    if (![502, 504].includes(response.status) || elapsed >= delayMs) failure = 'vekil isteği erken kesmedi';
    else if (!cancelled) failure = 'sunucu sağlayıcı isteğini iptal etmedi';
  }
} catch (error) {
  failure = error.cause?.code || error.message;
}
console.log(failure ? `UZUN İSTEK BAŞARISIZ (${values.expect}): ${failure}` : `UZUN İSTEK TAMAM (${values.expect})`);
process.exit(failure ? 1 : 0);

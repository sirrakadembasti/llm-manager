import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PROVIDERS, MODEL_FAMILIES, CATALOG_VERSION, CATALOG_UPDATED_AT, modelFamily } from '../src/providers.js';
import { buildProviderRequest } from '../src/runtime.js';

const messages = [{ role: 'user', content: 'Merhaba' }];
const profile = (provider, model) => ({
  provider,
  model,
  baseURL: PROVIDERS.find(p => p.id === provider).baseURL,
  apiKey: 'k'
});

test('K18: model ailesi öneklerle ve sınır karakteriyle (. veya -) eşleşir', () => {
  // GPT-6: Luna ve 6.1 Terra 'none' kabul eder; Astra, 6.1 Sol ve 6.2 ailesi düşünmeyi kapatmaz (2026-12-05 belge teyidi).
  assert.equal(modelFamily('openai', 'gpt-6-luna').disableThinking, 'none');
  assert.equal(modelFamily('openai', 'gpt-6.1-terra').disableThinking, 'none');
  assert.equal(modelFamily('openai', 'gpt-6').disableThinking, false);
  assert.equal(modelFamily('openai', 'gpt-6.1-sol').disableThinking, false);
  assert.equal(modelFamily('openai', 'GPT-6-astra').disableThinking, false);
  assert.equal(modelFamily('openai', 'gpt-6.2-sol').disableThinking, false);
  assert.equal(modelFamily('anthropic', 'claude-mythos-5-2').thinking, 'adaptive');
  assert.equal(modelFamily('anthropic', 'claude-mythos-5-2').disableThinking, false);
  assert.deepEqual(modelFamily('openai', 'grok-4.7').rejects, ['stop']);
  assert.equal(modelFamily('openai', 'kimi-k3.1-pro-highspeed').enabledEffort, 'high');
  assert.equal(modelFamily('openai', 'deepseek-v4-pro').disableThinking, 'none');
  assert.equal(modelFamily('openai', 'gpt-5.1').disableThinking, 'low');
  assert.equal(modelFamily('anthropic', 'claude-sonnet-5-5-20260101').disableThinking, 'between_tools');
  // claude-fable-5-2: düşünme her zaman açık (adaptive), kapatma gönderilmez; fable-5-1 ile aynı aile.
  assert.equal(modelFamily('anthropic', 'claude-fable-5-2').thinking, 'adaptive');
  assert.equal(modelFamily('anthropic', 'claude-fable-5-2').disableThinking, false);
  assert.equal(modelFamily('anthropic', 'claude-fable-5-1').disableThinking, false);
  assert.equal(modelFamily('google', 'models/gemini-3.8-flash').thinking, 'level');
  // Önek sınırı: gpt-60, onyx, gemini-30 aileye girmez; başka taşımanın ailesi de uygulanmaz.
  for (const [transport, model] of [
    ['openai', 'gpt-60'],
    ['openai', 'omni-moderation'],
    ['openai', 'llama-3'],
    // Kapanmış veya 1 yılı aşmış modeller kural ailesinden çıkarıldı (2026-11-21).
    ['openai', 'o1'],
    ['openai', 'o3-mini'],
    ['openai', 'o4-mini'],
    ['google', 'gemini-2.5-pro'],
    ['google', 'gemini-2.5-flash-lite'],
    ['google', 'gemini-30'],
    ['anthropic', 'claude-opus-5-50'],
    ['anthropic', 'gpt-6'],
    ['openai', 'grok-3'],
    ['openai', 'kimi-k2'],
    ['openai', 'deepseek-chat'],
    ['openai', undefined]
  ])
    assert.equal(modelFamily(transport, model), null, `${transport}/${model}`);
});

test('K18: katalogdaki ailelerin yapısı geçerli ve OpenAI uyumlu her sağlayıcı yeteneklerini açıkça tanımlar', () => {
  const transports = new Set(['openai', 'anthropic', 'google']);
  for (const family of MODEL_FAMILIES) {
    assert.ok(transports.has(family.transport), JSON.stringify(family));
    assert.ok(Array.isArray(family.match) && family.match.length > 0, JSON.stringify(family));
    assert.ok(family.match.every(prefix => prefix === prefix.toLowerCase() && !/[\s*]/.test(prefix)));
  }
  const styles = new Set(['reasoning_effort', 'thinking_object', 'enable_thinking']);
  for (const provider of PROVIDERS.filter(item => item.transport === 'openai')) {
    assert.ok(['max_tokens', 'max_completion_tokens'].includes(provider.tokenField), provider.id);
    assert.equal(typeof provider.streamUsage, 'boolean', provider.id);
    assert.ok(styles.has(provider.thinkingStyle), provider.id);
  }
});

test('K18: katalogda olmayan model adı için ek alan gönderilmez', () => {
  const unknown = 'bilinmeyen-model-9';
  const openai = buildProviderRequest(profile('openai', unknown), messages, { thinking: 'disabled' });
  assert.equal('reasoning_effort' in openai.body, false);
  assert.equal(openai.body.temperature, undefined);
  const withSampling = buildProviderRequest(profile('openai', unknown), messages, { temperature: 0.3 });
  assert.equal(withSampling.body.temperature, 0.3);
  const anthropic = buildProviderRequest(profile('anthropic', 'claude-yeni-9-9'), messages, { thinking: 'disabled' });
  assert.equal('thinking' in anthropic.body, false);
  const google = buildProviderRequest(profile('google', 'gemini-yeni-9'), messages, { thinking: 'enabled' });
  assert.equal(google.body.generationConfig.thinkingConfig, undefined);
});

test('K18: taşıma dosyalarında model adı düzenli ifadesi kalmaz', () => {
  for (const file of ['openai', 'anthropic', 'google']) {
    const source = fs.readFileSync(new URL(`../src/transports/${file}.js`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /\/\^[^/\n]*(?:gpt|claude|gemini|o\\d)/i, file);
    assert.doesNotMatch(source, /profile\.model\s*\)?\.(?:startsWith|test)|\.test\(profile\.model/, file);
  }
});

test('K18: kapanmış veya 1 yılı aşmış modeller katalogdan çıkarıldı', () => {
  const models = id => PROVIDERS.find(p => p.id === id).models;
  for (const gone of ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'])
    assert.ok(!models('groq').includes(gone), gone);
  // Kapanış duyurusu olmayan, Groq'un önerdiği yedekler ve Cohere'in öteki modelleri korunur.
  assert.ok(models('groq').includes('openai/gpt-oss-120b'));
  assert.ok(models('cohere').includes('command-a-plus-05-2026'));
  assert.deepEqual(models('cohere'), ['command-a-plus-05-2026']);
  // Belge teyidiyle düzeltilenler (2026-11-27): MiniMax resmî adı -Preview; Together'da Qwen3.8-Flash bulunamadı.
  assert.deepEqual(models('minimax'), ['MiniMax-M3.1-Flash-Preview', 'MiniMax-M3']);
  assert.deepEqual(models('together'), ['deepseek-ai/DeepSeek-V4-Pro-0813', 'deepseek-ai/DeepSeek-V4.1-Flash-1017']);
  // Anthropic: en yeni model başta; fable-5-1 hâlâ sunulduğundan (kapanış duyurusu yok) listede kalır.
  assert.deepEqual(models('anthropic'), [
    'claude-mythos-5-2',
    'claude-fable-5-2',
    'claude-fable-5-1',
    'claude-opus-5-5',
    'claude-sonnet-5-5',
    'claude-haiku-5-5'
  ]);
  // Katalog içeriği değişince sürüm ve tarih de güncellenir.
  // 2026-12-05: OpenAI 6.2/6.1 Terra ve canlı doğrulanan Gemini 4 modelleri eklendi.
  assert.deepEqual(models('openai'), [
    'gpt-6.2-sol',
    'gpt-6.2-astra',
    'gpt-6.1-sol',
    'gpt-6.1-terra',
    'gpt-6-astra',
    'gpt-6-luna'
  ]);
  for (const model of ['gemini-4-hydrogen', 'gemini-4-carbon', 'gemini-4-neon'])
    assert.ok(models('google').includes(model), model);
  assert.equal(CATALOG_VERSION, '2026.12');
  assert.equal(CATALOG_UPDATED_AT, '2026-12-05');
});

test('Katalog kuralı: kapatılamayan düşünme ve reddedilen parametreler yerel RUNTIME_OPTIONS_INVALID verir', () => {
  const invalid = error =>
    error.code === 'RUNTIME_OPTIONS_INVALID' && error.status === 400 && error.retryable === false;
  const request = (provider, model, opts) => buildProviderRequest(profile(provider, model), messages, opts);
  // OpenAI: Astra düşünmeyi kapatamaz; Luna ve 6.1 Terra 'none' ile kapatır ve örneklemeye izin verir.
  assert.throws(() => request('openai', 'gpt-6-astra', { thinking: 'disabled' }), invalid);
  assert.throws(() => request('openai', 'gpt-6.2-sol', { thinking: 'disabled' }), invalid);
  for (const model of ['gpt-6-luna', 'gpt-6.1-terra']) {
    const body = request('openai', model, { thinking: 'disabled', temperature: 0.2 }).body;
    assert.equal(body.reasoning_effort, 'none', model);
    assert.equal(body.temperature, 0.2, model);
  }
  // xAI Grok 4.5+: düşünme kapanmaz, stop reddedilir; açıkken varsayılan efor.
  assert.throws(
    () => request('xai', 'grok-4.7', { stop: ['SON'] }),
    error => invalid(error) && /stop/.test(error.message)
  );
  assert.throws(() => request('xai', 'grok-4.7', { thinking: 'disabled' }), invalid);
  assert.equal(request('xai', 'grok-4.7', { thinking: 'enabled' }).body.reasoning_effort, 'medium');
  // Kimi K3: medium yok (low/high/max), sıcaklık ve top_p sabit.
  assert.equal(request('kimi', 'kimi-k3.1-pro', { thinking: 'enabled' }).body.reasoning_effort, 'high');
  assert.throws(
    () => request('kimi', 'kimi-k3.1-pro', { temperature: 0.5 }),
    error => invalid(error) && /temperature/.test(error.message)
  );
  assert.throws(
    () => request('kimi', 'kimi-k3.1-pro', { topP: 0.9 }),
    error => invalid(error) && /top_p/.test(error.message)
  );
  assert.throws(() => request('kimi', 'kimi-k3.1-pro', { thinking: 'disabled' }), invalid);
  // DeepSeek: 'none' düşünmeyi kapatır.
  assert.equal(request('deepseek', 'deepseek-flash', { thinking: 'disabled' }).body.reasoning_effort, 'none');
  // Kuralı olmayan model aynı sağlayıcıda etkilenmez.
  assert.deepEqual(request('xai', 'grok-yeni', { stop: ['SON'] }).body.stop, ['SON']);
});

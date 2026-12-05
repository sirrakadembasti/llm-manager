#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { PROVIDERS, CATALOG_VERSION } from '../src/providers.js';
import { getTransport } from '../src/transports/index.js';
import { providerEndpoint, providerAuthHeaders } from '../src/runtime.js';
import { providerFetch } from '../src/providerTransport.js';

const options = {
  provider: { type: 'string', short: 'p' },
  'api-key': { type: 'string', short: 'k' },
  'allow-local-http': { type: 'boolean', default: false },
  json: { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h' }
};

export function resolveApiKey(providerId, overrideKey, env = process.env) {
  if (overrideKey) return overrideKey;
  const envCandidates = [
    `PROVIDER_KEY_${providerId.toUpperCase()}`,
    `${providerId.toUpperCase()}_API_KEY`,
    'LLM_API_KEY'
  ];
  for (const envKey of envCandidates) {
    if (env[envKey]) return env[envKey];
  }
  return null;
}

export async function checkProvider(provider, apiKey, networkOptions = {}) {
  const dummyProfile = {
    provider: provider.id,
    baseURL: provider.baseURL,
    apiKey,
    transport: provider.transport
  };

  const transport = getTransport(provider.transport);
  const url = providerEndpoint(dummyProfile, 'models', networkOptions);
  // publicModels: listeyi anahtarsız sunan sağlayıcı (OpenRouter); anahtar yoksa Authorization gönderilmez.
  const headers = apiKey ? providerAuthHeaders(dummyProfile) : {};

  const res = await providerFetch(url, {
    headers,
    signal: AbortSignal.timeout(15000),
    ...networkOptions
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${res.statusText}`);
  }

  const payload = await res.json();
  const remoteModels = transport.parseModels(payload);
  const remoteSet = new Set(remoteModels);

  const catalogModels = provider.models || [];
  const verified = [];
  const missingInRemote = [];

  for (const model of catalogModels) {
    if (remoteSet.has(model)) {
      verified.push(model);
    } else {
      missingInRemote.push(model);
    }
  }

  const catalogSet = new Set(catalogModels);
  const notInCatalog = remoteModels.filter(model => !catalogSet.has(model));
  // Listede modelin yetenekleri varsa (xAI `capabilities`, OpenRouter `supported_parameters`) katalog modelleri için
  // raporlanır; aile kuralları bunlarla karşılaştırılabilir.
  const details = {};
  for (const item of Array.isArray(payload?.data) ? payload.data : []) {
    if (!catalogSet.has(item?.id)) continue;
    const detail = {};
    if (Array.isArray(item.capabilities?.reasoning_effort)) detail.reasoningEffort = item.capabilities.reasoning_effort;
    if (item.capabilities?.default_reasoning_effort)
      detail.defaultReasoningEffort = item.capabilities.default_reasoning_effort;
    if (Array.isArray(item.supported_parameters)) detail.supportedParameters = item.supported_parameters;
    if (Object.keys(detail).length) details[item.id] = detail;
  }

  return {
    remoteCount: remoteModels.length,
    catalogCount: catalogModels.length,
    verified,
    missingInRemote,
    notInCatalog,
    details,
    sampleRemote: remoteModels.slice(0, 5),
    remoteModels
  };
}

export async function runCatalogCheck(argv = process.argv.slice(2), { providers = PROVIDERS, env = process.env } = {}) {
  const { values } = parseArgs({ args: argv, options, allowPositionals: false });
  const asJson = values.json;
  // --json: insan okunur satırlar yerine sonda tek JSON belgesi yazılır.
  const log = asJson ? () => {} : console.log;
  const report = { catalogVersion: CATALOG_VERSION, providers: [] };

  if (values.help) {
    console.log(`
Kullanım:
  node scripts/check-catalog.js [seçenekler]

Seçenekler:
  -p, --provider <id>     Yalnızca belirtilen sağlayıcıyı kontrol et (örn. openai, anthropic)
  -k, --api-key <key>     Yalnızca --provider ile kullanılır (tercih: PROVIDER_KEY_<ID> ya da <ID>_API_KEY ortam değişkeni)
  --allow-local-http      Yerel HTTP uç noktalarına (örn. ollama) izin ver
  --json                  Sonucu tek JSON belgesi olarak yaz (katalog farkı: missingInRemote, notInCatalog, details)
  -h, --help              Yardım mesajını göster
`);
    return 0;
  }

  // A shared override must never be sent to every provider in the catalog.
  if (values['api-key'] && !values.provider) {
    console.error('--api-key yalnızca --provider ile kullanılabilir.');
    return 1;
  }

  log('--- llm-manager Katalog Doğrulama Aracı ---');
  const targetProviders = values.provider ? providers.filter(p => p.id === values.provider) : providers;

  if (values.provider && targetProviders.length === 0) {
    console.error(`Bilinmeyen sağlayıcı: "${values.provider}".`);
    return 1;
  }

  const networkOptions = {
    allowLocalHttp: values['allow-local-http']
  };

  let checkedCount = 0;
  let hasErrors = false;

  for (const provider of targetProviders) {
    if (!provider.baseURL) {
      log(`[ATLANDI] ${provider.name} (${provider.id}): Sabit baseURL tanımlanmamış.`);
      report.providers.push({ id: provider.id, status: 'skipped', reason: 'baseURL yok' });
      continue;
    }

    const apiKey = values.provider
      ? resolveApiKey(provider.id, values['api-key'], env)
      : env[`PROVIDER_KEY_${provider.id.toUpperCase()}`] || env[`${provider.id.toUpperCase()}_API_KEY`];
    const keyless = !apiKey && provider.publicModels === true;
    if (!apiKey && !keyless) {
      log(`[ATLANDI] ${provider.name} (${provider.id}): API anahtarı yok (sağlamak için -k veya env tanımlayın).`);
      report.providers.push({ id: provider.id, status: 'skipped', reason: 'API anahtarı yok' });
      continue;
    }
    const clean = text => (apiKey ? String(text).split(apiKey).join('[anahtar]') : String(text));

    checkedCount++;
    if (!asJson)
      process.stdout.write(`[KONTROL] ${provider.name} (${provider.id})${keyless ? ' [anahtarsız]' : ''}... `);

    try {
      const result = await checkProvider(provider, apiKey, networkOptions);
      const { remoteCount, verified, missingInRemote, notInCatalog, details } = result;
      report.providers.push({
        id: provider.id,
        status: 'ok',
        keyless,
        remoteCount,
        verified,
        missingInRemote,
        notInCatalog,
        details
      });
      if (missingInRemote.length > 0) hasErrors = true;
      if (asJson) continue;
      console.log('BAŞARILI');
      console.log(`  * Uzak model sayısı: ${result.remoteCount}`);
      console.log(`  * Hesabın model listesi: ${result.remoteModels.join(', ') || 'Yok'}`);
      console.log(`  * Katalogda olmayan uzak modeller: ${notInCatalog.length}`);
      for (const [model, detail] of Object.entries(details)) console.log(`  * ${model}: ${JSON.stringify(detail)}`);
      console.log(
        `  * Doğrulanan katalog modelleri (${result.verified.length}/${result.catalogCount}): ${result.verified.join(', ') || 'Yok'}`
      );
      if (result.missingInRemote.length > 0) {
        console.warn(
          `  * DİKKAT: Uzak listede bulunamayan katalog modelleri (${result.missingInRemote.length}): ${result.missingInRemote.join(', ')}`
        );
      }
    } catch (err) {
      hasErrors = true;
      report.providers.push({ id: provider.id, status: 'error', keyless, error: clean(err.message) });
      if (asJson) continue;
      console.log('HATA');
      console.error(`  * ${clean(err.message)}`);
    }
  }

  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
    return hasErrors ? 1 : 0;
  }
  console.log('-------------------------------------------');
  console.log(`Tamamlandı: ${checkedCount} sağlayıcı kontrol edildi.`);
  return hasErrors ? 1 : 0;
}

const isDirectRun = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));
if (isDirectRun) {
  runCatalogCheck().then(code => {
    if (code !== 0) process.exit(code);
  });
}

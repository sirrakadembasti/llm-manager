#!/usr/bin/env node
// Tek sağlayıcı/model için sınırlı canlı deneme. Anahtar yalnız ortam değişkeninden okunur ve hiçbir çıktıya yazılmaz.
// --confirm verilmeden ücretli çağrı gönderilmez: yalnız gidecek istek gövdesi (mesajlar hariç) gösterilir.
// Her çağrı tek istektir (tekrar ve yedek model yok); sonuçta istek ve sağlayıcının bildirdiği token sayıları raporlanır.
import { parseArgs } from 'node:util';
import { PROVIDERS } from '../src/providers.js';
import { buildProviderRequest, generateProfileResponse, generateProfileStream } from '../src/runtime.js';
import { checkProvider, resolveApiKey } from './check-catalog.js';

const options = {
  provider: { type: 'string', short: 'p' },
  model: { type: 'string', short: 'm' },
  calls: { type: 'string', default: 'models,ask' },
  thinking: { type: 'string' },
  'max-output-tokens': { type: 'string' },
  temperature: { type: 'string' },
  'base-url': { type: 'string' },
  'allow-local-http': { type: 'boolean', default: false },
  confirm: { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h' }
};

// models ücretsizdir (yalnız liste GET); diğerleri model çağrısıdır.
const CALLS = {
  ask: { messages: [{ role: 'user', content: 'Yalnız "tamam" yaz.' }], opts: {} },
  stream: { messages: [{ role: 'user', content: 'Yalnız "tamam" yaz.' }], opts: {} },
  json: {
    messages: [{ role: 'user', content: 'Yalnız {"tamam": true} JSON nesnesini döndür.' }],
    opts: { responseFormat: 'json' }
  },
  stop: {
    messages: [{ role: 'user', content: 'Yalnız şunu yaz: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10' }],
    opts: { stop: ['5,'] }
  }
};

const HELP = `
Kullanım:
  node scripts/live-check.mjs --provider <id> --model <model> [seçenekler]

Seçenekler:
  --calls <liste>          Virgüllü: models, ask, stream, json, stop (varsayılan: models,ask)
  --thinking <değer>       auto | enabled | disabled
  --max-output-tokens <n>  Çıktı sınırı (düşünen modellerde 8192 önerilir)
  --temperature <n>        Sıcaklık (katalog kuralı reddederse istek gönderilmez)
  --base-url <url>         Katalogdaki adres yerine (yerel sağlayıcı için --allow-local-http)
  --confirm                Ücretli model çağrılarını gerçekten gönder; yoksa yalnız plan yazılır
  -h, --help               Yardım

Anahtar yalnız ortamdan okunur: PROVIDER_KEY_<ID>, <ID>_API_KEY veya LLM_API_KEY. Komut satırından anahtar alınmaz.
`;

const pickUsage = usage =>
  usage
    ? {
        inputTokens: usage.inputTokens ?? 0,
        outputTokens: usage.outputTokens ?? 0,
        totalTokens: usage.totalTokens ?? 0
      }
    : null;

const failure = error => ({
  ok: false,
  code: error.code ?? null,
  message: error.message,
  upstreamStatus: error.upstreamStatus ?? null,
  providerMessage: error.providerMessage ?? null,
  ...(error.usage ? { usage: pickUsage(error.usage) } : {})
});

async function runCall(name, profile, network) {
  const { messages, opts } = CALLS[name];
  const started = Date.now();
  if (name === 'stream') {
    let text = '';
    let done = null;
    let deltas = 0;
    try {
      for await (const event of generateProfileStream(messages, profile, { ...network, ...opts })) {
        if (event.type === 'delta') {
          deltas++;
          text += event.text ?? '';
        } else if (event.type === 'done') done = event;
      }
      return {
        ok: true,
        ms: Date.now() - started,
        deltas,
        finishReason: done?.finishReason ?? null,
        usage: pickUsage(done?.usage),
        text
      };
    } catch (error) {
      return { ...failure(error), ms: Date.now() - started, deltas };
    }
  }
  try {
    const result = await generateProfileResponse(messages, profile, { ...network, ...opts, raw: true });
    const report = {
      ok: true,
      ms: Date.now() - started,
      finishReason: result.finishReason ?? null,
      usage: pickUsage(result.usage),
      content: String(result.content).slice(0, 300)
    };
    if (name === 'json') {
      try {
        JSON.parse(result.content);
        report.validJson = true;
      } catch {
        report.validJson = false;
      }
    }
    if (name === 'stop') report.stoppedBefore6 = !String(result.content).includes('6');
    return report;
  } catch (error) {
    return { ...failure(error), ms: Date.now() - started };
  }
}

export async function runLiveCheck(argv = process.argv.slice(2), { env = process.env } = {}) {
  let values;
  try {
    ({ values } = parseArgs({ args: argv, options, allowPositionals: false, strict: true }));
  } catch (error) {
    // Bilinmeyen seçenek (ör. --api-key) değeriyle birlikte yankılanmaz.
    console.error(
      `Geçersiz seçenek: ${error.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION' ? 'bilinmeyen seçenek' : error.message}. Anahtar yalnız ortamdan okunur.`
    );
    return 1;
  }
  if (values.help) {
    console.log(HELP);
    return 0;
  }
  const entry = PROVIDERS.find(p => p.id === values.provider);
  if (!entry || !values.model) {
    console.error('--provider (katalogdaki kimlik) ve --model gerekli.');
    return 1;
  }
  const calls = values.calls
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const unknown = calls.filter(name => name !== 'models' && !CALLS[name]);
  if (unknown.length) {
    console.error(`Bilinmeyen çağrı: ${unknown.join(', ')} (geçerli: models, ${Object.keys(CALLS).join(', ')}).`);
    return 1;
  }
  const realKey = resolveApiKey(entry.id, null, env);
  const envName = `${entry.id.toUpperCase()}_API_KEY`;
  // Anahtar yalnız ağa çıkan çağrılar için gerekir; anahtarsız plan, gidecek isteği göstermek için yer tutucu kullanır.
  if (!realKey && (values.confirm || calls.includes('models'))) {
    console.error(
      `Anahtar yok: PROVIDER_KEY_${entry.id.toUpperCase()}, ${envName} veya LLM_API_KEY ortam değişkenini tanımlayın.`
    );
    return 1;
  }
  const apiKey = realKey || 'plan-icin-anahtar-yok';
  const clean = value => JSON.stringify(value, null, 2).split(apiKey).join('[anahtar]');

  // Bellekte geçici profil: kayıtlı profile dokunulmaz.
  const profile = {
    id: 'gecici',
    name: 'gecici',
    provider: entry.id,
    transport: entry.transport,
    baseURL: values['base-url'] || entry.baseURL,
    model: values.model,
    apiKey,
    ...(values.thinking ? { thinking: values.thinking } : {}),
    ...(values['max-output-tokens'] ? { maxOutputTokens: Number(values['max-output-tokens']) } : {})
  };
  // Örnekleme seçenekleri profilden değil çağrı seçeneklerinden istek gövdesine gider.
  const network = {
    allowLocalHttp: values['allow-local-http'],
    ...(values.temperature !== undefined ? { temperature: Number(values.temperature) } : {})
  };
  const report = { provider: entry.id, model: values.model, confirmed: values.confirm, calls: [], totals: {} };

  for (const name of calls) {
    if (name === 'models') {
      try {
        const result = await checkProvider(
          { ...entry, baseURL: profile.baseURL, models: [values.model] },
          apiKey,
          network
        );
        report.calls.push({
          call: 'models',
          requests: 1,
          ok: true,
          listed: result.verified.includes(values.model),
          inCatalogList: entry.models.includes(values.model),
          remoteCount: result.remoteCount,
          details: result.details[values.model] ?? null
        });
      } catch (error) {
        report.calls.push({ call: 'models', requests: 1, ...failure(error) });
      }
      continue;
    }
    // Katalog kuralları (reddedilen alan, kapatılamayan düşünme) ağa çıkmadan burada yakalanır.
    let request;
    try {
      request = buildProviderRequest(profile, CALLS[name].messages, {
        ...network,
        ...CALLS[name].opts,
        stream: name === 'stream'
      });
    } catch (error) {
      report.calls.push({ call: name, requests: 0, ...failure(error) });
      continue;
    }
    if (!values.confirm) {
      const { messages: _messages, contents: _contents, ...body } = request.body;
      report.calls.push({ call: name, requests: 0, planned: true, host: new URL(request.url).host, body });
      continue;
    }
    report.calls.push({ call: name, requests: 1, ...(await runCall(name, profile, network)) });
  }

  report.totals = report.calls.reduce(
    (sum, call) => ({
      requests: sum.requests + call.requests,
      inputTokens: sum.inputTokens + (call.usage?.inputTokens ?? 0),
      outputTokens: sum.outputTokens + (call.usage?.outputTokens ?? 0)
    }),
    { requests: 0, inputTokens: 0, outputTokens: 0 }
  );
  console.log(clean(report));
  return report.calls.some(call => call.ok === false) ? 1 : 0;
}

const isDirectRun = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));
if (isDirectRun) {
  runLiveCheck().then(code => {
    if (code !== 0) process.exit(code);
  });
}

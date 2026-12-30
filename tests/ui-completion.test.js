import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync('public/llm-ui.js', 'utf8').replace(/init\(\)\.catch[\s\S]*$/, '');
function ui() {
  const elements = new Map();
  const translatedElements = [];
  const element = id => {
    if (!elements.has(id))
      elements.set(id, {
        value: '',
        textContent: '',
        options: [],
        setAttribute() {},
        removeAttribute() {},
        append(...children) {
          this.options.push(...children);
        },
        replaceChildren() {
          this.options = [];
        },
        reset() {},
        addEventListener() {},
        focus() {}
      });
    return elements.get(id);
  };
  element('llm-i18n').textContent = fs.readFileSync('public/i18n/tr.json', 'utf8');
  const html = fs.readFileSync('public/llm.html', 'utf8');
  for (const [index, match] of [...html.matchAll(/<([\w-]+)\b([^>]*\bdata-i18n="([^"]+)"[^>]*)>([^<]*)/g)].entries()) {
    const [, , attributes, key, text] = match;
    const el = element(attributes.match(/\bid="([^"]+)"/)?.[1] || `translation-${index}`);
    el.hidden = /\bhidden\b/.test(attributes);
    el.textContent = text;
    el.getAttribute = name => (name === 'data-i18n' ? key : null);
    translatedElements.push(el);
  }
  const context = vm.createContext({
    document: {
      body: { dataset: { locale: 'tr' } },
      getElementById: element,
      createElement: () => element(Symbol()),
      querySelectorAll: selector => (selector === '[data-i18n]' ? translatedElements : [])
    },
    window: { scrollTo() {} }
  });
  vm.runInContext(source, context);
  return {
    element,
    translated: key => translatedElements.find(el => el.getAttribute('data-i18n') === key),
    run: code => vm.runInContext(code, context)
  };
}

test('notifications distinguish progress, information and errors while separating technical details', () => {
  const { element, run } = ui();
  run("message('Checking', false, { state: 'loading' })");
  assert.equal(element('notification').className, 'notification loading');
  assert.equal(element('notification-title').textContent, 'İşlem sürüyor');
  run(
    "message('<unsafe text>', true, { detail: 'Check billing.', code: 'LLM_BILLING', supportId: 'support-123', durationMs: 1200 })"
  );
  assert.equal(element('message').textContent, 'Check billing.');
  assert.equal(element('notification-title').textContent, 'İşlem tamamlanamadı');
  assert.match(element('notification-meta').textContent, /LLM_BILLING/);
  assert.match(element('notification-meta').textContent, /support-123/);
  assert.match(element('notification-meta').textContent, /1\.2/);
  run("message('<unsafe text>')");
  assert.equal(element('message').textContent, '<unsafe text>');
  assert.equal(element('notification').className, 'notification info');
  run("message('')");
  assert.equal(element('notification').hidden, true);
});

test('failed test stays on the affected profile card after profiles refresh', async () => {
  const { element, run } = ui();
  await run(`
    profiles = [{ id: 'a', name: 'A', provider: 'google', model: 'm' }, { id: 'b', name: 'B', provider: 'google', model: 'n' }];
    request = async () => { const error = new Error('Check billing.'); error.code = 'LLM_BILLING'; error.supportId = 'support-123'; throw error; };
    loadProfiles = async () => render();
    testProfile(profiles[0], 'quick').catch(() => {});
  `);
  const cards = element('profiles').options;
  const result = cards[0].options.find(child => child.className === 'profile-result error');
  assert.ok(result, 'the tested card must retain its result');
  assert.ok(result.options.some(child => child.textContent.includes('Check billing.')));
  assert.equal(
    cards[1].options.some(child => child.className === 'profile-result error'),
    false
  );
  run('render()');
  assert.ok(element('profiles').options[0].options.some(child => child.className === 'profile-result error'));
});

test('Turkish success uses consistent UI copy', async () => {
  const { element, run } = ui();
  await run(`
    profiles = [{ id: 'a', name: 'A', provider: 'google', model: 'm', revision: 'one' }];
    request = async () => ({ message: 'Kısa bağlantı ve model yanıtı doğrulandı.', durationMs: 1200 });
    loadProfiles = async () => render();
    testProfile(profiles[0], 'quick');
  `);
  const result = element('profiles').options[0].options.find(child => child.className === 'profile-result success');
  assert.ok(result.options.some(child => child.textContent === 'Bağlantı ve model yanıtı doğrulandı.'));
});

test('an external profile revision change clears the old test result', async () => {
  const { element, run } = ui();
  await run(`
    profiles = [{ id: 'a', name: 'A', provider: 'google', model: 'm', revision: 'one' }];
    request = async () => ({ ok: true, durationMs: 1200 });
    loadProfiles = async () => render();
    testProfile(profiles[0], 'quick');
  `);
  assert.ok(element('profiles').options[0].options.some(child => child.className === 'profile-result success'));
  run("profiles[0] = { ...profiles[0], model: 'changed-model', revision: 'two' }; render()");
  assert.equal(
    element('profiles').options[0].options.some(child => child.className === 'profile-result success'),
    false
  );
});

test('MiMo test-policy hint follows provider switches and remains scoped after Turkish labels', () => {
  {
    const { element, translated, run } = ui();
    const hint = translated('form.thinking_hint');
    run(`catalog = ${fs.readFileSync('src/catalog/providers.json', 'utf8')}.providers`);
    for (const provider of [
      'xiaomi_mimo',
      'google',
      'openai',
      'anthropic',
      'qwen',
      'deepseek',
      'openrouter',
      'groq',
      'xai',
      'kimi',
      'custom',
      'xiaomi_mimo'
    ]) {
      element('provider').value = provider;
      run('updateThinking(); translateDom();');
      assert.equal(element('thinking-field').hidden, provider === 'custom', `${provider}: reasoning control`);
      assert.equal(hint.hidden, provider !== 'xiaomi_mimo', `${provider}: MiMo-only policy hint`);
      assert.equal(
        hint.textContent,
        'Otomatik mod; testlerde düşünmeyi kapatır, normal çağrılarda modelin varsayılanını kullanır.'
      );
    }
    run("catalog = [{id: 'custom', capabilities: {thinking: true}}]");
    element('provider').value = 'custom';
    run('updateThinking(); translateDom();');
    assert.equal(element('thinking-field').hidden, false, 'catalog reasoning capability remains supported');
    assert.equal(hint.hidden, true);
  }
});
test('changing the provider resets the thinking mode while editing keeps the saved value', () => {
  const { element, run } = ui();
  run(`catalog = ${fs.readFileSync('src/catalog/providers.json', 'utf8')}.providers`);
  element('provider').value = 'openai';
  element('thinking').value = 'disabled';
  element('provider').value = 'custom';
  run('providerDefaults()');
  assert.equal(element('thinking-field').hidden, true);
  assert.equal(element('thinking').value, 'auto', 'gizlenen alanda önceki sağlayıcının değeri kalmamalı');
  // API ile verilmiş değer, alan gizli olsa da düzenlemede sessizce değişmez.
  run(
    `editProfile({id:'a', name:'A', provider:'custom', model:'m', baseURL:'https://example.com', thinking:'enabled'})`
  );
  assert.equal(element('thinking').value, 'enabled');
});
test('refreshing the list keeps the revision the form was opened with', async () => {
  const { run } = ui();
  run(`
    const row = revision => ({id:'a', name:'A', provider:'custom', model:'m', baseURL:'https://example.com', revision});
    render = () => {};
    request = async path => (path === '/profiles' ? { profiles: [row('r2')], activeId: null } : {});
    editProfile(row('r1'));
  `);
  await run('loadProfiles()');
  assert.equal(run('profiles[0].revision'), 'r2');
  assert.equal(run('editingRevision'), 'r1', 'form eski alanları gösterirken yeni revizyonu üstlenmemeli');
});
test('fallback selector restores edit selection, excludes self, and preserves clone configuration without secrets', () => {
  const { element, run } = ui();
  run(`profiles = [{id:'a', name:'A'}, {id:'b', name:'B'}, {id:'c', name:'C'}]; catalog = [];`);
  run(
    `editProfile({id:'a', name:'A', provider:'x', model:'m', baseURL:'https://example.com', fallbackProfileIds:['c','b'], hasApiKey:true})`
  );
  assert.deepEqual(
    element('fallback-profiles').options.map(o => o.value),
    ['b', 'c']
  );
  assert.deepEqual(Array.from(run('selectedFallbackIds()')), ['c', 'b']);
  run(
    `cloneProfile({id:'a', name:'A', provider:'x', model:'m', baseURL:'https://example.com', fallbackProfileIds:['c','b'], hasApiKey:true})`
  );
  assert.deepEqual(Array.from(run('selectedFallbackIds()')), ['c', 'b']);
  assert.equal(element('api-key').value, '');
  assert.equal(element('api-key').required, true);
  run('clearForm()');
  assert.deepEqual(Array.from(run('selectedFallbackIds()')), []);
});
test('dynamic UI messages and historical status are Turkish', () => {
  const { element, run } = ui();
  run('updateApiKeyFieldState()');
  assert.equal(element('api-key').placeholder, 'API anahtarını girin');
  assert.equal(run(`lastTestText({}, 'quick')`), 'Bağlantı testi: Yapılmadı');
  assert.match(run(`lastTestText({lastTest:{status:'passed',code:'OK',at:'2026-01-01'} })`), /Başarılı.*Kod: OK/);
});
test('translation parameters are inserted literally, without replacement patterns or re-substitution', () => {
  const { run } = ui();
  for (const name of ["Ana $' yedek", 'Fiyat $& test', 'Kâr $$ ekibi', 'Ön $` ek']) {
    assert.equal(
      run(`t('profiles.delete_confirm', { name: ${JSON.stringify(name)} })`),
      `${name} profili silinsin mi?`
    );
  }
  assert.equal(
    run(`t('profiles.this_month', { requests: '{tokens}', tokens: 5 })`),
    '📊 Bu ay: {tokens} istek · 5 token'
  );
});
test('every literal label key has a Turkish dictionary entry', () => {
  const tr = JSON.parse(fs.readFileSync('public/i18n/tr.json'));
  for (const [, key] of source.matchAll(/\bt\('([^']+)'/g)) {
    assert.ok(tr[key], `missing Turkish ${key}`);
  }
});

test('confirmation Escape resolves cancellation and removes dialog listeners', async () => {
  const { element, run } = ui();
  const dialog = element('confirm-dialog');
  const listeners = new Map();
  dialog.addEventListener = (event, fn) => listeners.set(event, fn);
  dialog.removeEventListener = event => listeners.delete(event);
  dialog.showModal = () => {};
  dialog.close = () => {};
  const cancel = element('confirm-dialog-cancel');
  cancel.addEventListener = () => {};
  cancel.removeEventListener = () => {};
  const result = run("showConfirm('Delete?')");
  listeners.get('cancel')({ preventDefault() {} });
  assert.equal(await result, false);
  assert.equal(listeners.size, 0);
});

test('confirmation remains usable while an operation locks other form controls', async () => {
  const { element, run } = ui();
  const dialog = element('confirm-dialog');
  const confirm = element('confirm-dialog-confirm');
  const cancel = element('confirm-dialog-cancel');
  const other = element('name');
  for (const button of [confirm, cancel]) {
    button.disabled = false;
    button.closest = () => dialog;
  }
  other.closest = () => null;
  run(
    "document.querySelectorAll = () => [document.getElementById('confirm-dialog-confirm'), document.getElementById('confirm-dialog-cancel'), document.getElementById('name')]; pending = true; lockControls();"
  );
  assert.equal(other.disabled, true);
  assert.equal(confirm.disabled, false);
  assert.equal(cancel.disabled, false);
  const listeners = new Map();
  dialog.addEventListener = (event, fn) => listeners.set(event, fn);
  dialog.removeEventListener = event => listeners.delete(event);
  cancel.addEventListener = () => {};
  cancel.removeEventListener = () => {};
  dialog.showModal = () => {};
  dialog.close = () => {};
  const result = run("showConfirm('Delete?')");
  listeners.get('submit')({ preventDefault() {} });
  assert.equal(await result, true);
});

test('monthly usage response renders nonzero per-profile request and token counts in Turkish', async () => {
  {
    const { element, run } = ui();
    await run(`
      request = async path => path === '/usage'
        ? { byProfile: { a: { requests: 7, totalTokens: 83 }, b: { requests: 2, totalTokens: 19 } } }
        : { profiles: [{id:'a',name:'A',provider:'openai',model:'m'}, {id:'b',name:'B',provider:'openai',model:'n'}, {id:'c',name:'C',provider:'openai',model:'o'}], activeId:'a' };
      loadProfiles();
    `);
    const labels = element('profiles').options.map(
      card => card.options.find(child => child.className === 'muted usage-stat').textContent
    );
    assert.deepEqual(labels, [
      '📊 Bu ay: 7 istek · 83 token',
      '📊 Bu ay: 2 istek · 19 token',
      '📊 Bu ay: Henüz istek yok'
    ]);
  }
});
test('request waits as long as the caller asks and 330 seconds by default', async () => {
  const { run } = ui();
  run(`
    delays = [];
    AbortController = class { abort() {} };
    setTimeout = (_, ms) => delays.push(ms);
    clearTimeout = () => {};
    fetch = async () => ({ ok: true, json: async () => ({}) });
  `);
  await run("request('/project/tasks', { timeoutMs: 660000 })");
  await run("request('/profiles')");
  assert.deepEqual(Array.from(run('delays')), [660000, 330000]);
});

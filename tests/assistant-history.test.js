import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createLLMManager } from '../src/core.js';
import { createAssistantHistoryStorage } from '../src/store/assistantHistory.js';
import { encrypt, decrypt } from '../src/profileStore.js';

const admin = { isAdmin: true, kind: 'admin', id: 'one' };
async function fixture(t, extra = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'llm-history-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const options = { dataDir: root, encryptionKey: 'a'.repeat(64), rateLimit: false, ...extra };
  const make = changes => createLLMManager({ ...options, ...changes });
  const manager = make();
  t.after(() => manager.close());
  const call = (method, suffix = '', body, principal = admin) =>
    manager.handle({ method, path: '/assistant/sessions' + suffix, body, principal });
  return { root, make, call };
}

test('assistant sessions survive manager restart encrypted and isolate administrators and projects', async t => {
  const { root, make, call } = await fixture(t);
  const created = await call('POST', '', { title: 'Sipariş çalışması', mode: 'model', profileId: 'p' });
  assert.equal(created.status, 201);
  const session = created.body;
  const saved = await call('PUT', '/' + session.id, {
    ...session,
    messages: [
      { role: 'user', content: 'Siparişe teslimat tarihi ekle', status: 'completed', at: new Date().toISOString() }
    ]
  });
  assert.equal(saved.status, 200);
  const other = make();
  t.after(() => other.close());
  const restored = await other.handle({ method: 'GET', path: '/assistant/sessions/' + session.id, principal: admin });
  assert.equal(restored.body.messages[0].content, 'Siparişe teslimat tarihi ekle');
  const files = await fs.readdir(root);
  const encrypted = await fs.readFile(
    path.join(
      root,
      files.find(f => f.includes('assistant') && !f.endsWith('.lock'))
    ),
    'utf8'
  );
  assert.ok(!encrypted.includes('Sipariş'));
  assert.equal((await call('GET', '/' + session.id, undefined, { ...admin, id: 'two' })).status, 404);
  const project = make({ project: { root } });
  t.after(() => project.close());
  assert.equal(
    (await project.handle({ method: 'GET', path: '/assistant/sessions/' + session.id, principal: admin })).status,
    404
  );
  assert.equal((await call('GET', '', undefined, { isAdmin: false })).status, 403);
});

test('stale session updates and deletion cannot erase another tab changes', async t => {
  const { call } = await fixture(t);
  const { body: session } = await call('POST', '', { title: 'İlk', mode: 'chat' });
  const updated = await call('PUT', '/' + session.id, { ...session, title: 'Yeni' });
  assert.equal(updated.status, 200);
  assert.equal((await call('PUT', '/' + session.id, { ...session, title: 'Eski' })).status, 409);
  assert.equal((await call('DELETE', '/' + session.id, { revision: session.revision })).status, 409);
  assert.equal((await call('DELETE', '/' + session.id, { revision: updated.body.revision })).status, 200);
  assert.equal((await call('GET', '/' + session.id)).status, 404);
});

test('message retrieval traces survive encrypted restart with allowlisted fields', async t => {
  const { make, call } = await fixture(t);
  const retrieval = {
    requestedMode: 'graphify',
    effectiveMode: 'graphify',
    reason: 'graph-ready',
    sourceRevision: 'a'.repeat(64),
    graphRevision: 'a'.repeat(64),
    graphReady: true,
    graphContributed: true,
    graphAddedFiles: ['src/related.js'],
    graphEvidence: [
      {
        fromPath: 'src/orders.js',
        fromLine: 2,
        toPath: 'src/related.js',
        toLine: 3,
        kind: 'calls',
        confidence: 'unknown'
      }
    ]
  };
  const saved = await call('POST', '', {
    mode: 'chat',
    retrievalMode: 'graphify',
    messages: [
      {
        role: 'assistant',
        content: 'Answer',
        status: 'completed',
        retrieval: { ...retrieval, command: 'must-not-persist', rawContext: 'private' }
      }
    ]
  });
  assert.equal(saved.status, 201);
  const next = make();
  t.after(() => next.close());
  const restored = await next.handle({ method: 'GET', path: '/assistant/sessions/' + saved.body.id, principal: admin });
  assert.deepEqual(restored.body.messages[0].retrieval, retrieval);
  assert.equal(restored.body.retrievalMode, 'graphify');
  assert.ok(!JSON.stringify(restored.body).includes('must-not-persist'));
  const old = await call('POST', '', {
    mode: 'chat',
    messages: [{ role: 'assistant', content: 'Old', status: 'completed' }]
  });
  assert.equal(old.status, 201);
  assert.equal(Object.hasOwn(old.body.messages[0], 'retrieval'), false);
});

test('history rejects unsafe or oversized relation evidence and strips unknown relation fields', async t => {
  const { call } = await fixture(t);
  const edge = {
    fromPath: 'src/orders.js',
    fromLine: 1,
    toPath: 'src/related.js',
    toLine: 2,
    kind: 'calls',
    confidence: 'unknown'
  };
  const retrieval = {
    requestedMode: 'graphify',
    effectiveMode: 'graphify',
    reason: 'graph-ready',
    sourceRevision: 'a'.repeat(64),
    graphRevision: 'a'.repeat(64),
    graphReady: true,
    graphContributed: true,
    graphAddedFiles: []
  };
  for (const graphEvidence of [
    null,
    {},
    Array(21).fill(edge),
    [{ ...edge, fromPath: '../.env' }],
    [{ ...edge, toLine: 0 }],
    [{ ...edge, fromLine: 1.5 }],
    [{ ...edge, kind: 'x'.repeat(81) }],
    [{ ...edge, confidence: 'x'.repeat(41) }]
  ]) {
    const saved = await call('POST', '', {
      mode: 'chat',
      messages: [{ role: 'assistant', content: 'x', status: 'completed', retrieval: { ...retrieval, graphEvidence } }]
    });
    assert.equal(saved.status, 400);
  }
  const saved = await call('POST', '', {
    mode: 'chat',
    messages: [
      {
        role: 'assistant',
        content: 'x',
        status: 'completed',
        retrieval: { ...retrieval, graphEvidence: [{ ...edge, rawSource: 'private', command: 'private' }] }
      }
    ]
  });
  assert.equal(saved.status, 201);
  assert.deepEqual(saved.body.messages[0].retrieval.graphEvidence, [edge]);
});

test('history rejects malformed, oversized and unsafe retrieval fields', async t => {
  const { call } = await fixture(t);
  const valid = {
    requestedMode: 'basic',
    effectiveMode: 'basic',
    reason: 'basic-selected',
    sourceRevision: 'a'.repeat(64),
    graphRevision: null,
    graphReady: false,
    graphContributed: false,
    graphAddedFiles: []
  };
  for (const change of [
    { requestedMode: 'auto' },
    { sourceRevision: 'x'.repeat(10000) },
    { graphReady: 'yes' },
    { reason: 'unknown' },
    { graphAddedFiles: ['../.env'] },
    { graphAddedFiles: ['C:/private/file.js'] },
    { graphAddedFiles: Array(101).fill('src/app.js') },
    { graphAddedFiles: ['a'.repeat(513) + '.js'] }
  ]) {
    const response = await call('POST', '', {
      mode: 'chat',
      messages: [{ role: 'assistant', content: 'x', status: 'completed', retrieval: { ...valid, ...change } }]
    });
    assert.equal(response.status, 400, JSON.stringify(change).slice(0, 120));
  }
  assert.equal((await call('GET')).body.sessions.length, 0);
});

test('history rejects invalid messages and exposes unsupported persistence without losing profiles', async t => {
  const { make, call } = await fixture(t);
  const { body: session } = await call('POST', '', { mode: 'model' });
  assert.equal(
    (
      await call('PUT', '/' + session.id, {
        ...session,
        messages: [{ role: 'system', content: 'x', status: 'completed' }]
      })
    ).status,
    400
  );
  const custom = make({ store: { list: () => ({ profiles: [] }), getActive: () => null } });
  t.after(() => custom.close());
  const result = await custom.handle({ method: 'GET', path: '/assistant/sessions', principal: admin });
  assert.equal(result.body.available, false);
  assert.equal(
    (await custom.handle({ method: 'POST', path: '/assistant/sessions', principal: admin, body: {} })).status,
    503
  );
});

test('a damaged encrypted history fails closed and is never replaced by a fresh history', async t => {
  const { root, call } = await fixture(t);
  assert.equal((await call('POST', '', { mode: 'model' })).status, 201);
  const file = (await fs.readdir(root)).find(f => f.includes('assistant') && !f.endsWith('.lock'));
  await fs.writeFile(path.join(root, file), 'damaged');
  assert.equal((await call('GET')).status, 500);
  assert.equal((await call('POST', '', { mode: 'model' })).status, 500);
  assert.equal(await fs.readFile(path.join(root, file), 'utf8'), 'damaged');
});

test('missing history encryption key is not regenerated and concurrent managers preserve both sessions', async t => {
  const { root, make, call } = await fixture(t, { encryptionKey: undefined });
  const first = await call('POST', '', { mode: 'model' });
  assert.equal(first.status, 201);
  const second = make();
  t.after(() => second.close());
  const results = await Promise.all([
    call('POST', '', { mode: 'model', title: 'A' }),
    second.handle({
      method: 'POST',
      path: '/assistant/sessions',
      principal: admin,
      body: { mode: 'model', title: 'B' }
    })
  ]);
  assert.deepEqual(
    results.map(r => r.body.code ?? r.status),
    [201, 201]
  );
  assert.equal((await call('GET')).body.sessions.length, 3);
  const keyPath = path.join(root, 'llm-encryption.key');
  await fs.unlink(keyPath);
  assert.equal((await call('GET')).status, 500);
  assert.equal((await call('POST', '', { mode: 'model' })).status, 500);
  await assert.rejects(fs.access(keyPath), { code: 'ENOENT' });
  await assert.rejects(
    second.store.save({
      name: 'Yeni',
      provider: 'openai',
      model: 'm',
      baseURL: 'https://api.openai.com/v1',
      apiKey: 'synthetic-new-key'
    })
  );
  await assert.rejects(fs.access(keyPath), { code: 'ENOENT' });
});

test('HTTP history uses admin and CSRF guards and accepts a bounded task followup context', async t => {
  const { make } = await fixture(t);
  const manager = make({ adminPassword: 'fixture-password' });
  t.after(() => manager.close());
  const headers = {
    Authorization: 'Basic ' + Buffer.from('admin:fixture-password').toString('base64'),
    'Content-Type': 'application/json'
  };
  const denied = await manager.fetch(
    new Request('http://local/api/llm/assistant/sessions', {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode: 'model' })
    })
  );
  assert.equal(denied.status, 403);
  const saved = await manager.fetch(
    new Request('http://local/api/llm/assistant/sessions', {
      method: 'POST',
      headers: { ...headers, 'X-LLM-CSRF': '1' },
      body: JSON.stringify({ mode: 'model' })
    })
  );
  assert.equal(saved.status, 201);
});

// Okuma önbelleği: değişmemiş dosya yeniden çözülmez, dışarıdan değişen dosya yeniden okunur.
async function storageFixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'llm-history-cache-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const filePath = path.join(root, 'x.assistant.enc');
  const key = Buffer.alloc(32, 7);
  const counts = { open: 0 };
  const make = () =>
    createAssistantHistoryStorage({
      filePath,
      seal: async value => encrypt(value, key),
      open: async value => {
        counts.open += 1;
        return decrypt(value, key);
      }
    });
  return { filePath, counts, make };
}

test('history storage does not decrypt an unchanged file twice', async t => {
  const { counts, make } = await storageFixture(t);
  const store = make();
  await store.update('s', sessions => sessions.push({ id: 'a' }));
  const other = make();
  assert.deepEqual(await other.read('s'), [{ id: 'a' }]);
  counts.open = 0;
  assert.deepEqual(await other.read('s'), [{ id: 'a' }]);
  assert.deepEqual(await other.read('s'), [{ id: 'a' }]);
  assert.equal(counts.open, 0);
});

test('history storage serves the next update and read from the cache it just wrote', async t => {
  const { counts, make } = await storageFixture(t);
  const store = make();
  await store.update('s', sessions => sessions.push({ id: 'a' }));
  counts.open = 0;
  await store.update('s', sessions => sessions.push({ id: 'b' }));
  assert.deepEqual(await store.read('s'), [{ id: 'a' }, { id: 'b' }]);
  assert.equal(counts.open, 0);
});

test('history storage returns data another instance wrote, even with equal size and mtime', async t => {
  const { filePath, make } = await storageFixture(t);
  const first = make();
  const second = make();
  await first.update('s', sessions => sessions.push({ id: 'aaaa' }));
  assert.deepEqual(await first.read('s'), [{ id: 'aaaa' }]);
  const before = await fs.stat(filePath);
  await second.update('s', sessions => {
    sessions[0] = { id: 'bbbb' };
  });
  await fs.utimes(filePath, before.atime, before.mtime);
  assert.equal((await fs.stat(filePath)).size, before.size);
  assert.deepEqual(await first.read('s'), [{ id: 'bbbb' }]);
});

test('history storage cache is not corrupted by callers or failed updates and follows file removal', async t => {
  const { filePath, make } = await storageFixture(t);
  const store = make();
  await store.update('s', sessions => sessions.push({ id: 'a' }));
  (await store.read('s'))[0].id = 'changed';
  await assert.rejects(
    store.update('s', sessions => {
      sessions[0].id = 'half-done';
      throw new Error('mutate failed');
    })
  );
  assert.deepEqual(await store.read('s'), [{ id: 'a' }]);
  await fs.rm(filePath);
  assert.deepEqual(await store.read('s'), []);
});

// Sohbet başına dosya: dizin (`.assistant.enc`) yalnız kimlikleri tutar, her sohbet kendi şifreli dosyasındadır.
async function sessionFiles(filePath) {
  const directory = `${filePath}.sessions`;
  const found = [];
  const walk = async dir => {
    for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.name.endsWith('.enc')) found.push(full);
    }
  };
  await walk(directory);
  return found.sort();
}

test('history storage rewrites only the changed session file', async t => {
  const { filePath, make } = await storageFixture(t);
  const store = make();
  await store.update('s', sessions => sessions.push({ id: 'a', title: 'bir' }, { id: 'b', title: 'iki' }));
  await store.update('s', sessions => sessions.push({ id: 'c', title: 'üç' }));
  const before = new Map();
  for (const file of await sessionFiles(filePath)) before.set(path.basename(file), await fs.readFile(file));
  assert.deepEqual([...before.keys()].sort(), ['a.enc', 'b.enc', 'c.enc']);
  await store.update('s', sessions => {
    sessions[1].title = 'iki-değişti';
  });
  for (const file of await sessionFiles(filePath)) {
    const same = before.get(path.basename(file)).equals(await fs.readFile(file));
    assert.equal(same, path.basename(file) !== 'b.enc', path.basename(file));
  }
  assert.deepEqual(
    (await make().read('s')).map(s => s.title),
    ['bir', 'iki-değişti', 'üç']
  );
});

test('history index holds only ids and deleting a session removes its file', async t => {
  const { filePath, make } = await storageFixture(t);
  const key = Buffer.alloc(32, 7);
  const store = make();
  await store.update('s', sessions => sessions.push({ id: 'a', title: 'gizli başlık' }, { id: 'b' }));
  const index = JSON.parse(decrypt(await fs.readFile(filePath, 'utf8'), key));
  assert.equal(index.version, 2);
  assert.deepEqual(index.scopes.s, ['a', 'b']);
  assert.ok(!JSON.stringify(index).includes('gizli başlık'));
  await store.update('s', sessions => {
    sessions.splice(0, 1);
  });
  assert.deepEqual(
    (await sessionFiles(filePath)).map(f => path.basename(f)),
    ['b.enc']
  );
  assert.deepEqual(await make().read('s'), [{ id: 'b' }]);
});

test('history storage migrates the legacy single file on the first update and keeps a backup', async t => {
  const { filePath, make } = await storageFixture(t);
  const key = Buffer.alloc(32, 7);
  const legacy = encrypt(
    JSON.stringify({ version: 1, scopes: { s: [{ id: 'a', title: 'eski' }, { id: 'b' }], t: [{ id: 'c' }] } }),
    key
  );
  await fs.writeFile(filePath, legacy);
  const store = make();
  assert.deepEqual(await store.read('s'), [{ id: 'a', title: 'eski' }, { id: 'b' }]);
  await store.update('s', sessions => sessions.push({ id: 'd' }));
  assert.equal(await fs.readFile(`${filePath}.v1.bak`, 'utf8'), legacy);
  const fresh = make();
  assert.deepEqual(await fresh.read('s'), [{ id: 'a', title: 'eski' }, { id: 'b' }, { id: 'd' }]);
  assert.deepEqual(await fresh.read('t'), [{ id: 'c' }]);
  assert.equal(JSON.parse(decrypt(await fs.readFile(filePath, 'utf8'), key)).version, 2);
});

test('one corrupt session file does not hide the others and is not dropped by later updates', async t => {
  const { filePath, make } = await storageFixture(t);
  const store = make();
  await store.update('s', sessions => sessions.push({ id: 'a' }, { id: 'b' }, { id: 'c' }));
  const [first] = await sessionFiles(filePath);
  await fs.writeFile(first, 'bozuk şifreli içerik');
  const other = make();
  assert.deepEqual(
    (await other.read('s')).map(s => s.id),
    ['b', 'c']
  );
  await other.update('s', sessions => sessions.push({ id: 'd' }));
  assert.ok((await sessionFiles(filePath)).includes(first), 'bozuk dosya silinmemeli');
  assert.deepEqual(
    (await make().read('s')).map(s => s.id),
    ['b', 'c', 'd']
  );
});

test('history storage rejects session ids that are not safe file names', async t => {
  const { filePath, root, make } = await storageFixtureWithRoot(t);
  const store = make();
  for (const id of ['../escape', 'a/b', '', 'x'.repeat(81), undefined])
    await assert.rejects(
      store.update('s', sessions => sessions.push({ id })),
      /id/i
    );
  assert.deepEqual(await sessionFiles(filePath), []);
  assert.deepEqual(await fs.readdir(root), []);
});

async function storageFixtureWithRoot(t) {
  const fixtureValue = await storageFixture(t);
  return { ...fixtureValue, root: path.dirname(fixtureValue.filePath) };
}

test('updateOne creates, replaces and deletes a single session and keeps order and caches intact', async t => {
  const { filePath, make } = await storageFixture(t);
  const store = make();
  const created = await store.updateOne('s', 'a', (current, count) => {
    assert.equal(current, undefined);
    assert.equal(count, 0);
    return { next: { id: 'a', title: 'bir' }, result: { ok: 'a' } };
  });
  assert.deepEqual(created, { ok: 'a' });
  await store.updateOne('s', 'b', () => ({ next: { id: 'b', title: 'iki' } }));
  assert.deepEqual(
    (await store.read('s')).map(s => s.id),
    ['b', 'a']
  );
  const before = new Map();
  for (const file of await sessionFiles(filePath)) before.set(path.basename(file), await fs.readFile(file));
  await store.updateOne('s', 'a', (current, count) => {
    assert.deepEqual(current, { id: 'a', title: 'bir' });
    assert.equal(count, 2);
    current.title = 'bir-değişti'; // kopya üzerinde çalışır; önbellek bozulmaz
    return { next: current };
  });
  for (const file of await sessionFiles(filePath))
    assert.equal(before.get(path.basename(file)).equals(await fs.readFile(file)), path.basename(file) === 'b.enc');
  await assert.rejects(
    store.updateOne('s', 'a', current => {
      current.title = 'yarım';
      throw new Error('mutate failed');
    })
  );
  assert.deepEqual(await store.read('s'), [
    { id: 'b', title: 'iki' },
    { id: 'a', title: 'bir-değişti' }
  ]);
  await assert.rejects(
    store.updateOne('s', 'c', () => ({ next: { id: 'başka' } })),
    /id/i
  );
  await store.updateOne('s', 'b', () => ({ next: null }));
  assert.deepEqual(
    (await sessionFiles(filePath)).map(f => path.basename(f)),
    ['a.enc']
  );
  assert.deepEqual(await make().read('s'), [{ id: 'a', title: 'bir-değişti' }]);
});

test('an index written by another instance invalidates the scope cache', async t => {
  const { make } = await storageFixture(t);
  const first = make();
  const second = make();
  await first.updateOne('s', 'a', () => ({ next: { id: 'a', title: 'bir' } }));
  assert.deepEqual(await second.read('s'), [{ id: 'a', title: 'bir' }]);
  await first.updateOne('s', 'a', () => ({ next: { id: 'a', title: 'yeni' } }));
  assert.deepEqual(await second.read('s'), [{ id: 'a', title: 'yeni' }]);
  await second.updateOne('s', 'b', () => ({ next: { id: 'b' } }));
  assert.deepEqual(
    (await first.read('s')).map(s => s.id),
    ['b', 'a']
  );
});

test('history API keeps working with a custom store that only implements read and update', async () => {
  const { createAssistantHistory } = await import('../src/assistant/history.js');
  const scopes = {};
  const storage = {
    read: async scope => structuredClone(scopes[scope] || []),
    update: async (scope, mutate) => {
      const sessions = structuredClone(scopes[scope] || []);
      const result = mutate(sessions);
      scopes[scope] = sessions;
      return structuredClone(result);
    }
  };
  const history = createAssistantHistory({ storage });
  const call = (method, suffix = '', body) =>
    history.handle({ method, path: '/assistant/sessions' + suffix, body, principal: admin });
  const created = await call('POST', '', { title: 'Özel depo', mode: 'model' });
  assert.equal(created.status, 201);
  const updated = await call('PUT', '/' + created.body.id, { ...created.body, title: 'Güncel' });
  assert.equal(updated.status, 200);
  assert.equal((await call('PUT', '/' + created.body.id, { ...created.body, title: 'Eski' })).status, 409);
  assert.equal((await call('GET', '')).body.sessions[0].title, 'Güncel');
  assert.equal((await call('DELETE', '/' + created.body.id, { revision: updated.body.revision })).status, 200);
  assert.deepEqual((await call('GET', '')).body.sessions, []);
});

test('a chat over the total size limit is refused with its own code and keeps the saved record', async t => {
  const { call } = await fixture(t);
  const { body: session } = await call('POST', '', { mode: 'model' });
  const messages = Array.from({ length: 8 }, () => ({
    role: 'assistant',
    content: 'a'.repeat(30000),
    status: 'completed'
  }));
  const refused = await call('PUT', '/' + session.id, { ...session, messages });
  assert.equal(refused.status, 413);
  assert.equal(refused.body.code, 'ASSISTANT_TOO_LARGE');
  assert.match(refused.body.error, /Yeni sohbet/);
  assert.equal((await call('GET', '/' + session.id)).body.revision, session.revision);
});

test('a busy history store is reported as locked and retryable, not as a broken key or disk', async t => {
  const { root, call } = await fixture(t);
  assert.equal((await call('POST', '', { mode: 'model' })).status, 201);
  const lockPath = path.join(root, 'llm-profiles.json.assistant.enc.lock');
  await fs.writeFile(lockPath, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
  const busy = await call('POST', '', { mode: 'model' });
  assert.deepEqual([busy.status, busy.body.code], [409, 'STORE_LOCKED']);
  assert.match(busy.body.error, /kilitli/);
  await fs.unlink(lockPath);
  assert.equal((await call('POST', '', { mode: 'model' })).status, 201);
});

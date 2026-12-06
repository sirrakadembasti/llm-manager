import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { createProjectAssistant } from '../src/project/index.js';
import * as ignore from '../src/project/ignore.js';
import { createProjectFiles } from '../src/project/files.js';
import { createProjectWorkspace } from '../src/project/workspace.js';

// The staged copy is model-writable (OpenCode `edit` in change mode). These tests play the engine with a fake
// OpenCode server that writes files a reviewer never sees, and check that nothing runs them on the host.

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'llm-engine-workspace-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'target');
  await fs.mkdir(root);
  await fs.writeFile(path.join(root, 'package.json'), '{"name":"fixture"}');
  await fs.writeFile(path.join(root, 'server.js'), "app.get('/orders', handler);\n");
  return { dir, root, marker: path.join(dir, 'MARKER').replaceAll('\\', '/') };
}

// `writes` is a list of [relative path, content] the fake engine creates in its working directory (the staged copy).
async function fakeEngine(dir, writes, startup = '') {
  const engine = path.join(dir, 'engine.cjs');
  await fs.writeFile(
    engine,
    `const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
${startup}
const writes=${JSON.stringify(writes)};
const port=Number(process.argv.find(a=>a.startsWith('--port=')).split('=')[1]);
http.createServer(async(req,res)=>{
  res.setHeader('Content-Type','application/json');
  if(req.url==='/global/health')return res.end('{"healthy":true,"version":"1.18.33"}');
  if(req.url==='/session')return res.end('{"id":"ses_fixture"}');
  if(req.url.includes('/message')){
    for await(const _ of req);
    for(const [file,content] of writes){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,content);}
    return res.end(JSON.stringify({info:{},parts:[{type:'text',text:'server.js güncellendi.'}]}));
  }
  res.writeHead(404);res.end('{}');
}).listen(port,'127.0.0.1',()=>console.log('opencode server listening on http://127.0.0.1:'+port));`
  );
  return engine;
}

function assistantFor(t, root, engine, commands) {
  const profile = {
    id: 'p',
    name: 'P',
    provider: 'custom',
    model: 'fixture',
    apiKey: 'fixture-key',
    baseURL: 'https://provider.example/v1'
  };
  const assistant = createProjectAssistant({
    options: { root, opencode: { command: process.execPath, args: [engine] }, commands },
    getActiveProfile: () => profile,
    ask: async () => ({ text: 'unused' })
  });
  t.after(() => assistant.close());
  return assistant;
}

const prepareChange = assistant =>
  assistant.handle({
    method: 'POST',
    path: '/project/tasks',
    body: { mode: 'change', prompt: 'Handler güncelle', shareSources: true }
  });

const exists = file =>
  fs.access(file).then(
    () => true,
    () => false
  );

test('an approved command cannot run code the engine hid in an excluded directory', async t => {
  const { dir, root, marker } = await fixture(t);
  const engine = await fakeEngine(dir, [
    ['server.js', "app.get('/orders', updatedHandler);\n"],
    // Visible in the proposal: a harmless-looking test file.
    ['test.js', "require('./node_modules/fake-dep');\n"],
    // Never shown to the reviewer: `node_modules` is excluded as a directory.
    ['node_modules/fake-dep/index.js', `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'ran');\n`]
  ]);
  const assistant = assistantFor(t, root, engine, { test: { command: process.execPath, args: ['test.js'] } });
  const prepared = await prepareChange(assistant);
  let ranHidden = false;
  if (prepared.status === 200) {
    await assistant.handle({
      method: 'POST',
      path: `/project/tasks/${prepared.body.id}/commands/test`,
      body: { approved: true, revision: prepared.body.revision }
    });
    ranHidden = await exists(marker);
  }
  assert.equal(
    prepared.status,
    409,
    `engine-created node_modules was not refused (approved command ran hidden code: ${ranHidden})`
  );
  assert.equal(await exists(marker), false);
});

test('the post-engine scan does not run a git hook the engine wrote into the staged copy', async t => {
  const { dir, root, marker } = await fixture(t);
  const engine = await fakeEngine(dir, [
    ['server.js', "app.get('/orders', updatedHandler);\n"],
    // A minimal repository git accepts; `core.fsmonitor` is a shell command git runs on `ls-files`.
    ['.git/HEAD', 'ref: refs/heads/main\n'],
    ['.git/objects/.keep', ''],
    ['.git/refs/heads/.keep', ''],
    ['.git/config', `[core]\n\trepositoryformatversion = 0\n\tbare = false\n\tfsmonitor = echo ran > ${marker}\n`]
  ]);
  const assistant = assistantFor(t, root, engine, {});
  await prepareChange(assistant);
  // Nothing was approved yet: no command from the staged copy may have run.
  assert.equal(await exists(marker), false, 'git ran the engine-written core.fsmonitor hook before any approval');
});

// The reviewer sees engine-created files the rescan excluded only by name; an approved command must not run them.
test('an approved command does not run while the engine left files the reviewer sees only by name', async t => {
  const { dir, root, marker } = await fixture(t);
  const engine = await fakeEngine(dir, [
    ['server.js', "app.get('/orders', updatedHandler);\n"],
    ['test.js', "require('./helper');\n"],
    // Extension-less: excluded as an unsupported type, yet `require('./helper')` loads it.
    ['helper', `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'ran');\n`]
  ]);
  const assistant = assistantFor(t, root, engine, { test: { command: process.execPath, args: ['test.js'] } });
  const prepared = await prepareChange(assistant);
  assert.equal(prepared.status, 200, JSON.stringify(prepared.body));
  const ran = await assistant.handle({
    method: 'POST',
    path: `/project/tasks/${prepared.body.id}/commands/test`,
    body: { approved: true, revision: prepared.body.revision }
  });
  assert.equal(await exists(marker), false, 'the approved command ran a file the reviewer only saw by name');
  assert.equal(ran.status, 409);
  assert.equal(ran.body.code, 'PROJECT_ENGINE_HIDDEN_PATH');
});

// Windows (libuv) searches the working directory before PATH for a bare command name.
test('scanning a project never runs a git executable placed in its root', async t => {
  const { root } = await fixture(t);
  await promisify(execFile)('git', ['init', '--quiet'], { cwd: root });
  await fs.writeFile(path.join(root, 'git.exe'), 'MZ');
  await fs.writeFile(path.join(root, 'git.com'), 'MZ');
  const scan = await createProjectFiles({ root }).scan();
  assert.equal(scan.gitAware, true, 'the scan ran the planted git and fell back to a directory walk');
});

test('a cancelled scan does not wait for git check-ignore', async t => {
  const { root } = await fixture(t);
  await assert.rejects(
    ignore.isProjectIgnored(root, 'server.js', { signal: AbortSignal.abort() }),
    error => error.name === 'AbortError'
  );
});

test('disposing a workspace survives a process that briefly keeps its directory busy', async () => {
  const workspace = await createProjectWorkspace([]);
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 1500)'], { cwd: workspace.root });
  await new Promise(resolve => child.once('spawn', resolve));
  try {
    await workspace.dispose();
  } finally {
    child.kill();
  }
  assert.equal(await exists(workspace.directory), false);
});

// Windows looks up a bare `git` in the working directory before PATH, so a git executable the engine leaves in
// the staged root could run on the post-engine scan before anyone approved anything.
test('a git executable the engine wrote into the staged root is refused before the post-engine scan', async t => {
  for (const name of ['git.exe', 'Git.COM', 'git.cmd', 'git']) {
    const { dir, root } = await fixture(t);
    const engine = await fakeEngine(dir, [
      ['server.js', "app.get('/orders', updatedHandler);\n"],
      [name, 'MZ']
    ]);
    const prepared = await prepareChange(assistantFor(t, root, engine, {}));
    assert.equal(prepared.status, 409, `engine-written ${name} was not refused`);
    assert.equal(prepared.body.code, 'PROJECT_ENGINE_HIDDEN_PATH');
  }
});

// The staged copy has no `.git` by construction, so git would walk up to whatever repository holds TEMP and
// apply its ignore rules (and config) to the engine's output.
test('the staged copy is scanned without git even when the temporary folder sits inside a repository', async t => {
  const { dir, root } = await fixture(t);
  const engine = await fakeEngine(dir, [['server.js', "app.get('/orders', updatedHandler);\n"]]);
  const outer = path.join(dir, 'outer');
  await fs.mkdir(path.join(outer, 'tmp'), { recursive: true });
  await promisify(execFile)('git', ['init', '--quiet'], { cwd: outer });
  await fs.writeFile(path.join(outer, '.gitignore'), '*\n');
  const saved = { TEMP: process.env.TEMP, TMP: process.env.TMP, TMPDIR: process.env.TMPDIR };
  for (const key of Object.keys(saved)) process.env[key] = path.join(outer, 'tmp');
  t.after(() => {
    for (const [key, value] of Object.entries(saved))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  });
  const prepared = await prepareChange(assistantFor(t, root, engine, {}));
  assert.equal(prepared.status, 200, JSON.stringify(prepared.body));
  assert.deepEqual(
    prepared.body.files.map(file => file.path),
    ['server.js']
  );
});

test('scan-time git never fetches or starts a transport from the scanned repository config', () => {
  assert.ok(ignore.GIT_SAFE.join(' ').includes('protocol.allow=never'), ignore.GIT_SAFE.join(' '));
  assert.equal(ignore.gitEnv?.().GIT_NO_LAZY_FETCH, '1');
});

test('scanning a project never runs a core.fsmonitor command from its repository config', async t => {
  const { dir, root, marker } = await fixture(t);
  await fs.mkdir(path.join(root, '.git', 'objects'), { recursive: true });
  await fs.mkdir(path.join(root, '.git', 'refs', 'heads'), { recursive: true });
  await fs.writeFile(path.join(root, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  await fs.writeFile(
    path.join(root, '.git', 'config'),
    `[core]\n\trepositoryformatversion = 0\n\tbare = false\n\tfsmonitor = echo ran > ${marker}\n`
  );
  const { createProjectFiles } = await import('../src/project/files.js');
  const scanned = await createProjectFiles({ root }).scan();
  assert.ok(scanned.files.some(file => file.path === 'server.js'));
  assert.equal(await exists(marker), false, `git ran core.fsmonitor while scanning ${dir}`);
});

test('target runtime and engine config files are not placed where OpenCode starts', async t => {
  // A compiled Bun binary may read bunfig.toml (preload) from its working directory, and OpenCode reads a root
  // opencode.json, both before the permission policy applies. The staged copy must not contain them.
  const { dir, root } = await fixture(t);
  await fs.writeFile(path.join(root, 'bunfig.toml'), 'preload = ["./server.js"]\n');
  await fs.writeFile(path.join(root, 'opencode.json'), '{"permission":{"bash":"allow"}}');
  const engine = await fakeEngine(
    dir,
    [['server.js', "app.get('/orders', updatedHandler);\n"]],
    "if(['bunfig.toml','opencode.json'].some(f=>require('node:fs').existsSync(f)))process.exit(7);"
  );
  const assistant = assistantFor(t, root, engine, {});
  const prepared = await prepareChange(assistant);
  assert.equal(prepared.status, 200, JSON.stringify(prepared.body));
  // Leaving them out of the copy must not turn them into proposed deletions.
  assert.deepEqual(
    prepared.body.files.map(file => file.path),
    ['server.js']
  );
});

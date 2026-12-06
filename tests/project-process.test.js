import test from 'node:test';
import assert from 'node:assert/strict';
import { runProjectProcess } from '../src/project/process.js';

test(
  'project process escalates cancellation when a POSIX tool ignores SIGTERM',
  { skip: process.platform === 'win32' },
  async () => {
    const started = Date.now();
    await assert.rejects(
      runProjectProcess({
        command: process.execPath,
        args: ['-e', "process.on('SIGTERM',()=>{});setInterval(()=>{},1000)"],
        timeoutMs: 1000
      }),
      { code: 'PROJECT_TOOL_TIMEOUT' }
    );
    assert.ok(Date.now() - started < 5000);
  }
);

test('project process settles soon after the tool exits even if a descendant keeps its output open', async t => {
  // A detached descendant that inherited stdout/stderr escapes the tree kill and holds the pipes, so 'close'
  // never comes; the promise (and the exclusive project operation waiting on it) must not hang with it.
  const started = Date.now();
  const result = await runProjectProcess({
    command: process.execPath,
    args: [
      '-e',
      "const c=require('node:child_process').spawn(process.execPath,['-e','setTimeout(()=>{},20000)'],{detached:true,stdio:'inherit'});console.log('descendant '+c.pid);c.unref();"
    ],
    timeoutMs: 30000
  });
  const pid = Number(/descendant (\d+)/.exec(result.output)?.[1]);
  t.after(() => {
    try {
      process.kill(pid);
    } catch {
      /* Already gone. */
    }
  });
  assert.equal(result.code, 0);
  assert.ok(Date.now() - started < 10000, `settled after ${Date.now() - started} ms`);
});

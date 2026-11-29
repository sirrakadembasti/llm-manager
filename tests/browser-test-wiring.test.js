import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Tarayıcı duman testi (K23) bağlantısı: yalnız geliştirme bağımlılığı, `npm test` dışında, CI'da yalnız Ubuntu + Node 22 işinde.
const root = join(import.meta.dirname, '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const ci = readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8');

test('playwright-core is an exact-pinned development dependency that never ships with the package', () => {
  assert.match(pkg.devDependencies['playwright-core'] ?? '', /^\d+\.\d+\.\d+$/);
  assert.equal(pkg.dependencies['playwright-core'], undefined);
  assert.equal(pkg.peerDependencies?.['playwright-core'], undefined);
  assert.ok(!pkg.files.some(entry => entry.startsWith('tests')), 'tests paketle gitmez');
});

test('browser tests run through their own script and stay out of npm test and coverage', () => {
  assert.match(pkg.scripts['test:browser'], /tests\/browser\/\*\.browser\.js/);
  assert.doesNotMatch(pkg.scripts.test, /browser/);
  assert.doesNotMatch(pkg.scripts['test:coverage'], /browser/);
});

test('CI runs the browser smoke test only on the Ubuntu Node 22 job', () => {
  const step = ci.match(/- name: Run browser smoke test\n([\s\S]*?)(?=\n\s*- name:|\s*$)/)?.[1] ?? '';
  assert.match(step, /matrix\.os == 'ubuntu-latest' && matrix\.node-version == '22\.x'/);
  assert.match(step, /run:\s*npm run test:browser/);
  assert.equal(ci.match(/test:browser/g)?.length, 1);
});

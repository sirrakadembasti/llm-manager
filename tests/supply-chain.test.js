import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const workflowDir = join(root, '.github', 'workflows');
const workflows = readdirSync(workflowDir)
  .filter(name => /\.ya?ml$/.test(name))
  .map(name => ({ name, text: readFileSync(join(workflowDir, name), 'utf8') }));

test('every workflow action is pinned to a full commit SHA with a version comment', () => {
  assert.ok(workflows.length > 0);
  for (const { name, text } of workflows) {
    const uses = [...text.matchAll(/^\s*-?\s*uses:\s*(.+)$/gm)].map(match => match[1].trim());
    assert.ok(uses.length > 0, `${name} içinde eylem yok`);
    for (const ref of uses) {
      if (ref.startsWith('./')) continue;
      assert.match(ref, /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}\s+#\s*v\d+(?:\.\d+){0,2}$/, `${name}: ${ref} sabitlenmemiş`);
    }
  }
});

test('workflows grant read-only repository permissions by default', () => {
  for (const { name, text } of workflows) {
    assert.match(text, /^permissions:\s*\n\s+contents:\s*read\s*$/m, `${name} izinleri daraltılmamış`);
    // Tek istisna: yayın iş akışının `publish` işi köken kanıtı için OIDC belirteci ister (tests/publish-workflow.test.js).
    const withoutOidc = name === 'publish.yml' ? text.replace(/^\s+id-token:\s*write\s*$/m, '') : text;
    assert.doesNotMatch(withoutOidc, /:\s*write\b/, `${name} yazma izni istiyor`);
  }
});

test('checkout steps do not persist the repository token', () => {
  for (const { name, text } of workflows) {
    const checkouts = text.split(/\n(?=\s*- )/).filter(step => /uses:\s*actions\/checkout@/.test(step));
    for (const step of checkouts) {
      assert.match(step, /persist-credentials:\s*false/, `${name} checkout kimlik bilgisini saklıyor`);
    }
  }
});

test('CI verifies registry signatures of installed dependencies', () => {
  const ci = workflows.find(workflow => workflow.name === 'ci.yml');
  assert.ok(ci);
  assert.match(ci.text, /run:\s*npm audit signatures\b/);
});

test('lockfile resolves every package from the public npm registry with sha512 integrity', () => {
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
  assert.ok(lock.lockfileVersion >= 3);
  const entries = Object.entries(lock.packages).filter(([path, info]) => path && !info.link);
  assert.ok(entries.length > 0);
  for (const [path, info] of entries) {
    assert.ok(info.resolved?.startsWith('https://registry.npmjs.org/'), `${path} kaynağı: ${info.resolved}`);
    assert.match(info.integrity ?? '', /^sha512-/, `${path} bütünlük özeti yok`);
  }
});

const minimumNode = range =>
  range
    .match(/>=\s*(\d+)\.(\d+)\.(\d+)/)
    ?.slice(1)
    .map(Number);
const compareVersions = (a, b) => a.reduce((result, part, i) => result || part - b[i], 0);

test('runtime dependencies do not require a newer Node.js than the package supports', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
  const supported = minimumNode(pkg.engines.node);
  assert.ok(supported, 'engines.node alt sınırı okunamadı');
  for (const name of Object.keys(pkg.dependencies)) {
    const required = lock.packages[`node_modules/${name}`]?.engines?.node;
    if (!required) continue;
    const minimum = minimumNode(required);
    assert.ok(minimum, `${name} engines.node okunamadı: ${required}`);
    assert.ok(
      compareVersions(minimum, supported) <= 0,
      `${name} Node ${minimum.join('.')} istiyor; paket ${supported.join('.')} destekliyor`
    );
  }
});

test('lockfile has no dependency below a known security fix', () => {
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
  // Paket adı -> açığın etkilediği büyük sürüm ve ilk yamalı sürüm.
  const fixes = [
    { name: 'minimatch', from: [7, 0, 0], patched: [11, 0, 1], advisory: 'GHSA-g3hv-75wg-m249' },
    { name: 'minimatch', from: [11, 0, 6], patched: [11, 0, 10], advisory: 'GHSA-3924-r96c-gp9w' },
    { name: 'minimatch', from: [11, 0, 0], patched: [11, 0, 25], advisory: 'GHSA-p9q2-3w37-w9wr' },
    { name: 'undici', from: [7, 26, 0], patched: [7, 30, 4], advisory: 'GHSA-h5rf-4xrf-76mc' },
    { name: 'body-parser', from: [1, 0, 0], patched: [1, 20, 9], below: [2, 0, 0], advisory: 'GHSA-27r3-jxmh-p828' },
    { name: 'cross-spawn', from: [7, 0, 0], patched: [7, 1, 0], advisory: 'GHSA-ghv9-86vm-4v8m' }
  ];
  for (const [path, info] of Object.entries(lock.packages)) {
    for (const fix of fixes) {
      if (!path.endsWith(`node_modules/${fix.name}`)) continue;
      const version = info.version.split('.').map(Number);
      const affected =
        compareVersions(version, fix.from) >= 0 &&
        compareVersions(version, fix.patched) < 0 &&
        (!fix.below || compareVersions(version, fix.below) < 0);
      assert.ok(!affected, `${path}@${info.version} ${fix.advisory} açığından etkileniyor`);
    }
  }
});

test('dependabot does not propose major bumps that break supported Node or Express 4 tests', () => {
  const text = readFileSync(join(root, '.github', 'dependabot.yml'), 'utf8');
  for (const name of ['undici', 'express']) {
    assert.match(
      text,
      new RegExp(
        `dependency-name:\\s*["']?${name}["']?\\s*\\n\\s*update-types:\\s*\\[\\s*["']version-update:semver-major["']\\s*\\]`
      ),
      `${name} büyük sürümleri yok sayılmıyor`
    );
  }
});

test('dependabot keeps pinned actions and npm dependencies up to date', () => {
  const file = join(root, '.github', 'dependabot.yml');
  assert.ok(existsSync(file), 'dependabot.yml yok');
  const text = readFileSync(file, 'utf8');
  assert.match(text, /package-ecosystem:\s*["']?github-actions/);
  assert.match(text, /package-ecosystem:\s*["']?npm/);
});

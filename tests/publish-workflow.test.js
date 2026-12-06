import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// npm yayın iş akışı (K20): yalnız elle tetiklenir, doğrulama yayından önce çalışır, `id-token: write` yalnız yayın işindedir.
const text = readFileSync(join(import.meta.dirname, '..', '.github', 'workflows', 'publish.yml'), 'utf8');
const jobs = text.slice(text.search(/^jobs:/m));
const job = name => {
  const start = jobs.search(new RegExp(`^ {2}${name}:`, 'm'));
  assert.ok(start >= 0, `${name} işi yok`);
  const rest = jobs.slice(start + 1);
  const next = rest.search(/^ {2}\w[\w-]*:/m);
  return next < 0 ? jobs.slice(start) : jobs.slice(start, start + 1 + next);
};

test('publish workflow runs only on manual dispatch and defaults to a dry run', () => {
  const triggers = text.match(/^on:\r?\n((?: {2}.*\r?\n)+)/m)?.[1] ?? '';
  assert.deepEqual(
    [...triggers.matchAll(/^ {2}(\w+):/gm)].map(match => match[1]),
    ['workflow_dispatch']
  );
  assert.match(triggers, /dry_run:[\s\S]*?type:\s*boolean[\s\S]*?default:\s*true/);
  assert.match(triggers, /expected_version:[\s\S]*?required:\s*true/);
  assert.match(triggers, /auth:[\s\S]*?type:\s*choice[\s\S]*?options:[\s\S]*?-\s*oidc[\s\S]*?-\s*token/);
});

test('only the publish job may request an OIDC token and the default permission stays read-only', () => {
  assert.match(text, /^permissions:\s*\n\s+contents:\s*read\s*$/m);
  assert.equal(text.match(/id-token:\s*write/g)?.length, 1);
  assert.match(job('publish'), /id-token:\s*write/);
  assert.doesNotMatch(job('verify'), /id-token/);
  assert.doesNotMatch(text, /contents:\s*write/);
});

// A dry run from any branch must not enter the npm-publish environment or receive an OIDC token.
test('a dry run never reaches the publish job, its environment or its OIDC token', () => {
  const condition = job('publish').match(/^ {4}if:\s*(.+)$/m)?.[1] ?? '';
  assert.match(condition, /!inputs\.dry_run/);
  assert.match(condition, /github\.ref\s*==\s*'refs\/heads\/main'/);
  assert.doesNotMatch(condition, /\|\|/);
  assert.match(job('verify'), /npm publish --dry-run\b/, 'the dry run happens in the verification job');
});

test('publish waits for verification and runs in a protected environment', () => {
  assert.match(job('publish'), /needs:\s*verify/);
  assert.match(job('publish'), /environment:\s*npm-publish/);
  assert.match(job('publish'), /runs-on:\s*ubuntu-latest/);
});

test('verification repeats lint, types, format, audit, package contents, version check and the full test suite', () => {
  const verify = job('verify');
  for (const pattern of [
    /npm ci\b/,
    /npm run lint\b/,
    /npm run typecheck\b/,
    /npm run format:check\b/,
    /npm audit --omit=dev\b/,
    /npm audit signatures\b/,
    /npm pack --dry-run\b/,
    /npm test\b/,
    /expected_version/
  ])
    assert.match(verify, pattern, String(pattern));
  assert.match(verify, /node-version:\s*'?24/);
});

test('real publishing is gated, adds provenance and keeps the token to the token path only', () => {
  const publish = job('publish');
  assert.match(publish, /npm publish --dry-run\b/);
  const real = publish.match(/npm publish(?! --dry-run)[^\n]*/g) ?? [];
  assert.equal(real.length, 2, 'oidc ve token için birer gerçek yayın adımı');
  for (const command of real) {
    assert.match(command, /--provenance/);
    assert.match(command, /--access public/);
    assert.match(command, /--tag "\$DIST_TAG"/);
  }
  assert.doesNotMatch(publish, /npm ci\b/, 'OIDC belirteci olan işte bağımlılık kurulmaz');
  assert.doesNotMatch(publish, /run:[^\n]*\$\{\{\s*inputs\./, 'girdiler kabuğa doğrudan gömülmez');
  assert.match(publish, /!inputs\.dry_run/);
  assert.match(publish, /github\.ref\s*==\s*'refs\/heads\/main'/);
  assert.match(publish, /npm --version/);
  assert.equal(text.match(/secrets\.NPM_TOKEN/g)?.length, 1);
  assert.match(text, /NODE_AUTH_TOKEN:\s*\$\{\{\s*secrets\.NPM_TOKEN\s*\}\}/);
});

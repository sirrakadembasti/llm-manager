import test from 'node:test';
import assert from 'node:assert/strict';
import { hasProjectSecret } from '../src/project/policy.js';

test('safe reactive values and code references are not mistaken for connection passwords', () => {
  for (const source of [
    "const newPassword = ref('');",
    'const showModalPassword = ref(false);',
    "const password = ref('');",
    'const password = ref(false);',
    'const password = request.body.password;',
    'form.password = generateSecurePassword();',
    'let password = undefined;',
    'const pwd = input.value;'
  ])
    assert.equal(hasProjectSecret(source), false, source);
});

test('computed passwords, parameter defaults and namespaced UI labels are not credentials', () => {
  for (const source of [
    'let password = process.env.LLM_BACKUP_PASSWORD || process.env.LLM_ADMIN_PASSWORD;',
    "else if (args[i] === '-w' || args[i] === '--password') password = String(args[++i] || '');",
    "    password = readEnv(path.join(cwd, '.env')).LLM_ADMIN_PASSWORD;",
    "const password = crypto.randomBytes(24).toString('hex');",
    'function f({ adminPassword: password = adminPassword, user } = {}) {}',
    'const handler = ({ password = defaults.password }) => password;',
    'password = await vault.read(name);',
    '"form.api_key": "API anahtarı",',
    '"form.password_placeholder": "Parolanızı girin",'
  ])
    assert.equal(hasProjectSecret(source), false, source);
});

test('fallback literals, unquoted config values and dotted keys with token-like values stay excluded', () => {
  for (const source of [
    "const password = process.env.DB_PASSWORD || 'fallback-private-value';",
    'let password = config.password ?? "fallback-private-value";',
    'password = hunter2',
    'Server=db;Password=actual.private.value;',
    '{"db.password": "hunter2"}',
    'config.apiKey = "sk-syntheticprivatevalue123456789";'
  ])
    assert.equal(hasProjectSecret(source), true, source);
});

test('literal credentials remain excluded, including short quoted values and connection strings', () => {
  for (const source of [
    'password = "synthetic-private-password-value"',
    'const password = "short";',
    '{"password":"short"}',
    "const newPassword = ref('actual-private-password');",
    'Server=localhost;Password=actual-private-value;',
    'Pwd=actual-private-value',
    'postgresql://user:password@host/db',
    '-----BEGIN PRIVATE KEY-----',
    'const apiKey="sk-syntheticprivatevalue123456789";'
  ])
    assert.equal(hasProjectSecret(source), true);
});

test('K12: a bare reassignment from a member reference is code, not a credential', () => {
  for (const source of [
    'password = writtenEnv.LLM_ADMIN_PASSWORD;',
    '  password = env.DB.PASS;',
    'logger(x);\n    password = writtenEnv.LLM_ADMIN_PASSWORD;\n    next();',
    'if (ready) { password = config.admin.password; }'
  ])
    assert.equal(hasProjectSecret(source), false, source);
});

test('K12: bare assignments that can hold a real secret stay excluded', () => {
  for (const source of [
    'password = "hunter2";',
    "password = 'abc' + x;",
    'PASSWORD=hunter2',
    'password = hunter2;',
    'PASSWORD=my.secret.pass',
    'password = my.secret.pass',
    "password = a.b || 'default-secret';",
    "password = a.b ?? 'default-secret';",
    'password = a.b + "tail";'
  ])
    assert.equal(hasProjectSecret(source), true, source);
});

test('maskProjectSecrets replaces only assignment-style secret lines and keeps line numbers', async () => {
  const { maskProjectSecrets } = await import('../src/project/policy.js');
  const source = [
    'import x from "y";',
    '  const password = "hunter2";',
    'run(x);',
    "  apiKey: 'synthetic-value',",
    ''
  ].join('\n');
  const masked = maskProjectSecrets(source);
  assert.equal(masked.count, 2);
  assert.equal(masked.content.split('\n').length, source.split('\n').length);
  assert.deepEqual(masked.content.split('\n'), ['import x from "y";', '  [GİZLENDİ]', 'run(x);', '  [GİZLENDİ]', '']);
  assert.doesNotMatch(masked.content, /hunter2|synthetic-value/);
  assert.equal(hasProjectSecret(masked.content), false);
});

test('maskProjectSecrets keeps CRLF endings and refuses files holding real credential formats', async () => {
  const { maskProjectSecrets } = await import('../src/project/policy.js');
  assert.equal(maskProjectSecrets('a\r\npassword = "hunter2";\r\nb\r\n').content, 'a\r\n[GİZLENDİ]\r\nb\r\n');
  // Hard credential formats and anything the masked text still trips on stay fully excluded.
  assert.equal(maskProjectSecrets('const password = "x";\nconst k = "sk-abcdefghijklmnopqrstuvwxyz";'), null);
  assert.equal(maskProjectSecrets('-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----'), null);
  assert.equal(maskProjectSecrets('postgresql://user:pass123@localhost/db\npassword = "x";'), null);
  assert.equal(maskProjectSecrets('const a = AKIAABCDEFGHIJKLMNOP;\npassword = "x";'), null);
  assert.equal(maskProjectSecrets('const a = 1;\n'), null);
});

test('maskProjectSecrets refuses a file whose secret value continues on the line after a flagged opener', async () => {
  const { maskProjectSecrets } = await import('../src/project/policy.js');
  for (const source of [
    'password = (\n    "dummy-value-123"\n)\n',
    'PASSWORD=\\\n  dummy-value-123\n',
    'password = """\ndummy-value-123\n"""\n',
    'const password = `\n  dummy-value-123\n`;\n'
  ]) {
    assert.equal(hasProjectSecret(source), true, source);
    // Masking only the opener would send the value line to the provider; the file must stay excluded.
    assert.equal(maskProjectSecrets(source), null, source);
  }
});

test('unquoted YAML/env values, prefixed *_PASSWORD names and other keys are secrets', () => {
  for (const source of [
    'POSTGRES_PASSWORD: s3cretValue9',
    'password: hunter2',
    'export DB_PASSWORD=hunter2',
    'DB_PASSWORD=hunter2',
    'API_KEY=abc123def456',
    // Built at runtime so push protection does not take the dummy for a real key.
    'STRIPE_KEY=' + ['sk', 'live', '51Habcdefghijklmnopqrstuv'].join('_')
  ])
    assert.equal(hasProjectSecret(source), true, source);
  // References, placeholders and type annotations in the same line shapes are not values.
  for (const source of [
    'password: string',
    'DB_PASSWORD=${DB_PASSWORD}',
    'password: <your-password>',
    'api_key: {{ vault_key }}',
    '  password: req.body.password,',
    'apiKey: process.env.API_KEY',
    'PASSWORD_MIN_LENGTH=12',
    '- password: ~'
  ])
    assert.equal(hasProjectSecret(source), false, source);
});

test('Groovy/Gradle command-style credentials are secrets, computed ones are not', () => {
  for (const line of [
    "storePassword 'hunter2'",
    '    keyPassword "hunter2"',
    "signingConfigs { release { storePassword 'hunter2' } }",
    "password 'hunter2'"
  ])
    assert.equal(hasProjectSecret(line), true, line);
  for (const line of [
    'storePassword System.getenv("STORE_PASS")',
    "storePassword keystoreProps['storePassword']",
    'keyPassword = props.keyPassword',
    "// Enter your password 'again' in the prompt",
    'Kullanıcı password sorusuna evet dedi'
  ])
    assert.equal(hasProjectSecret(line), false, line);
});

test('template and typed-declaration references are code, literals in the same syntax still are secrets', () => {
  for (const line of [
    '{% set password = env.PASS %}',
    '{%- set password = settings.db.password -%}',
    '{{> db password=dbPassword}}',
    '{{> db user=name password=creds.pass }}',
    'final password = Platform.environment["PASS"];',
    'final password = config.password;',
    'val password = settings.dbPassword'
  ])
    assert.equal(hasProjectSecret(line), false, line);
  for (const line of [
    '{% set password = "hunter2" %}',
    '{% set password = 12345 %}',
    '{% set password = "abc" ~ suffix %}',
    '{{> db password="hunter2"}}',
    '{{> db password=12345}}',
    'final password = "hunter2";',
    "final password = 'abc' + suffix;",
    'val password = "hunter2"',
    'set password = hunter2',
    'Run: set password = hunter2 and retry',
    'PASSWORD=hunter2',
    'password=my.secret.pass',
    'password = env.PASS %}'
  ])
    assert.equal(hasProjectSecret(line), true, line);
});

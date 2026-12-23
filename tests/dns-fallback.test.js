import test from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import { createPublicLookup } from '../src/providerTransport.js';
import { ErrorCodes } from '../src/errors.js';

function mockDns(t, { lookup, resolve4 }) {
  const failure = value => value instanceof Error;
  return {
    lookup: t.mock.method(dns, 'lookup', (_host, _options, callback) =>
      failure(lookup) ? callback(lookup) : callback(null, lookup)
    ),
    resolve4: t.mock.method(dns, 'resolve4', (_host, callback) =>
      failure(resolve4) ? callback(resolve4) : callback(null, resolve4)
    )
  };
}
const dnsError = code => Object.assign(new Error(code), { code });
const run = (lookup, host = 'api.example.com') =>
  new Promise((resolve, reject) =>
    lookup(host, { all: true }, (error, addresses) => (error ? reject(error) : resolve(addresses)))
  );

test('provider lookup falls back to resolve4 when the operating system resolver fails', async t => {
  for (const code of ['ENOTFOUND', 'EAI_AGAIN']) {
    const mocks = mockDns(t, { lookup: dnsError(code), resolve4: ['93.184.216.34'] });
    assert.deepEqual(await run(createPublicLookup()), [{ address: '93.184.216.34', family: 4 }]);
    assert.equal(mocks.resolve4.mock.callCount(), 1);
    t.mock.restoreAll();
  }
});

test('provider lookup does not query resolve4 when the operating system resolver succeeds', async t => {
  const mocks = mockDns(t, { lookup: [{ address: '93.184.216.34', family: 4 }], resolve4: ['1.1.1.1'] });
  assert.deepEqual(await run(createPublicLookup()), [{ address: '93.184.216.34', family: 4 }]);
  assert.equal(mocks.resolve4.mock.callCount(), 0);
});

test('resolve4 fallback answers stay behind the private address filter', async t => {
  for (const address of ['127.0.0.1', '10.0.0.5', '169.254.169.254', '192.168.1.10']) {
    mockDns(t, { lookup: dnsError('ENOTFOUND'), resolve4: ['93.184.216.34', address] });
    await assert.rejects(run(createPublicLookup()), { code: ErrorCodes.LLM_DNS_BLOCKED });
    t.mock.restoreAll();
  }
});

test('provider lookup reports the original error when the fallback fails or does not apply', async t => {
  mockDns(t, { lookup: dnsError('ENOTFOUND'), resolve4: dnsError('ESERVFAIL') });
  await assert.rejects(run(createPublicLookup()), { code: 'ENOTFOUND' });
  t.mock.restoreAll();

  const localhost = mockDns(t, { lookup: dnsError('ENOTFOUND'), resolve4: ['127.0.0.1'] });
  await assert.rejects(run(createPublicLookup({ allowLoopback: true }), 'localhost'), { code: 'ENOTFOUND' });
  assert.equal(localhost.resolve4.mock.callCount(), 0);
  t.mock.restoreAll();

  const other = mockDns(t, { lookup: dnsError('EINVAL'), resolve4: ['93.184.216.34'] });
  await assert.rejects(run(createPublicLookup()), { code: 'EINVAL' });
  assert.equal(other.resolve4.mock.callCount(), 0);
});

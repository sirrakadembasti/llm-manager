import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateAccess } from '../src/accessPolicy.js';

// Kimlik doğrulandıktan sonraki kapılar (yetki, CSRF, sohbet kapalı) iki HTTP adaptörü için tek yerde karar verilir.
const admin = { isAdmin: true, kind: 'admin', id: 'a' };
const chatClient = { isAdmin: false, kind: 'chat-client', id: 'c' };
const viewer = { isAdmin: false, kind: 'user', id: 'u' };
const base = { method: 'GET', path: '/profiles', principal: admin, chatAccess: 'authenticated', requireCsrf: true };
const decide = changes => evaluateAccess({ ...base, ...changes });
const denied = (status, code, error) => ({ status, code, error });

test('administrators pass; unsafe methods need the CSRF header unless it is disabled', () => {
  assert.equal(decide({}), null);
  assert.deepEqual(
    decide({ method: 'POST', path: '/profiles' }),
    denied(403, 'CSRF_REQUIRED', 'İstek doğrulama başlığı eksik.')
  );
  assert.equal(decide({ method: 'POST', path: '/profiles', csrf: '1' }), null);
  assert.deepEqual(
    decide({ method: 'POST', path: '/profiles', csrf: 'yes' }),
    denied(403, 'CSRF_REQUIRED', 'İstek doğrulama başlığı eksik.')
  );
  assert.equal(decide({ method: 'POST', path: '/profiles', requireCsrf: false }), null);
  assert.equal(decide({ method: 'HEAD', path: '/profiles' }), null);
});

test('chat tokens may only POST /chat, with or without a trailing slash', () => {
  const wrongPath = denied(403, 'FORBIDDEN', 'Yalnız sohbet yetkisi var.');
  assert.deepEqual(decide({ principal: chatClient }), wrongPath);
  assert.deepEqual(decide({ principal: chatClient, method: 'GET', path: '/chat' }), wrongPath);
  assert.equal(decide({ principal: chatClient, method: 'POST', path: '/chat', csrf: '1' }), null);
  assert.equal(decide({ principal: chatClient, method: 'POST', path: '/chat/', csrf: '1' }), null);
  assert.deepEqual(
    decide({ principal: chatClient, method: 'POST', path: '/chat' }),
    denied(403, 'CSRF_REQUIRED', 'İstek doğrulama başlığı eksik.')
  );
});

test('administrator-only chat answers non-administrators with the same code and message', () => {
  const request = { method: 'POST', path: '/chat', csrf: '1', chatAccess: 'admin' };
  const expected = denied(403, 'FORBIDDEN', 'Yönetici yetkisi gerekli.');
  assert.deepEqual(decide({ ...request, principal: chatClient }), expected);
  assert.deepEqual(decide({ ...request, principal: viewer }), expected);
  assert.equal(decide({ ...request, principal: admin }), null);
});

test('other authenticated principals only reach chat and need administrator rights elsewhere', () => {
  assert.deepEqual(decide({ principal: viewer }), denied(403, 'FORBIDDEN', 'Yönetici yetkisi gerekli.'));
  assert.equal(decide({ principal: viewer, method: 'POST', path: '/chat', csrf: '1' }), null);
});

test('a closed chat answers 404 only after the administrator and CSRF checks', () => {
  const closed = { chatAccess: false, method: 'POST', path: '/chat' };
  assert.deepEqual(decide({ ...closed, csrf: '1' }), denied(404, 'CHAT_DISABLED', 'Sohbet uç noktası kapalı.'));
  assert.deepEqual(decide(closed), denied(403, 'CSRF_REQUIRED', 'İstek doğrulama başlığı eksik.'));
  assert.deepEqual(
    decide({ ...closed, path: '/profiles', csrf: '1', principal: viewer }),
    denied(403, 'FORBIDDEN', 'Yönetici yetkisi gerekli.')
  );
  assert.equal(decide({ ...closed, path: '/profiles', csrf: '1' }), null);
});

import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
process.env.NODE_ENV = 'production';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
process.env.PUBLIC_ORIGIN = 'https://crm-frontend.example.test';
process.env.SESSION_COOKIE_SAME_SITE = 'none';
mock.method(PrismaClient.prototype, '$transaction', async (callback: (client: unknown) => Promise<unknown>) => callback({}));
const { db, hashPassword } = await import('../src/database/db.js');
const { sessionCookieOptions } = await import('../src/config/session.js');
const user = { id: 1, name: 'Admin', email: 'admin@example.test', role: 'admin', access_profile: 'administrator', password: hashPassword('test-password-only') };
let sessionHash: unknown = null;
mock.method(db, 'get', async (sql: string, ...values: unknown[]) => {
  if (sql.startsWith('SELECT * FROM users WHERE lower(email)')) return user;
  if (sql.includes('FROM sessions s JOIN users u') && values[0] === sessionHash) return user;
  return undefined;
});
mock.method(db, 'execute', async (sql: string, ...values: unknown[]) => {
  if (sql.startsWith('INSERT INTO sessions')) sessionHash = values[0];
  if (sql.startsWith('DELETE FROM sessions WHERE token=')) sessionHash = null;
  return { changes: 1, id: 1 };
});
const { app } = await import('../src/app.js');
const server = app.listen(0, '127.0.0.1');
await new Promise<void>(resolve => server.once('listening', resolve));
const address = server.address();
assert.ok(address && typeof address !== 'string');
const base = `http://127.0.0.1:${address.port}`;
const origin = process.env.PUBLIC_ORIGIN;
after(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  mock.restoreAll(); await db.disconnect();
});

test('allowed frontend preflight succeeds without login and allows credentialed JSON mutations', async () => {
  const result = await fetch(base + '/api/login', { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type,x-crm-request' } });
  assert.equal(result.status, 204);
  assert.equal(result.headers.get('access-control-allow-origin'), origin);
  assert.equal(result.headers.get('access-control-allow-credentials'), 'true');
  assert.match(result.headers.get('access-control-allow-headers') || '', /X-CRM-Request/i);
  assert.match(result.headers.get('vary') || '', /Origin/i);
});

test('untrusted origins are rejected and allowed origins still need the CSRF header', async () => {
  for (const method of ['GET', 'OPTIONS', 'POST']) {
    const result = await fetch(base + '/api/login', { method, headers: { origin: 'https://untrusted.example.test' } });
    assert.equal(result.status, 403);
    assert.equal(result.headers.get('access-control-allow-origin'), null);
  }
  const missingHeader = await fetch(base + '/api/login', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(missingHeader.status, 403);
});

test('direct login, authenticated refresh and logout preserve secure HttpOnly session semantics', async () => {
  const result = await fetch(base + '/api/login', { method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-crm-request': '1' }, body: JSON.stringify({ email: user.email, password: 'test-password-only' }) });
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('access-control-allow-origin'), origin);
  const cookie = result.headers.get('set-cookie') || '';
  assert.match(cookie, /HttpOnly/i); assert.match(cookie, /Secure/i); assert.match(cookie, /SameSite=None/i);
  const headers = { origin, cookie: cookie.split(';')[0]! };
  assert.equal((await fetch(base + '/api/me', { headers })).status, 200);
  const loggedOut = await fetch(base + '/api/logout', { method: 'POST', headers: { ...headers, 'x-crm-request': '1' } });
  assert.equal(loggedOut.status, 200);
  assert.match(loggedOut.headers.get('set-cookie') || '', /SameSite=None/i);
  assert.equal((await fetch(base + '/api/me', { headers })).status, 401);
});

test('production cookie policy requires secure cross-site cookies; local proxy can use lax', () => {
  assert.deepEqual(sessionCookieOptions({ NODE_ENV: 'production' }), { httpOnly: true, sameSite: 'none', secure: true, path: '/' });
  assert.equal(sessionCookieOptions({ NODE_ENV: 'development' }).sameSite, 'lax');
  assert.equal(sessionCookieOptions({ NODE_ENV: 'development', SESSION_COOKIE_SAME_SITE: 'none' }).secure, true);
  assert.throws(() => sessionCookieOptions({ SESSION_COOKIE_SAME_SITE: 'invalid' }));
});

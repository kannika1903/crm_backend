import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { GmailDeliveryError, isEmailDeliveryConfigured, recordedDemoEmail, sendRecordedDemoEmail } from '../src/modules/recorded-demos/recorded-demos.mailer.js';

const keys = ['GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN', 'GMAIL_SENDER', 'MAIL_FROM_NAME'] as const;
const original = Object.fromEntries(keys.map(key => [key, process.env[key]]));
after(() => { for (const key of keys) { if (original[key] === undefined) delete process.env[key]; else process.env[key] = original[key]; } });
function configured() { Object.assign(process.env, { GMAIL_CLIENT_ID: 'test-client', GMAIL_CLIENT_SECRET: 'private-client-secret', GMAIL_REFRESH_TOKEN: 'private-refresh-token', GMAIL_SENDER: 'sender@gmail.com', MAIL_FROM_NAME: 'Vell Infotech' }); }
const demo = { recipient_email: 'prospect@example.test', recipient_name: 'Swathi', recording_title: 'Demo', recording_url: 'https://video.example.test/python', course: 'Python', personal_message: 'Please watch the demo.' };

test('Gmail API refreshes OAuth credentials and sends a MIME message using HTTPS only', async () => {
  configured();
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const request: typeof fetch = async (url, init) => { calls.push({ url: String(url), init }); return calls.length === 1 ? Response.json({ access_token: 'access-token' }) : Response.json({ id: 'gmail-message-id' }); };
  assert.deepEqual(await sendRecordedDemoEmail(demo, request), { sent: true, messageId: 'gmail-message-id' });
  assert.deepEqual(calls.map(call => call.url), ['https://oauth2.googleapis.com/token', 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send']);
  const body = new URLSearchParams(String(calls[0]?.init?.body));
  assert.equal(body.get('grant_type'), 'refresh_token');
  assert.equal(body.get('client_secret'), 'private-client-secret');
  assert.equal(body.get('refresh_token'), 'private-refresh-token');
  const headers = calls[1]?.init?.headers as Record<string, string>;
  assert.equal(headers.Authorization, 'Bearer access-token');
  const raw = JSON.parse(String(calls[1]?.init?.body)).raw;
  assert.match(raw, /^[A-Za-z0-9_-]+$/);
  const mime = Buffer.from(raw, 'base64url').toString();
  assert.match(mime, /From: .*sender@gmail.com/);
  assert.match(mime, /To: prospect@example.test/);
  assert.match(mime, /Content-Type: multipart\/alternative/);
  assert.equal(mime.includes('private-refresh-token'), false);
  assert.equal(mime.includes('private-client-secret'), false);
  assert.ok(calls.every(call => call.init?.signal instanceof AbortSignal));
});
test('missing authorisation does not contact Google and never falls back to SMTP', async () => {
  configured(); delete process.env.GMAIL_REFRESH_TOKEN;
  assert.equal(isEmailDeliveryConfigured(), false);
  const request: typeof fetch = async () => { throw new Error('Must not contact any server'); };
  const result = await sendRecordedDemoEmail(demo, request);
  assert.equal(result.sent, false);
  assert.match(result.reason || '', /Gmail API is not configured/);
});
test('expired OAuth tokens fail before sending and do not disclose secrets', async () => {
  configured(); let calls = 0;
  const request: typeof fetch = async () => { calls++; return Response.json({ error: 'invalid_grant', secret: 'private-refresh-token' }, { status: 400 }); };
  await assert.rejects(() => sendRecordedDemoEmail(demo, request), (error: unknown) => error instanceof GmailDeliveryError && !error.uncertain && /authorisation failed/.test(error.message) && !error.message.includes('private-refresh-token'));
  assert.equal(calls, 1);
});
test('a send timeout or 5xx is unconfirmed and is never automatically retried', async () => {
  configured();
  for (const fail of ['timeout', 'server', 'invalid-response']) {
    let calls = 0;
    const request: typeof fetch = async () => {
      calls++;
      if (calls === 1) return Response.json({ access_token: 'access-token' });
      if (fail === 'timeout') throw new DOMException('Timeout', 'TimeoutError');
      return fail === 'server' ? Response.json({}, { status: 503 }) : Response.json({});
    };
    await assert.rejects(() => sendRecordedDemoEmail(demo, request), (error: unknown) => error instanceof GmailDeliveryError && error.uncertain && /Sent folder/.test(error.message));
    assert.equal(calls, 2);
  }
});
test('Gmail rejects unauthorised or rate-limited sends without claiming success', async () => {
  configured();
  for (const status of [401, 403, 429]) {
    let calls = 0;
    const request: typeof fetch = async () => ++calls === 1 ? Response.json({ access_token: 'access-token' }) : Response.json({ error: 'private details' }, { status });
    await assert.rejects(() => sendRecordedDemoEmail(demo, request), (error: unknown) => error instanceof GmailDeliveryError && !error.uncertain && /Gmail rejected/.test(error.message));
    assert.equal(calls, 2);
  }
});
test('recipient headers cannot inject extra recipients and HTML is escaped', async () => {
  configured();
  const request: typeof fetch = async () => { throw new Error('Must not contact Google'); };
  for (const recipient_email of ['a@example.test\r\nBcc: victim@example.test', 'a@example.test,another', 'a@example.test,other@example.test']) {
    await assert.rejects(() => sendRecordedDemoEmail({ ...demo, recipient_email }, request), /valid Gmail sender/);
  }
  assert.ok(recordedDemoEmail({ ...demo, personal_message: '<script>bad</script>' }).html.includes('&lt;script&gt;'));
});

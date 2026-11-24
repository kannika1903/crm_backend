import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
import { GmailDeliveryError } from '../src/modules/recorded-demos/recorded-demos.mailer.js';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
let inTransaction = false;
mock.method(PrismaClient.prototype, '$transaction', async (callback: (client: unknown) => Promise<unknown>) => { inTransaction = true; try { return await callback({}); } finally { inTransaction = false; } });
const { db } = await import('../src/database/db.js');
const { createRecordedDemo, markRecordedDemoSent } = await import('../src/modules/recorded-demos/recorded-demos.service.js');
const keys = ['GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN', 'GMAIL_SENDER'] as const;
const original = Object.fromEntries(keys.map(key => [key, process.env[key]]));
const user = { id: 2, role: 'counsellor', access_profile: 'counsellor', name: 'Counsellor', email: 'sales@example.test' };
const lead = { id: 1, name: 'Swathi', email: 'lead@example.test', course: 'Python', status: 'Interested', converted_at: null };
let share: Record<string, unknown> | undefined;
let status = '', reason = '', sendStale = false;
const writes: string[] = [];
mock.method(db, 'get', async (sql: string) => {
  if (sql.startsWith('SELECT l.id,l.name,l.email')) return lead;
  if (sql.includes('WHERE r.request_key=')) return share ? { ...share, status: status || share.status, error_message: reason } : undefined;
  if (sql.startsWith('SELECT r.*,d.status')) return share ? { ...share, send_status: status, send_stale: sendStale, lead_name: lead.name } : undefined;
  return undefined;
});
mock.method(db, 'execute', async (sql: string, ...values: unknown[]) => {
  writes.push(sql);
  if (sql.startsWith('INSERT INTO recorded_demo_shares')) share = { id: 7, lead_id: 1, created_by: 2, status: 'Prepared' };
  if (sql.startsWith('INSERT INTO recorded_demo_deliveries')) status = 'Sending';
  if (sql.startsWith('UPDATE recorded_demo_deliveries SET status=?')) { status = String(values[0]); reason = String(values[1]); }
  if (sql.startsWith("UPDATE recorded_demo_deliveries SET status='Sent'")) status = 'Sent';
  if (sql.startsWith("UPDATE recorded_demo_shares SET status='Sent'")) share = { ...share, status: 'Sent' };
  return { changes: 1, id: 7 };
});
after(async () => { mock.restoreAll(); await db.disconnect(); for (const key of keys) { if (original[key] === undefined) delete process.env[key]; else process.env[key] = original[key]; } });
const input = () => ({ user, body: { lead_id: 1, recording_title: 'Python demo', recording_url: 'https://video.example.test/python', request_key: '12345678-1234-4234-8234-123456789012' } });
function reset() { share = undefined; status = ''; reason = ''; sendStale = false; writes.length = 0; Object.assign(process.env, { GMAIL_CLIENT_ID: 'client', GMAIL_CLIENT_SECRET: 'secret', GMAIL_REFRESH_TOKEN: 'refresh', GMAIL_SENDER: 'sender@gmail.com' }); }
test('sending happens after the prepared record commits, and repeated requests do not send twice', async () => {
  reset(); let sends = 0;
  const deliver = async () => { sends++; assert.equal(inTransaction, false); assert.equal(status, 'Sending'); return { sent: true, messageId: 'gmail-id' }; };
  const first = await createRecordedDemo(input(), deliver);
  assert.equal(first.delivered, true); assert.equal(status, 'Sent');
  const replay = await createRecordedDemo(input(), deliver);
  assert.equal(replay.delivered, true); assert.equal(sends, 1);
  assert.equal(writes.filter(sql => sql.startsWith('INSERT INTO recorded_demo_shares')).length, 1);
});
test('unknown delivery stays visible and replay cannot automatically resend', async () => {
  reset(); let sends = 0;
  const deliver = async () => { sends++; throw new GmailDeliveryError('Check Gmail Sent folder', true); };
  assert.equal((await createRecordedDemo(input(), deliver)).status, 'Unconfirmed');
  assert.equal((await createRecordedDemo(input(), deliver)).status, 'Unconfirmed');
  assert.equal(sends, 1); assert.equal(share?.status, 'Prepared');
  await assert.rejects(() => markRecordedDemoSent({ user, params: { id: 7 }, body: {} }), /Confirm the message/);
  await markRecordedDemoSent({ user, params: { id: 7 }, body: { confirmed: true } });
  assert.equal(status, 'Sent');
});
test('missing Gmail settings save a prepared record but do not attempt delivery', async () => {
  reset(); delete process.env.GMAIL_REFRESH_TOKEN;
  const result = await createRecordedDemo(input(), async () => { throw new Error('Must not send'); });
  assert.equal(result.status, 'Prepared'); assert.equal(result.delivered, false);
  assert.equal(writes.some(sql => sql.startsWith('INSERT INTO recorded_demo_deliveries')), false);
});
test('definite provider failure is recorded and in-progress mail cannot be manually marked sent', async () => {
  reset();
  const result = await createRecordedDemo(input(), async () => { throw new GmailDeliveryError('Gmail authorisation expired'); });
  assert.equal(result.status, 'Failed'); assert.equal(result.delivered, false);
  status = 'Sending';
  await assert.rejects(() => markRecordedDemoSent({ user, params: { id: 7 }, body: { confirmed: true } }), /in progress/);
  sendStale = true;
  await markRecordedDemoSent({ user, params: { id: 7 }, body: { confirmed: true } });
  assert.equal(status, 'Sent');
});

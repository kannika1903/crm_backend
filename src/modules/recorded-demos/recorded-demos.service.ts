import { db, transaction } from '../../database/db.js';
import { recordAudit } from '../audit/audit.service.js';
import { HttpError, integer as numberInRange, str } from '../../shared/validation.js';
import { GmailDeliveryError, isEmailDeliveryConfigured, sendRecordedDemoEmail } from './recorded-demos.mailer.js';
import { randomUUID } from 'node:crypto';

type User = { id: number; role: string; access_profile?: string; name?: string; email: string };
type Input = { user: User; body: Record<string, unknown>; params?: Record<string, unknown> };
function fail(status: number, message: string): never { throw new HttpError(status, message); }
function integer(value: unknown, label: string) {
  if (!['number', 'string'].includes(typeof value) || String(value).trim() === '') fail(400, `Enter a valid ${label.toLowerCase()}.`);
  return numberInRange(value, label, 1, 100000000);
}
const admin = (user: User) => user.role === 'admin' && (!user.access_profile || ['administrator', 'sales_manager'].includes(user.access_profile));
const counsellor = (user: User) => user.role === 'counsellor' && (!user.access_profile || user.access_profile === 'counsellor');
const canManage = (user: User) => admin(user) || counsellor(user);
const canSeeAll = (user: User) => admin(user) || user.access_profile === 'sales_manager';

function recordingUrl(value: unknown) {
  const url = str(value, 'Recording link', 2048);
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) throw new Error();
  } catch {
    fail(400, 'Enter a valid HTTPS link hosted by your video provider.');
  }
  return url;
}

function leadScope(user: User) {
  return canSeeAll(user) ? { clause: 'TRUE', values: [] as number[] } : { clause: 'l.counsellor_id=?', values: [user.id] };
}

export async function listRecordedDemos(user: User, requestedLeadId?: unknown) {
  if (!canManage(user)) fail(403, 'Recorded demos are available to administrators, sales managers and counsellors.');
  const scope = leadScope(user);
  const clauses = [scope.clause];
  const values: unknown[] = [...scope.values];
  if (requestedLeadId !== undefined) {
    clauses.push('r.lead_id=?');
    values.push(integer(requestedLeadId, 'Lead'));
  }
  return db.all(`SELECT r.id,r.lead_id,r.created_by,r.recipient_email,r.recording_title,r.recording_url,r.personal_message,
    COALESCE(d.status,r.status) status,d.error_message,(d.status='Sending' AND d.updated_at::timestamptz < CURRENT_TIMESTAMP-INTERVAL '2 minutes') send_stale,
    r.created_at,r.sent_at,r.sent_by,l.name lead_name,c.name course,creator.name created_by_name,sender.name sent_by_name
    FROM recorded_demo_shares r JOIN leads l ON l.id=r.lead_id JOIN courses c ON c.id=l.course_id
    JOIN users creator ON creator.id=r.created_by LEFT JOIN users sender ON sender.id=r.sent_by LEFT JOIN recorded_demo_deliveries d ON d.share_id=r.id
    WHERE ${clauses.join(' AND ')} ORDER BY r.created_at DESC,r.id DESC`, ...values);
}

export async function createRecordedDemo(input: Input, deliver = sendRecordedDemoEmail) {
  if (!canManage(input.user)) fail(403, 'Recorded demos are available to administrators, sales managers and counsellors.');
  const leadId = integer(input.body.lead_id, 'Lead');
  const title = str(input.body.recording_title, 'Recording title', 160);
  const url = recordingUrl(input.body.recording_url);
  const message = input.body.personal_message === undefined || input.body.personal_message === ''
    ? ''
    : str(input.body.personal_message, 'Personal message', 2000);

  const requestKey = input.body.request_key === undefined ? randomUUID() : str(input.body.request_key, 'Request key', 36).toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(requestKey)) fail(400, 'Invalid recorded-demo request key.');
  const configured = isEmailDeliveryConfigured();
  // Persist before contacting Google. Never send email inside a database transaction.
  const prepared = await transaction(async () => {
    const scope = leadScope(input.user);
    const lead = await db.get(`SELECT l.id,l.name,l.email,l.status,x.lead_id converted_at,c.name course
      FROM leads l JOIN courses c ON c.id=l.course_id LEFT JOIN crm_conversions x ON x.lead_id=l.id
      WHERE l.id=? AND ${scope.clause} FOR UPDATE OF l`, leadId, ...scope.values);
    if (!lead) fail(404, 'Lead not found.');
    if (lead.converted_at || ['Enrolled', 'Converted', 'Lost', 'Junk lead', 'Not interested'].includes(lead.status)) {
      fail(409, 'Recorded course demos can only be shared with an open, unenrolled lead.');
    }
    const existing = await db.get(`SELECT r.id,r.lead_id,r.created_by,COALESCE(d.status,r.status) status,d.error_message
      FROM recorded_demo_shares r LEFT JOIN recorded_demo_deliveries d ON d.share_id=r.id WHERE r.request_key=?`, requestKey);
    if (existing) {
      if (existing.created_by !== input.user.id || existing.lead_id !== lead.id) fail(409, 'This request key belongs to another recorded demo.');
      return { id: Number(existing.id), status: String(existing.status), delivered: existing.status === 'Sent', reason: String(existing.error_message || 'This request is already recorded. Refresh the history to check its status.') };
    }
    const inserted = await db.execute(`INSERT INTO recorded_demo_shares
      (lead_id,created_by,recipient_email,recording_title,recording_url,personal_message,request_key)
      VALUES (?,?,?,?,?,?,?)`, lead.id, input.user.id, lead.email, title, url, message, requestKey);
    const shareId = Number(inserted.id);
    if (!shareId) fail(500, 'Unable to record the demo share.');
    await recordAudit(input.user, 'Recorded demo created', 'recorded_demo', inserted.id, { label: `${lead.name} · ${title}` });
    if (!configured) return { id: shareId, status: 'Prepared', delivered: false, reason: 'Gmail API is not configured. Ask an administrator to complete Google authorisation.' };
    await db.execute("INSERT INTO recorded_demo_deliveries (share_id,status) VALUES (?,'Sending')", shareId);
    return { id: shareId, lead };
  });
  if (!('lead' in prepared) || !prepared.lead) return prepared;
  const { lead } = prepared;
  let delivery;
  try {
    delivery = await deliver({ recipient_email: lead.email, recipient_name: lead.name, recording_title: title, recording_url: url, course: lead.course, personal_message: message });
    if (!delivery.sent) throw new GmailDeliveryError(delivery.reason || 'Gmail is not configured.');
  } catch (error) {
    const status = error instanceof GmailDeliveryError && error.uncertain ? 'Unconfirmed' : 'Failed';
    const reason = error instanceof GmailDeliveryError ? error.message : 'Unable to prepare the Gmail message. Check the backend email configuration.';
    await transaction(async () => {
      await db.execute('UPDATE recorded_demo_deliveries SET status=?,error_message=?,updated_at=CURRENT_TIMESTAMP::text WHERE share_id=?', status, reason, prepared.id);
      await recordAudit(input.user, `Recorded demo email ${status.toLowerCase()}`, 'recorded_demo', prepared.id, { label: `${lead.name} · ${title}`, outcome: 'failure' });
    });
    return { id: prepared.id, status, delivered: false, reason };
  }
  const sentAt = new Date().toISOString();
  await transaction(async () => {
    await db.execute("UPDATE recorded_demo_shares SET status='Sent',sent_at=?,sent_by=? WHERE id=?", sentAt, input.user.id, prepared.id);
    await db.execute("UPDATE recorded_demo_deliveries SET status='Sent',provider_id=?,error_message='',updated_at=CURRENT_TIMESTAMP::text WHERE share_id=?", delivery.messageId, prepared.id);
    await recordAudit(input.user, 'Recorded demo accepted by Gmail', 'recorded_demo', prepared.id, { label: `${lead.name} · ${title}` });
  });
  return { id: prepared.id, status: 'Sent', sent_at: sentAt, delivered: true };
}

export async function markRecordedDemoSent(input: Input) {
  if (!canManage(input.user)) fail(403, 'Recorded demos are available to administrators, sales managers and counsellors.');
  const id = integer(input.params?.id, 'Recorded demo');
  return transaction(async () => {
    const scope = leadScope(input.user);
    const row = await db.get(`SELECT r.*,d.status send_status,(d.updated_at::timestamptz < CURRENT_TIMESTAMP-INTERVAL '2 minutes') send_stale,l.name lead_name FROM recorded_demo_shares r JOIN leads l ON l.id=r.lead_id
      LEFT JOIN recorded_demo_deliveries d ON d.share_id=r.id
      WHERE r.id=? AND ${scope.clause} FOR UPDATE OF r`, id, ...scope.values);
    if (!row) fail(404, 'Recorded demo not found.');
    if (row.status === 'Sent') fail(409, 'This recorded demo is already marked as sent.');
    if (row.send_status === 'Sending' && !row.send_stale) fail(409, 'Gmail send is in progress. Check the sender’s Sent folder and refresh the history.');
    if (['Unconfirmed', 'Sending'].includes(row.send_status) && input.body.confirmed !== true) fail(400, 'Confirm the message exists in the sender’s Gmail Sent folder first.');
    const sentAt = new Date().toISOString();
    await db.execute(`UPDATE recorded_demo_shares SET status='Sent',sent_at=?,sent_by=? WHERE id=?`, sentAt, input.user.id, id);
    await db.execute("UPDATE recorded_demo_deliveries SET status='Sent',error_message='',updated_at=CURRENT_TIMESTAMP::text WHERE share_id=?", id);
    await recordAudit(input.user, 'Recorded demo marked sent', 'recorded_demo', id, {
      before: row,
      label: `${row.lead_name} · ${row.recording_title}`,
    });
    return { ok: true, sent_at: sentAt };
  });
}

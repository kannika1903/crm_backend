import { db, transaction } from '../../database/db.js';
import { recordAudit } from '../audit/audit.service.js';
import { HttpError, integer as numberInRange, str } from '../../shared/validation.js';
import { sendRecordedDemoEmail } from './recorded-demos.mailer.js';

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
    r.status,r.created_at,r.sent_at,r.sent_by,l.name lead_name,c.name course,creator.name created_by_name,sender.name sent_by_name
    FROM recorded_demo_shares r JOIN leads l ON l.id=r.lead_id JOIN courses c ON c.id=l.course_id
    JOIN users creator ON creator.id=r.created_by LEFT JOIN users sender ON sender.id=r.sent_by
    WHERE ${clauses.join(' AND ')} ORDER BY r.created_at DESC,r.id DESC`, ...values);
}

export async function createRecordedDemo(input: Input) {
  if (!canManage(input.user)) fail(403, 'Recorded demos are available to administrators, sales managers and counsellors.');
  const leadId = integer(input.body.lead_id, 'Lead');
  const title = str(input.body.recording_title, 'Recording title', 160);
  const url = recordingUrl(input.body.recording_url);
  const message = input.body.personal_message === undefined || input.body.personal_message === ''
    ? ''
    : str(input.body.personal_message, 'Personal message', 2000);

  return transaction(async () => {
    const scope = leadScope(input.user);
    const lead = await db.get(`SELECT l.id,l.name,l.email,l.status,x.lead_id converted_at,c.name course
      FROM leads l JOIN courses c ON c.id=l.course_id LEFT JOIN crm_conversions x ON x.lead_id=l.id
      WHERE l.id=? AND ${scope.clause} FOR UPDATE OF l`, leadId, ...scope.values);
    if (!lead) fail(404, 'Lead not found.');
    if (lead.converted_at || ['Enrolled', 'Converted', 'Lost', 'Junk lead', 'Not interested'].includes(lead.status)) {
      fail(409, 'Recorded course demos can only be shared with an open, unenrolled lead.');
    }
    const inserted = await db.execute(`INSERT INTO recorded_demo_shares
      (lead_id,created_by,recipient_email,recording_title,recording_url,personal_message)
      VALUES (?,?,?,?,?,?)`, lead.id, input.user.id, lead.email, title, url, message);
    await recordAudit(input.user, 'Recorded demo created', 'recorded_demo', inserted.id, { label: `${lead.name} · ${title}` });
    let delivery: { sent: boolean; reason?: string };
    try {
      delivery = await sendRecordedDemoEmail({
        recipient_email: lead.email,
        recipient_name: lead.name,
        recording_title: title,
        recording_url: url,
        course: lead.course,
        personal_message: message,
      });
    } catch {
      fail(502, 'The email provider could not deliver this recorded demo. Check the SMTP settings and try again.');
    }
    if (delivery.sent) {
      const sentAt = new Date().toISOString();
      await db.execute(`UPDATE recorded_demo_shares SET status='Sent',sent_at=?,sent_by=? WHERE id=?`, sentAt, input.user.id, inserted.id);
      await recordAudit(input.user, 'Recorded demo sent automatically', 'recorded_demo', inserted.id, {
        before: { status: 'Prepared' },
        label: `${lead.name} · ${title}`,
      });
      return { id: inserted.id, status: 'Sent', sent_at: sentAt, delivered: true };
    }
    return { id: inserted.id, status: 'Prepared', delivered: false, reason: delivery.reason };
  });
}

export async function markRecordedDemoSent(input: Input) {
  if (!canManage(input.user)) fail(403, 'Recorded demos are available to administrators, sales managers and counsellors.');
  const id = integer(input.params?.id, 'Recorded demo');
  return transaction(async () => {
    const scope = leadScope(input.user);
    const row = await db.get(`SELECT r.*,l.name lead_name FROM recorded_demo_shares r JOIN leads l ON l.id=r.lead_id
      WHERE r.id=? AND ${scope.clause} FOR UPDATE OF r`, id, ...scope.values);
    if (!row) fail(404, 'Recorded demo not found.');
    if (row.status === 'Sent') fail(409, 'This recorded demo is already marked as sent.');
    const sentAt = new Date().toISOString();
    await db.execute(`UPDATE recorded_demo_shares SET status='Sent',sent_at=?,sent_by=? WHERE id=?`, sentAt, input.user.id, id);
    await recordAudit(input.user, 'Recorded demo marked sent', 'recorded_demo', id, {
      before: row,
      label: `${row.lead_name} · ${row.recording_title}`,
    });
    return { ok: true, sent_at: sentAt };
  });
}

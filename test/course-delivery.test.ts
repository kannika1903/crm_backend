import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
mock.method(PrismaClient.prototype, '$transaction', async (callback: (client: unknown) => Promise<unknown>) => callback({}));
const { db } = await import('../src/database/db.js');
const service = await import('../src/modules/delivery/delivery.service.js');
const admin = { id: 1, role: 'admin', access_profile: 'administrator', name: 'Priya' };
const trainer = { id: 4, role: 'counsellor', access_profile: 'trainer', name: 'Kalai' };
const student = { id: 80, role: 'student', access_profile: 'student', name: 'Mathi' };
let batch: any, plan: any, topics: any[], reports: any[], nextId = 100;
const reads: Array<{ sql: string; values: unknown[] }> = [], writes: Array<{ sql: string; values: unknown[] }> = [];
function reset() {
  batch = { id: 7, trainer_id: 4, name: 'Full Stack Weekend', course_id: 1, status: 'Active', start_date: '2026-01-05' };
  plan = { batch_id: 7, planned_weeks: 12, planned_start: '2026-01-05', planned_end: '2026-03-29', status: 'In progress', revision: 3 };
  topics = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, batch_id: 7, week_number: i + 1, title: `Topic ${i + 1}`, report_id: null }));
  reports = []; reads.length = 0; writes.length = 0; nextId = 100;
}
mock.method(db, 'get', async (sql: string, ...values: unknown[]) => {
  reads.push({ sql, values });
  if (sql.includes('FROM batches b WHERE')) return batch;
  if (sql === 'SELECT duration FROM courses WHERE id=?') return { duration: batch.course_duration };
  if (sql.startsWith('SELECT * FROM delivery_plans')) return plan;
  if (sql.startsWith('SELECT * FROM delivery_reports')) return reports.find(row => row.week_number === Number(values[1]));
  return undefined;
});
mock.method(db, 'all', async (sql: string, ...values: unknown[]) => {
  reads.push({ sql, values });
  if (sql.includes('FROM delivery_topics t')) return topics.map(row => ({ ...row }));
  if (sql.startsWith('SELECT * FROM delivery_reports')) return reports;
  return [];
});
mock.method(db, 'execute', async (sql: string, ...values: any[]) => {
  writes.push({ sql, values });
  const id = nextId++;
  if (sql.startsWith('INSERT INTO delivery_reports')) reports.push({ id, batch_id: values[0], week_number: values[1], classes_count: values[2], notes: values[3], revision: 1 });
  if (sql.startsWith('INSERT INTO delivery_report_topics')) topics.find(row => row.id === values[0]).report_id = values[1];
  if (sql.startsWith("UPDATE delivery_plans SET status='Awaiting approval'")) { plan.status = 'Awaiting approval'; plan.completion_date = values[0]; plan.revision++; }
  if (sql.startsWith('UPDATE delivery_plans SET status=?')) { plan.status = values[0]; plan.revision++; }
  if (sql.startsWith('UPDATE delivery_plans SET revision=')) plan.revision++;
  if (sql.startsWith("UPDATE batches SET status='Completed'")) batch.status = 'Completed';
  return { id, changes: 1 };
});
after(async () => { mock.restoreAll(); await db.disconnect(); });
const input = (body: any = {}, user: any = trainer) => ({ user, params: { id: '7' }, body });
test('new plans suggest the selected course weeks without replacing saved batch duration or guessing other units', async () => {
  reset(); batch.course_duration = '8 weeks';
  let result = await service.detail(input({}, admin));
  assert.equal(result.suggested_weeks, 8);
  assert.ok(result.plan);
  assert.equal(result.plan.planned_weeks, 12);
  assert.equal(reads.find(row => row.sql === 'SELECT duration FROM courses WHERE id=?')?.values[0], 1);
  for (const duration of ['3 months', '40 hours', '', '0 weeks', '53 weeks', '8-12 weeks']) {
    batch.course_duration = duration;
    result = await service.detail(input({}, admin));
    assert.equal(result.suggested_weeks, null);
  }
});
function delivered() {
  topics.forEach(row => { row.report_id = 9; });
  reports = [{ id: 9, week_number: 10, revision: 1 }];
}

test('only admin prepares a complete weekly plan, and reporting locks the original plan', async () => {
  reset(); plan = null;
  const body = { planned_weeks: 12, topics: topics.map(row => ({ week: row.week_number, title: row.title })) };
  await assert.rejects(() => service.savePlan(input(body)), /Only administrators/);
  await assert.rejects(() => service.savePlan(input({ ...body, topics: body.topics.slice(0, 11) }, admin)), /Every planned week/);
  await service.savePlan(input(body, admin));
  assert.equal(writes.filter(row => row.sql.startsWith('INSERT INTO delivery_topics')).length, 12);
  assert.deepEqual(writes.find(row => row.sql.startsWith('INSERT INTO delivery_plans'))?.values.slice(0, 4), [7, 12, '2026-01-05', '2026-03-29']);
  reset(); reports = [{ id: 9, week_number: 1 }];
  await assert.rejects(() => service.savePlan(input({ ...body, revision: 3 }, admin)), /locked after reporting/);
  assert.equal(writes.length, 0);
});

test('weekly reports submit immediately and early topics are counted once without admin approval', async () => {
  reset();
  await service.submitReport(input({ week_number: 1, classes_count: 3, notes: 'HTML and an early React introduction delivered', topic_ids: [1, 6], revision: 0 }));
  assert.equal(plan.status, 'In progress');
  assert.equal(topics.filter(row => row.report_id).length, 2);
  assert.equal(writes.some(row => row.sql.includes("status='Awaiting approval'")), false);
  assert.ok(reads.some(row => row.sql.includes('FOR UPDATE OF b')));
  writes.length = 0;
  await assert.rejects(() => service.submitReport(input({ week_number: 2, classes_count: 3, notes: 'Repeat topic', topic_ids: [1], revision: 0 })), /already reported/);
  assert.equal(writes.length, 0);
});

test('only the assigned trainer can report, and students have summary-only access scoped to their enrolments', async () => {
  reset();
  await assert.rejects(() => service.submitReport(input({}, admin)), /Only the assigned trainer/);
  await assert.rejects(() => service.detail(input({}, { ...trainer, id: 5 })), /Batch not found/);
  await assert.rejects(() => service.detail(input({}, student)), /summary only/);
  await service.list({ user: student });
  const query = reads.find(row => row.sql.includes('WHERE EXISTS'))!;
  assert.match(query.sql, /e.student_id=\?/);
  assert.deepEqual(query.values, [80]);
  await assert.rejects(() => service.list({ user: { ...trainer, access_profile: 'counsellor' } }), /access is not permitted/);
});

test('completion needs all topics, a genuine date and the latest revision', async () => {
  reset();
  const body = { completion_date: '2026-03-15', notes: 'Entire syllabus delivered', revision: 3 };
  await assert.rejects(() => service.requestCompletion(input(body)), /all planned topics/);
  delivered();
  await assert.rejects(() => service.requestCompletion(input({ ...body, completion_date: '2099-01-01' })), /actual date/);
  await assert.rejects(() => service.requestCompletion(input({ ...body, revision: 2 })), /record changed/);
  await service.requestCompletion(input(body));
  assert.equal(plan.status, 'Awaiting approval');
  assert.equal(batch.status, 'Active');
  writes.length = 0;
  await assert.rejects(() => service.submitReport(input({ week_number: 10, classes_count: 3, notes: 'Edit pending request', topic_ids: [], revision: 1 })), /awaiting admin approval/);
  assert.equal(writes.length, 0);
});

test('only final completion needs admin review; correction reopens reports and approval closes batch teaching only', async () => {
  reset(); delivered(); plan.status = 'Awaiting approval';
  await assert.rejects(() => service.reviewCompletion(input({ decision: 'approve', notes: 'Verified', revision: 3 })), /Only administrators/);
  await service.reviewCompletion(input({ decision: 'correction', notes: 'Clarify project guidance', revision: 3 }, admin));
  assert.equal(plan.status, 'Changes requested');
  assert.equal(batch.status, 'Active');
  await service.requestCompletion(input({ completion_date: '2026-03-15', notes: 'Clarification supplied', revision: 4 }));
  await service.reviewCompletion(input({ decision: 'approve', notes: 'Full syllabus verified', revision: 5 }, admin));
  assert.equal(plan.status, 'Completed');
  assert.equal(batch.status, 'Completed');
  assert.equal(writes.some(row => /^(UPDATE|INSERT INTO) (payments|enrolments|learning_tasks)\b/.test(row.sql)), false);
  await assert.rejects(() => service.requestCompletion(input({ completion_date: '2026-03-15', notes: 'Repeat', revision: 6 })), /read only/);
});

test('12 planned weeks finished in 10 weeks means 100 percent delivery and two weeks saved, not pending work', () => {
  reset();
  const row = service.deliveryMetrics({ planned_weeks: 12, planned_start: '2026-01-05', planned_end: '2026-03-29', completion_date: '2026-03-15', delivery_status: 'Completed', total_topics: 12, delivered_topics: 12 });
  assert.equal(row.reported_progress, 100);
  assert.equal(row.pending_topics, 0);
  assert.equal(row.actual_weeks, 10);
  assert.equal(row.time_saved_days, 14);
  assert.equal(row.completion_label, 'Completed early');
});

test('future reports, cross-batch topic IDs and stale report updates cannot change delivery', async () => {
  reset();
  const body = { week_number: 1, classes_count: 3, notes: 'Weekly update', topic_ids: [999], revision: 0 };
  await assert.rejects(() => service.submitReport(input(body)), /unavailable/);
  reports = [{ id: 9, week_number: 1, revision: 2 }];
  await assert.rejects(() => service.submitReport(input({ ...body, topic_ids: [] })), /record changed/);
  plan.planned_start = '2099-01-01';
  await assert.rejects(() => service.submitReport(input({ ...body, topic_ids: [], revision: 2 })), /week that has started/);
  assert.equal(writes.length, 0);
});

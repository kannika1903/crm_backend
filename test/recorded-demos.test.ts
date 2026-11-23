import assert from 'node:assert/strict';
import { after, test } from 'node:test';

process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
const { db } = await import('../src/database/db.js');
const { listRecordedDemos, createRecordedDemo } = await import('../src/modules/recorded-demos/recorded-demos.service.js');
const { allowed } = await import('../src/middleware/access.js');
const counsellor = { id: 2, role: 'counsellor', access_profile: 'counsellor', email: 'sales@example.test' };
const trainer = { id: 4, role: 'counsellor', access_profile: 'trainer', email: 'trainer@example.test' };
const student = { id: 3, role: 'student', access_profile: 'student', email: 'student@example.test' };
after(async () => { await db.disconnect(); });

test('recorded demos are available only to sales roles that can manage them', () => {
  for (const member of [
    { role: 'admin', access_profile: 'administrator' },
    { role: 'admin', access_profile: 'sales_manager' },
    { role: 'counsellor', access_profile: 'counsellor' },
  ]) {
    assert.equal(allowed(member, 'recorded_demos'), true);
    assert.equal(allowed(member, 'recorded_demos', true), true);
  }
  for (const member of [
    { role: 'counsellor', access_profile: 'marketing' },
    { role: 'counsellor', access_profile: 'trainer' },
    { role: 'student', access_profile: 'student' },
  ]) {
    assert.equal(allowed(member, 'recorded_demos'), false);
  }
});

test('only sales staff can access recorded demo sharing', async () => {
  for (const user of [trainer, student]) {
    await assert.rejects(listRecordedDemos(user), { status: 403 });
    await assert.rejects(createRecordedDemo({ user, body: {} }), { status: 403 });
  }
});

test('recording links must be HTTPS and cannot embed credentials', async () => {
  for (const recording_url of [
    'http://video.example.test/recording',
    'javascript:alert(1)',
    'https://user:password@video.example.test/recording',
  ]) {
    await assert.rejects(createRecordedDemo({
      user: counsellor,
      body: { lead_id: 1, recording_title: 'Course overview', recording_url },
    }), { status: 400 });
  }
});

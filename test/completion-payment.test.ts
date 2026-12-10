import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
mock.method(PrismaClient.prototype, '$transaction', async (callback: (client: unknown) => Promise<unknown>) => callback({}));
const { db } = await import('../src/database/db.js');
const learning = await import('../src/modules/learning/learning.service.js');
const enrolments = await import('../src/modules/enrolments/enrolments.service.js');
const placements = await import('../src/modules/placements/placements.service.js');
const trainer = { id: 4, role: 'counsellor', access_profile: 'trainer' };
let paid = 30000, assigned = true;
const calls: Array<{sql:string;values:unknown[]}> = [];
const writes: string[] = [];
mock.method(db, 'get', async (sql: string, ...values: unknown[]) => {
    calls.push({sql,values});
    if (sql.startsWith('SELECT total_fee')) return { total_fee: 45000, paid };
    if (sql.includes('FROM enrolments e JOIN users s')) return assigned ? {id:7,trainer_id:4,student_id:80,progress:90} : undefined;
    if (sql.includes('FROM enrolments e JOIN courses')) return {id:7,trainer_id:4,student_id:80,progress:100,enrolment_status:'Active',placement:'Training',course:'Python'};
    if (sql.includes('FROM placement_profiles WHERE')) return {id:9,revision:2};
    return undefined;
});
mock.method(db, 'all', async (sql: string) => {writes.push(sql);return [{id:7}];});
mock.method(db, 'execute', async (sql: string) => {writes.push(sql);return {changes:1,id:9};});
after(async () => {mock.restoreAll();await db.disconnect();});
for (const [name,update] of [['learning',learning.updateStudentProgress],['enrolment',enrolments.updateEnrolment]] as const) {
    test(`${name}: reject unpaid 100%, allow 99%, and allow settled 100% under enrolment lock`,async()=>{
        paid=30000;assigned=true;writes.length=0;calls.length=0;
        const input=(progress:number)=>({user:trainer,params:{id:'7'},body:{progress}});
        await assert.rejects(()=>update(input(100)),/Full payment for this course/);
        assert.equal(writes.length,0);
        const feeIndex=calls.findIndex(c=>c.sql.startsWith('SELECT total_fee'));
        assert.ok(calls.slice(0,feeIndex).some(c=>c.sql.includes('FOR UPDATE OF e')));
        assert.deepEqual(calls[feeIndex]?.values,[7]);
        await update(input(99));
        assert.ok(writes.some(s=>s.startsWith('UPDATE enrolments')));
        paid=45000;writes.length=0;
        await update(input(100));
        assert.ok(writes.some(s=>s.startsWith('UPDATE enrolments')));
        assigned=false;writes.length=0;calls.length=0;
        await assert.rejects(()=>update(input(100)),/not found/);
        assert.equal(calls.some(c=>c.sql.startsWith('SELECT total_fee')),false);
        assert.equal(writes.length,0);
    });
}
test('historical 100% enrolment still needs fee clearance to confirm training; saving unconfirmed results is allowed',async()=>{
    paid=30000;writes.length=0;
    const input=(confirmed:string)=>({user:trainer,params:{id:'7'},body:{revision:2,project_status:'Approved',assessment_result:'Passed',assessment_score:85,training_notes:'Results checked',confirmed}});
    await assert.rejects(()=>placements.saveTraining(input('yes')),/Full payment for this course/);
    assert.equal(writes.length,0);
    await placements.saveTraining(input('no'));
    assert.ok(writes.some(s=>s.startsWith('UPDATE placement_profiles')));
    paid=45000;writes.length=0;
    await placements.saveTraining(input('yes'));
    assert.ok(writes.some(s=>s.startsWith('UPDATE placement_profiles')));
});

import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import type { Request, Response } from 'express';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
const { db } = await import('../src/database/db.js');
const { enrolLead } = await import('../src/modules/enrolments/enrolments.controller.js');
mock.method(db, 'get', async () => ({ id: 7, counsellor_id: 2, status: 'Interested' }));
const writes = mock.method(db, 'execute', async () => ({ changes: 1, id: 1 }));
after(async () => { mock.restoreAll(); await db.disconnect(); });

for (const role of ['admin', 'counsellor']) {
    test(`${role} cannot enrol directly through the legacy lead endpoint`, async () => {
        const req = { params: { id: '7' }, body: {}, user: { id: 2, role } } as unknown as Request;
        await assert.rejects(async () => enrolLead(req, {} as Response, () => {}),
            (error: { status: number; message: string }) => error.status === 409 && /Closed won/.test(error.message));
        assert.equal(writes.mock.callCount(), 0);
    });
}

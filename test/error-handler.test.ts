import assert from 'node:assert/strict';
import { test, mock, after } from 'node:test';
import { errorHandler } from '../src/middleware/error-handler.js';
import { HttpError } from '../src/shared/validation.js';

mock.method(console, 'error', () => {});
after(() => mock.restoreAll());

async function responseFor(error: unknown) {
    let status = 0;
    let body: Record<string, string> = {};
    const response = {
        status(value: number) { status = value; return this; },
        json(value: Record<string, string>) { body = value; return this; },
    };
    await errorHandler(error, {}, response, () => {});
    return { status, body };
}

test('missing database tables and columns explain that migrations are required', async () => {
    for (const error of [
        { code: 'P2010', meta: { code: '42P01' } },
        { code: 'P2010', meta: { code: '42703' } },
        { code: 'P2021' },
        { code: 'P2022' },
    ]) {
        const result = await responseFor(error);
        assert.equal(result.status, 503);
        assert.equal(result.body.code, 'DATABASE_SCHEMA_OUTDATED');
        assert.match(result.body.error!, /apply the backend database migrations/);
    }
});

test('database connection failures have a distinct, actionable message', async () => {
    for (const error of [
        { code: 'P1001' },
        { errorCode: 'P1002' },
        { name: 'PrismaClientInitializationError', message: "Can't reach database server at private-host" },
    ]) {
        const result = await responseFor(error);
        assert.equal(result.status, 503);
        assert.equal(result.body.code, 'DATABASE_UNAVAILABLE');
        assert.match(result.body.error!, /cannot connect/);
        assert.doesNotMatch(result.body.error!, /private-host/);
    }
});

test('validation errors retain the exact message provided by the service', async () => {
    const result = await responseFor(new HttpError(400, 'Due date cannot be before the assignment date.'));
    assert.equal(result.status, 400);
    assert.equal(result.body.error, 'Due date cannot be before the assignment date.');
});

test('unexpected errors are logged without exposing internal details', async () => {
    const result = await responseFor(new Error('Internal SQL and credentials'));
    assert.equal(result.status, 500);
    assert.equal(result.body.error, 'Unable to complete the request.');
});

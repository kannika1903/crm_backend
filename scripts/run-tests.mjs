import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { resolve } from 'node:path';

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) {
  throw new Error('Set TEST_DATABASE_URL to a dedicated PostgreSQL test database before running tests.');
}

const parsedTestUrl = new URL(testUrl);
const runtimeUrl = process.env.DATABASE_URL;
if (runtimeUrl) {
  const parsedRuntimeUrl = new URL(runtimeUrl);
  const sameDatabase = parsedTestUrl.hostname === parsedRuntimeUrl.hostname
    && parsedTestUrl.port === parsedRuntimeUrl.port
    && parsedTestUrl.pathname === parsedRuntimeUrl.pathname;
  if (sameDatabase) {
    throw new Error('TEST_DATABASE_URL must point to a different PostgreSQL database than DATABASE_URL.');
  }
}

const tests = ['crm.test.ts', 'website-leads.test.ts', 'learning.test.ts'];
for (const testFile of tests) {
  const schema = `crm_test_${randomUUID().replaceAll('-', '')}`;
  const createSchemaClient = new PrismaClient({ datasources: { db: { url: testUrl } } });
  try {
    await createSchemaClient.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  } finally {
    await createSchemaClient.$disconnect();
  }

  const isolatedUrl = new URL(testUrl);
  isolatedUrl.searchParams.set('schema', schema);
  const env = { ...process.env, DATABASE_URL: isolatedUrl.toString(), CRM_TEST_SCHEMA: schema };
  const migration = spawnSync(process.execPath, [
    resolve('node_modules/prisma/build/index.js'),
    'migrate',
    'deploy',
    '--schema',
    'prisma/schema.prisma',
  ], { cwd: process.cwd(), env, encoding: 'utf8', windowsHide: true });
  if (migration.status !== 0) {
    process.stderr.write(migration.stderr || migration.stdout);
    throw new Error(`Could not prepare isolated PostgreSQL test schema for ${testFile}.`);
  }

  const result = spawnSync(process.execPath, [
    '--import',
    'tsx',
    '--test',
    resolve('test', testFile),
  ], { cwd: process.cwd(), env, stdio: 'inherit', windowsHide: true });
  if (result.status !== 0) process.exitCode = result.status ?? 1;
}

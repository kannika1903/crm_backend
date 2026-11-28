import 'dotenv/config';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Prisma, PrismaClient } from '@prisma/client';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must point to the PostgreSQL CRM database.');

const prisma = new PrismaClient();
const transactionContext = new AsyncLocalStorage<Prisma.TransactionClient>();
const generatedIdTables = new Set([
  'delivery_topics', 'delivery_reports',
  'users', 'courses', 'batches', 'batch_attendance', 'course_transfers', 'placement_profiles', 'placement_notifications', 'placement_mock_interviews', 'placement_jobs', 'placement_applications', 'placement_application_events', 'leads', 'notes', 'enrolments', 'payments', 'audit',
  'crm_accounts', 'crm_contacts', 'crm_deals', 'crm_activities', 'crm_notes',
  'learning_tasks', 'learning_submissions', 'learning_files', 'learning_events', 'learning_task_files', 'recorded_demo_shares',
]);

function bindParameters(sql: string) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function normalizeRows(rows: Array<Record<string, any>>) {
  return rows.map(row => Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key, typeof value === 'bigint' ? Number(value) : value]),
  ));
}

async function execute(sql: string, params: unknown[] = []) {
  const client = transactionContext.getStore() ?? prisma;
  const statement = bindParameters(sql);
  const insert = /^\s*INSERT\s+INTO\s+([a-z_]+)/i.exec(sql);
  if (insert && generatedIdTables.has(insert[1]!.toLowerCase())) {
    const rows = await client.$queryRawUnsafe<Array<{ id: number | bigint }>>(
      `${statement} RETURNING id`,
      ...params,
    );
    return { changes: rows.length, id: Number(rows[0]?.id ?? 0) };
  }
  return { changes: await client.$executeRawUnsafe(statement, ...params), id: null };
}

export const db = {
  async all(sql: string, ...params: unknown[]) {
    const client = transactionContext.getStore() ?? prisma;
    const rows = await client.$queryRawUnsafe<Array<Record<string, any>>>(bindParameters(sql), ...params);
    return normalizeRows(rows);
  },
  async get(sql: string, ...params: unknown[]) {
    const rows = await this.all(sql, ...params);
    return rows[0];
  },
  execute(sql: string, ...params: unknown[]) {
    return execute(sql, params);
  },
  async disconnect() {
    await prisma.$disconnect();
  },
};

export async function transaction<T>(fn: () => T | Promise<T>): Promise<T> {
  return prisma.$transaction(async tx => transactionContext.run(tx, fn), {
    maxWait: 10000,
    timeout: 30000,
  });
}

export function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${scryptSync(password, salt, 64).toString('hex')}`;
}

export function verifyPassword(password: string, encoded: string) {
  const [saltHex, keyHex] = encoded.split(':');
  if (!saltHex || !keyHex) return false;
  const salt = Buffer.from(saltHex, 'hex'), expected = Buffer.from(keyHex, 'hex');
  if (salt.length !== 16 || expected.length !== 64) return false;
  const actual = scryptSync(password, salt, 64);
    if (timingSafeEqual(actual, expected)) return true;
    // Existing accounts used the hexadecimal salt text as the scrypt salt.
    // Keep those hashes valid; newly created/reset passwords use decoded bytes.
    const legacy = scryptSync(password, saltHex, 64);
    return timingSafeEqual(legacy, expected);
}

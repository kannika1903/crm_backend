import 'dotenv/config';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';
import { resolve } from 'node:path';

const tables = [
  'users', 'courses', 'user_profiles', 'leads', 'notes', 'enrolments',
  'payments', 'audit', 'crm_accounts', 'crm_contacts', 'crm_deals',
  'crm_conversions', 'crm_activities', 'crm_notes', 'crm_deal_enrolments',
  'website_assignment', 'website_submissions', 'learning_tasks',
  'learning_submissions', 'learning_files', 'learning_events', 'sessions',
];
const serialTables = [
  'users', 'courses', 'leads', 'notes', 'enrolments', 'payments', 'audit',
  'crm_accounts', 'crm_contacts', 'crm_deals', 'crm_activities', 'crm_notes',
  'learning_tasks', 'learning_submissions', 'learning_files', 'learning_events',
];
const sqlitePath = resolve(process.env.DATABASE_PATH || './data/crm.sqlite');

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL before migrating.');

const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
const prisma = new PrismaClient();

try {
  const sqliteTables = new Set(sqlite.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
  ).all().map(row => row.name));
  if (!sqliteTables.has('users')) throw new Error(`SQLite source has no users table: ${sqlitePath}`);

  await prisma.$transaction(async tx => {
    const existing = await tx.user.count();
    if (existing) throw new Error('PostgreSQL already contains users; refusing to merge or overwrite data.');
    for (const table of tables) {
      if (!sqliteTables.has(table)) continue;
      const rows = sqlite.prepare(`SELECT * FROM "${table}"`).all();
      for (const row of rows) {
        const columns = Object.keys(row);
        const names = columns.map(column => `"${column}"`).join(',');
        const values = columns.map((_, index) => `$${index + 1}`).join(',');
        await tx.$executeRawUnsafe(
          `INSERT INTO "${table}" (${names}) VALUES (${values})`,
          ...columns.map(column => row[column]),
        );
      }
      console.log(`Copied ${rows.length} rows from ${table}.`);
    }
    for (const table of serialTables) {
      await tx.$queryRawUnsafe(
        `SELECT setval(pg_get_serial_sequence('"${table}"', 'id'), COALESCE(MAX(id), 1), MAX(id) IS NOT NULL) FROM "${table}"`,
      );
    }
  }, { timeout: 120000 });
  console.log('SQLite records were copied to PostgreSQL. The SQLite source was not changed.');
} finally {
  sqlite.close();
  await prisma.$disconnect();
}

import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

async function checkDatabase() {
  let url;
  try {
    url = new URL(process.env.DATABASE_URL || '');
    if (!['postgresql:', 'postgres:'].includes(url.protocol)) throw new Error();
  } catch {
    console.error('Set DATABASE_URL in backend/.env to a valid PostgreSQL connection URI.');
    process.exitCode = 1;
    return;
  }
  if (/PROJECT_REF|ENCODED_PASSWORD|YOUR-PASSWORD|REGION/.test(url.href)) {
    console.error('Replace the example placeholders with your Supabase Session pooler connection details.');
    process.exitCode = 1;
    return;
  }
  const local = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname);
  console.log(`Database target: ${local ? 'local PostgreSQL' : url.hostname.endsWith('.supabase.com') || url.hostname.endsWith('.supabase.co') ? 'Supabase PostgreSQL' : 'remote PostgreSQL'}`);
  const prisma = new PrismaClient();
  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log('Database connection successful. No records were changed.');
  } catch (error) {
    console.error(`Database connection failed${error.code ? ` (${error.code})` : ''}. Check the database host, password, SSL settings and network access.`);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

await checkDatabase();

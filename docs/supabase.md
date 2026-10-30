# Supabase database setup

Supabase hosts PostgreSQL, so this backend keeps Prisma, SQL repositories, existing
CRM sign-in, and its role permissions. Supabase Auth and a frontend Supabase client
are not needed for this change.

1. Create a Supabase project and save its database password securely.
2. In the project's **Connect** dialog, select the **Session pooler** URI on port
   **5432**. Copy the real host and username exactly. Session mode supports IPv4
   and works with this persistent Node backend and Prisma migrations. Do not use
   the transaction pooler on port 6543 for these migration commands.
3. Replace `DATABASE_URL` in `backend/.env` with that URI, replacing the password
   placeholder with the URL-encoded database password. Add `schema=public` and
   `sslmode=require` query parameters (use `&` if a query already exists).

   ```dotenv
   DATABASE_URL="postgresql://postgres.PROJECT_REF:ENCODED_PASSWORD@aws-0-REGION.pooler.supabase.com:5432/postgres?schema=public&sslmode=require"
   ```

   This is a template, not a working connection string. Use your project's actual
   URI. The database password is different from a Supabase API key. Keep this
   value in the backend environment only; never put it in frontend code or Git.

4. For a new empty database, stop the running backend and run from `backend`:

   ```powershell
   npm run prisma:validate
   npm run prisma:generate
   npm run db:check
   npm run prisma:deploy
   npm run build
   npm start
   ```

   `db:check` verifies the connection with a read-only query and reports whether
   the configured target is local PostgreSQL or Supabase. It does not print the
   connection URI or password. Continue to migrations only after the check passes
   and you have confirmed this is the intended new database.

   Migrations create the CRM tables; they do not copy local users, passwords or
   records. Existing local data stays in the local database. If you need it on
   Supabase, plan a PostgreSQL data transfer before initializing or using the new
   database. Do not run a database reset against existing company data.

5. Configure the deployed backend with the same hosted `DATABASE_URL` using the
   host's environment settings. Deploying to Supabase alone does not host the
   Express backend or frontend.

The browser should continue using the Express API. Disable the Supabase Data API
if this project does not use it, so the CRM tables are not exposed through a
second API without the backend's role checks.

Keep `TEST_DATABASE_URL` pointed at a separate test database. Never use the live
Supabase database as the test database.

References: [Supabase Prisma guide](https://supabase.com/docs/guides/database/prisma),
[connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres).

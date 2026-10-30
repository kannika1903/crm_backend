# CRM backend API

## Project structure

The backend is one application organized by feature. Each feature keeps its HTTP
handling, business rules, and SQL separate:

```text
backend/
  prisma/                 Database schema and migrations
  src/
    config/               HTTP session configuration
    database/
      db.ts               PostgreSQL client and transaction context
      bootstrap.ts        First administrator creation
      seeds/              Demo seed commands
    middleware/           Authentication, access, roles, origin and error handling
    modules/
      auth/
      users/
      leads/
      crm/
      courses/
      enrolments/
      payments/
      learning/
      profile/
      audit/
      website-leads/
      workspace/          Combines data for the existing dashboard API
    shared/               Common validation, record checks and session parsing
    app.ts                Express configuration and router mounting
    server.ts             Server startup
  test/                   API integration tests
  scripts/                Test runner and migration utilities
```

For example, `src/modules/leads/` contains `leads.routes.ts`,
`leads.controller.ts`, `leads.service.ts`, and `leads.repository.ts`.
Routes define URLs and middleware; controllers translate HTTP requests and responses;
services apply business rules using plain input objects; repositories execute SQL.
Feature-specific validation and constants live beside the feature.

The dependency flow is routes → controller → service → repository → database.
Services own transaction boundaries, so repository calls and audit writes participate
in the same existing transaction context. The workspace service composes other feature
services without importing their routes or controllers.

The API URLs, database schema, and npm command names remain the same. Run commands
below from `backend/`; production starts `dist/server.js` after compilation.

## Running the API

For Supabase hosting, see [Supabase setup](docs/supabase.md).

The backend uses PostgreSQL through Prisma. Configure `DATABASE_URL` in `.env` before
running database commands. The application does not read or create a SQLite database.

```powershell
npm install
npm run prisma:generate
npm run prisma:deploy
npm run seed
npm run dev
```

The seed creates demonstration data only when the configured PostgreSQL database has no
users. It refuses production mode and never overwrites an existing database. Use
`npm run bootstrap` with `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in the
process environment to create the first non-demo administrator in an empty database.

API: http://localhost:4000. Health: http://localhost:4000/api/health. The API does not
serve the frontend; run `frontend` separately.

- `npm run build`: compile TypeScript into `dist`.
- `npm run lint`: run Oxlint correctness checks on `src`, `test`, and `scripts`. This works with the project's TypeScript 7 compiler and excludes generated output and browser data.
- `npm run lint:fix`: apply safe automatic lint fixes, then report remaining findings.
- `npm start`: run the compiled API.
- `npm run prisma:validate`: validate the Prisma schema.
- `npm run prisma:generate`: generate the Prisma client.
- `npm run prisma:deploy`: apply committed PostgreSQL migrations.
- `npm test`: run integration tests in isolated schemas on a dedicated PostgreSQL test database.
- `npm run test:smoke`: check HTTP routing, permissions, validation, and error responses with a mocked database; no PostgreSQL connection is needed.
- `npm run test:typecheck`: check TypeScript types in all test files without connecting to PostgreSQL.
- `npm run migrate:sqlite-to-postgres`: copy legacy SQLite data into an empty PostgreSQL database;
  this one-time utility reads the SQLite source without modifying it.

Tests require `TEST_DATABASE_URL` pointing to a database different from `DATABASE_URL`.
The test runner creates a uniquely named schema for each suite and applies migrations there;
it never resets or drops schemas or data.

 // @ts-nocheck
import { HttpError } from '../shared/validation.js';
export const errorHandler = async (error, _req, res, _next) => {
    if (error.type === 'entity.too.large') {
        res.status(413).json({ error: 'The submission is too large. Attach no more than 10 MB of files.' });
        return;
    }
    if (error instanceof HttpError) {
        res.status(error.status).json({ error: error.message });
        return;
    }
    // Prisma wraps raw PostgreSQL errors in P2010 and puts the SQLSTATE in meta.
    const databaseCode = error.meta?.code;
    if (['P2021', 'P2022'].includes(error.code) || ['42P01', '42703'].includes(databaseCode)) {
        console.error(error);
        res.status(503).json({
            error: 'The database schema is out of date. Ask an administrator to apply the backend database migrations, then try again.',
            code: 'DATABASE_SCHEMA_OUTDATED',
        });
        return;
    }
    if (['P1001', 'P1002', 'P1008', 'P1017'].includes(error.code || error.errorCode)
        || (error.name === 'PrismaClientInitializationError' && /can.t reach database|connection.*timed out/i.test(error.message))) {
        console.error(error);
        res.status(503).json({
            error: 'The CRM cannot connect to its database. Please try again shortly. If this continues, ask an administrator to check the database connection.',
            code: 'DATABASE_UNAVAILABLE',
        });
        return;
    }
    if (/UNIQUE constraint failed|duplicate key|23505/i.test(error.message)) {
        res.status(409).json({ error: 'This email or payment reference is already registered.' });
        return;
    }
    if (error instanceof SyntaxError) {
        res.status(400).json({ error: 'Invalid JSON request.' });
        return;
    }
    console.error(error);
    res.status(500).json({ error: 'Unable to complete the request.' });
};

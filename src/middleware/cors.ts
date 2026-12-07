import cors from 'cors';
import type { Request, RequestHandler } from 'express';

export function frontendOrigin(req: Request) {
    return (process.env.PUBLIC_ORIGIN || `${req.protocol}://${req.get('host')}`).trim().replace(/\/+$/, '');
}

// Run before JSON parsing/authentication so browser preflights need no session.
export const frontendCors: RequestHandler = (req, res, next) => {
    const origin = req.get('origin');
    const expected = frontendOrigin(req);
    if (origin && origin !== expected) {
        res.status(403).json({ error: 'Request origin not allowed.' });
        return;
    }
    cors({
        origin: origin === expected ? expected : false,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'X-CRM-Request'],
        exposedHeaders: ['Content-Disposition'],
        maxAge: 600,
    })(req, res, next);
};

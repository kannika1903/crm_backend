import type { RequestHandler } from 'express';
import { frontendOrigin } from './cors.js';
export const enforceOrigin: RequestHandler = async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
        const origin = req.get('origin');
        const expectedOrigin = frontendOrigin(req);
        if (req.get('x-crm-request') !== '1' || (origin && origin !== expectedOrigin)) {
            res.status(403).json({ error: 'Request origin not allowed.' });
            return;
        }
    }
    next();
};

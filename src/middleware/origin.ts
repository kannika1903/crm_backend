import type { RequestHandler } from 'express';
export const enforceOrigin: RequestHandler = async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
        const origin = req.get('origin');
        if (req.get('x-crm-request') !== '1' || (origin && origin !== `${req.protocol}://${req.get('host')}`)) {
            res.status(403).json({ error: 'Request origin not allowed.' });
            return;
        }
    }
    next();
};

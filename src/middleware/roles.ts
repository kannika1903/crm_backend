import type { RequestHandler } from 'express';
export const staff: RequestHandler = (req, res, next) => {
    if (req.user.role === 'student') {
        res.status(403).json({ error: 'Staff access required.' });
        return;
    }
    next();
};
export const admin: RequestHandler = (req, res, next) => {
    if (req.user.role !== 'admin') {
        res.status(403).json({ error: 'Administrator access required.' });
        return;
    }
    next();
};

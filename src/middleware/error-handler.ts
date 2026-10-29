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

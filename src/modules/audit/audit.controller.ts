import type { RequestHandler } from 'express';
import * as service from './audit.service.js';

export const listEvents: RequestHandler = async (req, res) => {
    res.status(200).json(await service.listEvents({ user: req.user, query: req.query }));
};

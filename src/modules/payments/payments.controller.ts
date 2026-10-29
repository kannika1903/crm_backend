import type { RequestHandler } from 'express';
import * as service from './payments.service.js';

export const recordPayment: RequestHandler = async (req, res) => {
    res.status(201).json(await service.recordPayment({ user: req.user, body: req.body }));
};

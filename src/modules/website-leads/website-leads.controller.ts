import type { RequestHandler } from 'express';
import * as service from './website-leads.service.js';

export const submitEnquiry: RequestHandler = async (req, res) => {
    const result = await service.submitEnquiry({ body: req.body, authorization: req.get('authorization'), origin: req.get('origin'), isJson: req.is('application/json') });
    res.status(result.replay || result.duplicate ? 200 : 201).json(result);
};

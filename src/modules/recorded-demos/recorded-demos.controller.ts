import type { RequestHandler } from 'express';
import * as service from './recorded-demos.service.js';
export const list: RequestHandler = async (req, res) => { res.json(await service.listRecordedDemos(req.user, req.query.lead_id)); };
export const create: RequestHandler = async (req, res) => { res.status(201).json(await service.createRecordedDemo({ user: req.user, body: req.body })); };
export const markSent: RequestHandler = async (req, res) => { res.json(await service.markRecordedDemoSent({ user: req.user, params: req.params, body: req.body })); };

import type { RequestHandler } from 'express';
import * as service from './placements.service.js';
export const list: RequestHandler = async (req, res) => { res.json({ rows: await service.listProfiles(req.user) }); };
export const notifications: RequestHandler = async (req, res) => { res.json({ rows: await service.placementNotifications(req.user) }); };
export const readNotification: RequestHandler = async (req, res) => { res.json(await service.readNotification({ user: req.user, body: req.body })); };
export const get: RequestHandler = async (req, res) => { res.json(await service.getProfile({ user: req.user, params: req.params })); };
export const download: RequestHandler = async (req, res) => {
    const file = await service.downloadResume({ user: req.user, params: req.params });
    res.attachment(file.name).type('application/octet-stream').set('Cache-Control', 'private, no-store').set('X-Content-Type-Options', 'nosniff').send(file.content);
};
export const student: RequestHandler = async (req, res) => { res.json(await service.saveStudent({ user: req.user, params: req.params, body: req.body })); };
export const training: RequestHandler = async (req, res) => { res.json(await service.saveTraining({ user: req.user, params: req.params, body: req.body })); };
export const review: RequestHandler = async (req, res) => { res.json(await service.saveReview({ user: req.user, params: req.params, body: req.body })); };

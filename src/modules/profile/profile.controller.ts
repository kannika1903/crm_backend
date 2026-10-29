import type { RequestHandler } from 'express';
import * as service from './profile.service.js';

export const readProfile: RequestHandler = async (req, res) => {
    res.status(200).json(await service.readProfile({ user: req.user, body: req.body }));
};
export const updateProfile: RequestHandler = async (req, res) => {
    res.status(200).json(await service.updateProfile({ user: req.user, body: req.body }));
};

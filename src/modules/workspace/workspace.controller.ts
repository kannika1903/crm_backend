import type { RequestHandler } from 'express';
import * as service from './workspace.service.js';

export const getWorkspace: RequestHandler = async (req, res) => {
    res.status(200).json(await service.getWorkspace({ user: req.user }));
};

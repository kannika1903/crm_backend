import type { RequestHandler } from 'express';
import * as service from './users.service.js';

export const resetPassword: RequestHandler = async (req, res) => {
    res.status(200).json(await service.resetPassword({ user: req.user, body: req.body, params: req.params }));
};
export const createUser: RequestHandler = async (req, res) => {
    res.status(201).json(await service.createUser({ user: req.user, body: req.body, params: req.params }));
};
export const updateUser: RequestHandler = async (req, res) => {
    res.status(200).json(await service.updateUser({ user: req.user, body: req.body, params: req.params }));
};

import type { RequestHandler } from 'express';
import * as service from './learning.service.js';

export const getWorkspace: RequestHandler = async (req, res) => {
    res.status(200).json(await service.getWorkspace({ user: req.user, body: req.body, params: req.params }));
};
export const assignTrainer: RequestHandler = async (req, res) => {
    res.status(200).json(await service.assignTrainer({ user: req.user, body: req.body, params: req.params }));
};
export const createTask: RequestHandler = async (req, res) => {
    res.status(201).json(await service.createTask({ user: req.user, body: req.body, params: req.params }));
};
export const getTask: RequestHandler = async (req, res) => {
    res.status(200).json(await service.getTask({ user: req.user, body: req.body, params: req.params }));
};
export const startTask: RequestHandler = async (req, res) => {
    res.status(200).json(await service.startTask({ user: req.user, body: req.body, params: req.params }));
};
export const submitTask: RequestHandler = async (req, res) => {
    res.status(201).json(await service.submitTask({ user: req.user, body: req.body, params: req.params }));
};
export const reviewTask: RequestHandler = async (req, res) => {
    res.status(200).json(await service.reviewTask({ user: req.user, body: req.body, params: req.params }));
};
export const cancelTask: RequestHandler = async (req, res) => {
    res.status(200).json(await service.cancelTask({ user: req.user, body: req.body, params: req.params }));
};
export const downloadFile: RequestHandler = async (req, res) => {
    const file = await service.downloadFile({ user: req.user, body: req.body, params: req.params });
    res.attachment(file.name).type('application/octet-stream').set('X-Content-Type-Options', 'nosniff').send(file.content);
};

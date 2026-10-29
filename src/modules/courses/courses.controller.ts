import type { RequestHandler } from 'express';
import * as service from './courses.service.js';

export const createCourse: RequestHandler = async (req, res) => {
    res.status(201).json(await service.createCourse({ user: req.user, body: req.body, params: req.params }));
};
export const updateCourse: RequestHandler = async (req, res) => {
    res.status(200).json(await service.updateCourse({ user: req.user, body: req.body, params: req.params }));
};

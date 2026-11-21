import type { RequestHandler } from 'express';
import * as service from './enrolments.service.js';
import { transferCourse as transfer } from './transfers.service.js';
export const transferCourse: RequestHandler = async (req, res) => {
    res.status(201).json(await transfer({ user: req.user, body: req.body, params: req.params }));
};

export const enrolLead: RequestHandler = async (req, res) => {
    res.status(201).json(await service.enrolLead({ user: req.user, body: req.body, params: req.params }));
};
export const updateEnrolment: RequestHandler = async (req, res) => {
    res.status(200).json(await service.updateEnrolment({ user: req.user, body: req.body, params: req.params }));
};

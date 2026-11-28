import type { RequestHandler } from 'express';
import * as service from './enrolments.service.js';
import { transferCourse as transfer } from './transfers.service.js';
import { ownedLead } from '../../shared/records.service.js';
import { fail } from '../../shared/validation.js';
export const transferCourse: RequestHandler = async (req, res) => {
    res.status(201).json(await transfer({ user: req.user, body: req.body, params: req.params }));
};

// Keep the legacy URL to give older clients a useful error without creating records.
export const enrolLead: RequestHandler = async (req, _res) => {
    await ownedLead({ user: req.user, params: req.params });
    fail(409, 'Convert this lead into a deal, mark the deal Closed won, then enrol the student from that deal.');
};
export const updateEnrolment: RequestHandler = async (req, res) => {
    res.status(200).json(await service.updateEnrolment({ user: req.user, body: req.body, params: req.params }));
};

import type { RequestHandler } from 'express';
import * as service from './crm.service.js';

export const getWorkspace: RequestHandler = async (req, res) => {
    res.status(200).json(await service.getWorkspace({ user: req.user, body: req.body, params: req.params }));
};
export const getRecord: RequestHandler = async (req, res) => {
    res.status(200).json(await service.getRecord({ user: req.user, body: req.body, params: req.params }));
};
export const addNote: RequestHandler = async (req, res) => {
    res.status(201).json(await service.addNote({ user: req.user, body: req.body, params: req.params }));
};
export const getConversion: RequestHandler = async (req, res) => {
    res.status(200).json(await service.getConversion({ user: req.user, body: req.body, params: req.params }));
};
export const convertLead: RequestHandler = async (req, res) => {
    res.status(201).json(await service.convertLead({ user: req.user, body: req.body, params: req.params }));
};
export const bulkUpdateLeads: RequestHandler = async (req, res) => {
    res.status(200).json(await service.bulkUpdateLeads({ user: req.user, body: req.body, params: req.params }));
};
export const createRecord = (entity: string): RequestHandler => async (req, res) => {
    res.status(201).json(await service.createRecord({ user: req.user, body: req.body, params: req.params }, entity));
};
export const updateRecord = (entity: string): RequestHandler => async (req, res) => {
    res.status(200).json(await service.updateRecord({ user: req.user, body: req.body, params: req.params }, entity));
};
export const updateDealStage: RequestHandler = async (req, res) => {
    res.status(200).json(await service.updateDealStage({ user: req.user, body: req.body, params: req.params }));
};
export const getDealEnrolment: RequestHandler = async (req, res) => {
    res.status(200).json(await service.getDealEnrolment({ user: req.user, body: req.body, params: req.params }));
};
export const enrolDeal: RequestHandler = async (req, res) => {
    res.status(201).json(await service.enrolDeal({ user: req.user, body: req.body, params: req.params }));
};
export const exportRecords: RequestHandler = async (req, res) => {
    res.status(200).json(await service.exportRecords({ user: req.user, body: req.body, params: req.params }));
};
export const createActivity: RequestHandler = async (req, res) => {
    res.status(201).json(await service.createActivity({ user: req.user, body: req.body, params: req.params }));
};
export const updateActivity: RequestHandler = async (req, res) => {
    res.status(200).json(await service.updateActivity({ user: req.user, body: req.body, params: req.params }));
};

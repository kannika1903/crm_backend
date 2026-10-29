import type { RequestHandler } from 'express';
import * as service from './leads.service.js';

export const createLead: RequestHandler = async (req, res) => {
    res.status(201).json(await service.createLead({ user: req.user, body: req.body }));
};
export const updateLead: RequestHandler = async (req, res) => {
    res.status(200).json(await service.updateLead({ user: req.user, body: req.body, params: req.params }));
};
export const listNotes: RequestHandler = async (req, res) => {
    res.status(200).json(await service.listNotes({ user: req.user, params: req.params }));
};
export const addNote: RequestHandler = async (req, res) => {
    res.status(201).json(await service.addNote({ user: req.user, body: req.body, params: req.params }));
};

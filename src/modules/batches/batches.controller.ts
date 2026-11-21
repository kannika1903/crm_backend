import type { RequestHandler } from 'express';
import * as service from './batches.service.js';
import * as attendance from './attendance.service.js';

export const getAttendance: RequestHandler = async (req, res) => { res.json(await attendance.getAttendance({ user: req.user, params: req.params, query: req.query })); };
export const saveAttendance: RequestHandler = async (req, res) => { res.json(await attendance.saveAttendance({ user: req.user, params: req.params, body: req.body })); };

export const list: RequestHandler = async (req, res) => { res.json({ rows: await service.workspaceBatches(req.user) }); };
export const get: RequestHandler = async (req, res) => { res.json(await service.getBatch({ user: req.user, params: req.params })); };
export const create: RequestHandler = async (req, res) => { res.status(201).json(await service.saveBatch({ user: req.user, params: req.params, body: req.body })); };
export const update: RequestHandler = async (req, res) => { res.json(await service.saveBatch({ user: req.user, params: req.params, body: req.body })); };
export const addStudent: RequestHandler = async (req, res) => { res.json(await service.addStudent({ user: req.user, params: req.params, body: req.body })); };

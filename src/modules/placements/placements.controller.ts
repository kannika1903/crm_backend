import type { RequestHandler } from 'express';
import * as service from './placements.service.js';
export const list: RequestHandler = async (req, res) => { res.json({ rows: await service.listProfiles(req.user) }); };
export const notifications: RequestHandler = async (req, res) => { res.json({ rows: await service.placementNotifications(req.user) }); };
export const readNotification: RequestHandler = async (req, res) => { res.json(await service.readNotification({ user: req.user, body: req.body })); };
export const get: RequestHandler = async (req, res) => { res.json(await service.getProfile({ user: req.user, params: req.params })); };
export const download: RequestHandler = async (req, res) => {
    const file = await service.downloadResume({ user: req.user, params: req.params });
    res.attachment(file.name).type('application/octet-stream').set('Cache-Control', 'private, no-store').set('X-Content-Type-Options', 'nosniff').send(file.content);
};
export const student: RequestHandler = async (req, res) => { res.json(await service.saveStudent({ user: req.user, params: req.params, body: req.body })); };
export const training: RequestHandler = async (req, res) => { res.json(await service.saveTraining({ user: req.user, params: req.params, body: req.body })); };
export const review: RequestHandler = async (req, res) => { res.json(await service.saveReview({ user: req.user, params: req.params, body: req.body })); };

import * as mocks from './mock-interviews.service.js';
export const interviewers: RequestHandler = async (req, res) => { res.json({ rows: await mocks.interviewers(req.user) }); };
export const schedule: RequestHandler = async (req, res) => { res.status(201).json(await mocks.scheduleInterview({ user: req.user, params: req.params, body: req.body })); };

export const outcome: RequestHandler = async (req, res) => { res.json(await mocks.saveOutcome({ user: req.user, params: req.params, body: req.body })); };

import * as jobs from './placement-jobs.service.js';
export const jobsList: RequestHandler = async (req,res) => { res.json({ rows: await jobs.listJobs(req.user) }); };
export const jobSave: RequestHandler = async (req,res) => { res.json(await jobs.saveJob({user:req.user,params:req.params,body:req.body})); };
export const candidatesList: RequestHandler = async (req,res) => { res.json({ rows: await jobs.candidates(req.user) }); };
export const applicationsList: RequestHandler = async (req,res) => { res.json({ rows: await jobs.listApplications(req.user) }); };
export const applicationGet: RequestHandler = async (req,res) => { res.json(await jobs.applicationHistory({user:req.user,params:req.params})); };
export const applicationCreate: RequestHandler = async (req,res) => { res.status(201).json(await jobs.createApplication({user:req.user,body:req.body})); };
export const applicationUpdate: RequestHandler = async (req,res) => { res.json(await jobs.updateApplication({user:req.user,params:req.params,body:req.body})); };

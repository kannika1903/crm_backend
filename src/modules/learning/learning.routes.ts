// @ts-nocheck
import { Router } from 'express';

import * as controller from './learning.controller.js';
import { LearningError } from './learning.validation.js';
const router = Router();
router.get('/', controller.getWorkspace);
router.patch('/enrolments/:id/trainer', controller.assignTrainer);
router.post('/tasks', controller.createTask);
router.get('/tasks/:id', controller.getTask);
router.post('/tasks/:id/start', controller.startTask);
router.post('/tasks/:id/submissions', controller.submitTask);
router.post('/tasks/:id/review', controller.reviewTask);
router.post('/tasks/:id/cancel', controller.cancelTask);
router.get('/files/:id', controller.downloadFile);
router.use(async (error, _req, res, next) => { if (error instanceof LearningError) {
    res.status(error.status).json({ error: error.message });
    return;
} next(error); });
export default router;

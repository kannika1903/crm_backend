// @ts-nocheck
import { Router } from 'express';

import * as controller from './learning.controller.js';
import { LearningError } from './learning.validation.js';
import {canUseMessages} from './learning.permissions.js';
const router = Router();
router.get('/', controller.getWorkspace);
router.use(['/messages','/notifications','/message-files'],(req,res,next)=>{
    if(!canUseMessages(req.user)){res.status(403).json({error:'Messaging is available only to trainers and students.'});return;}
    next();
});
router.get('/notifications',controller.messageNotifications);
router.post('/notifications/read',controller.markNotification);
router.get('/messages',controller.messageList);
router.post('/messages/:id/replies',controller.replyToMessage);
router.post('/messages/:id/notifications/read',controller.clearReplyNotifications);
router.get('/messages/:id',controller.getMessage);
router.post('/messages/:id/acknowledge',controller.acknowledgeMessage);
router.post('/messages', controller.sendMessage);
router.post('/messages/:id/read', controller.readMessage);
router.get('/message-files/:id', controller.downloadMessageFile);
router.patch('/enrolments/:id/trainer', controller.assignTrainer);
router.patch('/enrolments/:id/progress',controller.updateStudentProgress);
router.post('/tasks', controller.createTask);
router.get('/tasks/:id', controller.getTask);
router.post('/tasks/:id/start', controller.startTask);
router.post('/tasks/:id/submissions', controller.submitTask);
router.post('/tasks/:id/review', controller.reviewTask);
router.post('/tasks/:id/cancel', controller.cancelTask);
router.get('/files/:id', controller.downloadFile);
router.get('/task-files/:id', controller.downloadTaskFile);
router.use(async (error, _req, res, next) => { if (error instanceof LearningError) {
    res.status(error.status).json({ error: error.message });
    return;
} next(error); });
export default router;

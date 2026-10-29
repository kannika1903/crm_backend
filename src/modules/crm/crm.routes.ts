// @ts-nocheck
import { Router } from 'express';

import * as controller from './crm.controller.js';
import { CrmError } from './crm.validation.js';
const router = Router();
router.use(async (req, res, next) => { if (req.user.role === 'student') {
    res.status(403).json({ error: 'Staff access required.' });
    return;
} if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && (!req.body || typeof req.body !== 'object' || Array.isArray(req.body))) {
    res.status(400).json({ error: 'Submit a JSON object.' });
    return;
} next(); });
router.get('/workspace', controller.getWorkspace);
router.get('/records/:entity/:id', controller.getRecord);
router.post('/records/:entity/:id/notes', controller.addNote);
router.get('/leads/:id/conversion', controller.getConversion);
router.post('/leads/:id/convert', controller.convertLead);
router.post('/leads/bulk', controller.bulkUpdateLeads);
for (const entity of ['account', 'contact', 'deal']) { router.post('/' + entity + 's', controller.createRecord(entity)); }
for (const entity of ['account', 'contact', 'deal']) { router.patch('/' + entity + 's/:id', controller.updateRecord(entity)); }
router.patch('/deals/:id/stage', controller.updateDealStage);
router.get('/deals/:id/enrolment', controller.getDealEnrolment);
router.post('/deals/:id/enrol', controller.enrolDeal);
router.post('/exports', controller.exportRecords);
router.post('/activities', controller.createActivity);
router.patch('/activities/:id', controller.updateActivity);
router.use(async (error, _req, res, next) => {
    if (error instanceof CrmError) {
        res.status(error.status).json({ error: error.message });
        return;
    }
    if (/UNIQUE constraint failed|duplicate key|23505/i.test(error.message)) {
        res.status(409).json({ error: 'A record with this email or company name already exists, or the lead was already converted.' });
        return;
    }
    next(error);
});
export default router;

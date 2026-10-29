// @ts-nocheck
import { Router } from 'express';

import * as controller from './website-leads.controller.js';
import { IntakeError } from './website-leads.validation.js';
const router = Router();
router.post('/', controller.submitEnquiry);
router.use(async (error, _req, res, next) => {
    if (error instanceof IntakeError) {
        res.status(error.status).json({ error: error.message });
        return;
    }
    next(error);
});
export default router;

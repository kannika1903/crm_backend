// @ts-nocheck
import { Router } from 'express';
import { admin, staff } from '../../middleware/roles.js';
import * as controller from './enrolments.controller.js';
const router = Router();
router.post('/leads/:id/enrol', staff, controller.enrolLead);
router.patch('/enrolments/:id', admin, controller.updateEnrolment);
export default router;

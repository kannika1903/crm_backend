// @ts-nocheck
import { Router } from 'express';
import { staff } from '../../middleware/roles.js';
import * as controller from './enrolments.controller.js';
const router = Router();
router.post('/enrolments/:id/transfer', controller.transferCourse);
router.post('/leads/:id/enrol', staff, controller.enrolLead);
router.patch('/enrolments/:id', staff, controller.updateEnrolment);
export default router;

// @ts-nocheck
import { Router } from 'express';
import { admin } from '../../middleware/roles.js';
import * as controller from './payments.controller.js';
const router = Router();
router.post('/payments', admin, controller.recordPayment);
export default router;

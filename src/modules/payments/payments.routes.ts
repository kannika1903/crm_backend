// @ts-nocheck
import { Router } from 'express';
import { staff } from '../../middleware/roles.js';
import * as controller from './payments.controller.js';
const router = Router();
router.post('/payments', staff, controller.recordPayment);
export default router;

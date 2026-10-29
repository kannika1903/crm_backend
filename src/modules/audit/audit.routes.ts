// @ts-nocheck
import { Router } from 'express';

import * as controller from './audit.controller.js';
const router = Router();
router.get('/', controller.listEvents);
export default router;

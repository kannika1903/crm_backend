// @ts-nocheck
import { Router } from 'express';

import * as controller from './auth.controller.js';
const router = Router();
router.get('/me', controller.me);
router.post('/logout', controller.logout);
router.post('/password', controller.password);
export default router;

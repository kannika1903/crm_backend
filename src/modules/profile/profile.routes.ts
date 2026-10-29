// @ts-nocheck
import { Router } from 'express';

import * as controller from './profile.controller.js';
const router = Router();
router.get('/', controller.readProfile);
router.patch('/', controller.updateProfile);
export default router;

// @ts-nocheck
import { Router } from 'express';

import * as controller from './workspace.controller.js';
const router = Router();
router.get('/workspace', controller.getWorkspace);
export default router;

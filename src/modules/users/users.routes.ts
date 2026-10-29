// @ts-nocheck
import { Router } from 'express';
import { admin } from '../../middleware/roles.js';
import * as controller from './users.controller.js';
const router = Router();
router.post('/users/:id/password', admin, controller.resetPassword);
router.post('/users', admin, controller.createUser);
router.patch('/users/:id', admin, controller.updateUser);
export default router;

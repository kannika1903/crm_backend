// @ts-nocheck
import { Router } from 'express';
import { admin } from '../../middleware/roles.js';
import * as controller from './courses.controller.js';
const router = Router();
router.post('/courses', admin, controller.createCourse);
router.patch('/courses/:id', admin, controller.updateCourse);
export default router;

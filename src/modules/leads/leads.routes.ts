// @ts-nocheck
import { Router } from 'express';
import { staff } from '../../middleware/roles.js';
import * as controller from './leads.controller.js';
const router = Router();
router.post('/leads', staff, controller.createLead);
router.patch('/leads/:id', staff, controller.updateLead);
router.get('/leads/:id/notes', staff, controller.listNotes);
router.post('/leads/:id/notes', staff, controller.addNote);
export default router;

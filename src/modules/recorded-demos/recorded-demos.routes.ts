import { Router } from 'express';
import * as controller from './recorded-demos.controller.js';

const router = Router();
router.get('/', controller.list);
router.post('/', controller.create);
router.post('/:id/sent', controller.markSent);
export default router;

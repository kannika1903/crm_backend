import type { RequestHandler } from 'express';
import { sessionUser } from '../modules/auth/auth.service.js';
import { accessFor } from './access.js';
import { sessionToken } from '../shared/session.js';
export const authenticate: RequestHandler = async (req, res, next) => {
 const user = await sessionUser(sessionToken(req));
 if (!user) { res.status(401).json({ error: 'Please sign in to continue.' }); return; }
 if (!accessFor(user)) { res.status(403).json({ error: 'No valid access profile is assigned. Contact your administrator.' }); return; }
 req.user = user;
 next();
};

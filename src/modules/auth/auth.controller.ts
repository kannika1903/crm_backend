import type { RequestHandler } from 'express';
import * as service from './auth.service.js';
import { sessionToken } from '../../shared/session.js';
import { cookieOptions } from '../../config/session.js';
export const login: RequestHandler = async (req, res) => {
    const result = await service.login({ user: req.user, body: req.body, ip: req.ip, token: sessionToken(req) });
    res.cookie('crm_session', result.token, { ...cookieOptions, maxAge: 8 * 3600000 }).json(result.user);
};
export const me: RequestHandler = async (req, res) => {
    res.status(200).json(await service.me({ user: req.user, body: req.body, ip: req.ip, token: sessionToken(req) }));
};
export const logout: RequestHandler = async (req, res) => {
    const result = await service.logout({ user: req.user, body: req.body, ip: req.ip, token: sessionToken(req) });
    res.clearCookie('crm_session', cookieOptions).json(result);
};
export const password: RequestHandler = async (req, res) => {
    res.status(200).json(await service.password({ user: req.user, body: req.body, ip: req.ip, token: sessionToken(req) }));
};

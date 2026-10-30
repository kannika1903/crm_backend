// @ts-nocheck
import * as repository from './auth.repository.js';
import { randomBytes, createHash } from 'node:crypto';
import { verifyPassword, transaction } from '../../database/db.js';

import { accessFor, accessView } from '../../middleware/access.js';

import { fail, str, email } from '../../shared/validation.js';

import { recordAudit as audit } from '../audit/audit.service.js';
import { HttpError } from '../../shared/validation.js';
export const tokenHash = (token) => createHash('sha256').update(token).digest('hex');
const attempts = new Map();
export async function login(input) {
    const key = input.ip || 'unknown';
    const now = Date.now();
    for (const [ip, entry] of attempts)
        if (entry.until < now)
            attempts.delete(ip);
    const attempt = attempts.get(key);
    if (attempt && attempt.count >= 10)
        fail(429, 'Too many attempts. Try again in 15 minutes.');
    const address = email(input.body.email);
    const password = str(input.body.password, 'Password', 200);
    const user = (await repository.findActiveUserByEmail(address));
    if (!user || !verifyPassword(password, user.password)) {
        attempts.set(key, { count: (attempt?.count || 0) + 1, until: attempt?.until || now + 900000 });
        await audit(null, 'Sign-in failed', 'session', 0, { outcome: 'failure', label: 'Invalid credentials or inactive account' });
        fail(401, 'Email or password is incorrect.');
    }
    if (!accessFor(user))
        fail(403, 'No valid access profile is assigned. Contact your administrator.');
    attempts.delete(key);
    (await repository.deleteExpiredSessions(now));
    const token = randomBytes(32).toString('hex');
    await transaction(async () => {
        (await repository.insertSession(tokenHash(token), user.id, now + 8 * 3600000));
        await audit(user, 'Signed in', 'session', user.id, { label: user.name });
    });
    return { token, user: { id: user.id, name: user.name, email: user.email, role: user.role, access: accessView(user) } };
}
export async function me(input) { return input.user; }
export async function logout(input) {
    const token = input.token;
    await transaction(async () => {
        if (token)
            (await repository.deleteSession(tokenHash(token)));
        await audit(input.user, 'Signed out', 'session', input.user.id, { label: input.user.name });
    });
    return { ok: true };
}
export async function password(_input) {
    throw new HttpError(403, 'Self-service password changes are disabled. Contact another administrator to reset your password.');
}
export async function sessionUser(token) {
 return token && await repository.findSessionUser(tokenHash(token), Date.now());
}

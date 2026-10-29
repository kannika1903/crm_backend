// @ts-nocheck
import * as repository from './users.repository.js';

import { hashPassword, verifyPassword, transaction } from '../../database/db.js';

import { ACCESS_PROFILES } from '../../middleware/access.js';

import { fail, str, integer, choice, email } from '../../shared/validation.js';

import { recordAudit as audit } from '../audit/audit.service.js';

export async function resetPassword(input) {
    const id = integer(input.params.id, 'User');
    if (id === input.user.id)
        fail(403, 'You cannot reset your own password. Ask another administrator.');
    const target = (await repository.findPasswordResetTarget(id));
    if (!target)
        fail(404, 'Account not found.');
    const current = str(input.body.current, 'Your administrator password');
    const actor = (await repository.findAdministratorPassword(input.user.id));
    if (!verifyPassword(current, actor.password))
        fail(403, 'Your administrator password is incorrect.');
    const next = str(input.body.password, 'New password');
    if (next.length < 12)
        fail(400, 'Use a password of at least 12 characters.');
    if (next !== str(input.body.confirm, 'Password confirmation'))
        fail(400, 'New passwords do not match.');
    if (verifyPassword(next, target.password))
        fail(400, 'Choose a password different from the current account password.');
    await transaction(async () => {
        (await repository.updatePassword(hashPassword(next), id));
        (await repository.revokePasswordResetSessions(id));
        await audit(input.user, 'Password reset by administrator', 'user', id, { label: target.name });
    });
    return { ok: true };
}
export async function createUser(input) {
    const name = str(input.body.name, 'Name', 100), address = email(input.body.email), password = str(input.body.password, 'Password');
    const profileKey = input.body.access_profile === undefined ? (choice(input.body.role, ['admin', 'counsellor'], 'role') === 'admin' ? 'administrator' : 'counsellor') : choice(input.body.access_profile, Object.keys(ACCESS_PROFILES).filter(key => key !== 'student'), 'access profile');
    const profile = ACCESS_PROFILES[profileKey];
    const role = profile.role;
    if (password.length < 12)
        fail(400, 'Use a password of at least 12 characters.');
    await transaction(async () => { const result = (await repository.insertUser(name, address, hashPassword(password), role, profileKey)); await audit(input.user, 'Staff account created', 'user', Number(result.id)); });
    return { ok: true };
}
export async function updateUser(input) {
    const id = integer(input.params.id, 'User');
    if (id === input.user.id)
        fail(400, 'You cannot deactivate your own account.');
    if (typeof input.body.active !== 'boolean')
        fail(400, 'Active must be a boolean.');
    const user = (await repository.findUser(id));
    if (!user)
        fail(404, 'Account not found.');
    if (!input.body.active && (await repository.findActiveTrainerTask(id)))
        fail(409, 'Complete or cancel the trainer’s active learning tasks before deactivation.');
    if (!input.body.active && (await repository.findActiveLead(id)))
        fail(409, 'Reassign active leads before deactivating this counsellor.');
    await transaction(async () => {
        (await repository.updateActiveStatus(input.body.active ? 1 : 0, id));
        (await repository.revokeUserSessions(id));
        await audit(input.user, input.body.active ? 'Account activated' : 'Account deactivated', 'user', id, { before: user });
    });
    return { ok: true };
}

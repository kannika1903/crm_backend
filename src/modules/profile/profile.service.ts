// @ts-nocheck
import * as repository from './profile.repository.js';
import { transaction } from '../../database/db.js';
import { recordAudit } from '../audit/audit.service.js';
import { HttpError } from '../../shared/validation.js';
const limits = { name: 100, phone: 25, headline: 120, city: 100, country: 100, current_address: 500, permanent_address: 500, organization: 120, qualification: 150, skills: 300, bio: 1000, linkedin_url: 300 };
const columns = Object.keys(limits).filter(key => key !== 'name');
export async function getProfile(id) {
    const row = (await repository.findProfile(columns, Date.now(), id));
    return row;
}
export async function readProfile(input) { return await getProfile(input.user.id); }
export async function updateProfile(input) {
    const body = input.body;
    if (!body || Array.isArray(body) || typeof body !== 'object' || !Object.keys(body).length || Object.keys(body).some(key => !Object.hasOwn(limits, key))) {
        throw new HttpError(400, 'Submit only editable profile fields.');
        return;
    }
    const before = await getProfile(input.user.id), updated = { ...before };
    for (const [key, value] of Object.entries(body)) {
        if (typeof value !== 'string' || value.length > limits[key]) {
            throw new HttpError(400, `${key.replaceAll('_', ' ')} must be text of at most ${limits[key]} characters.`);
            return;
        }
        updated[key] = value.trim();
    }
    if (!updated.name) {
        throw new HttpError(400, 'Full name is required.');
        return;
    }
    const phone = String(updated.phone);
    if (phone && (!/^\+?[\d\s().-]{7,25}$/.test(phone) || phone.replace(/\D/g, '').length < 7 || phone.replace(/\D/g, '').length > 15)) {
        throw new HttpError(400, 'Enter a valid phone number with 7 to 15 digits.');
        return;
    }
    if (updated.linkedin_url) {
        try {
            const url = new URL(String(updated.linkedin_url));
            if (url.protocol !== 'https:' || !(url.hostname === 'linkedin.com' || url.hostname.endsWith('.linkedin.com')) || url.username || url.password)
                throw new Error();
            updated.linkedin_url = url.toString();
        }
        catch {
            throw new HttpError(400, 'Enter an HTTPS LinkedIn profile URL, or leave it blank.');
            return;
        }
    }
    await transaction(async () => {
        (await repository.updateName(String(updated.name), input.user.id));
        (await repository.upsertProfile(columns, input.user.id, ...columns.map(key => String(updated[key]))));
        // Keep private contact information and free-text biography out of audit exports.
        await recordAudit(input.user, 'Profile updated', 'user', input.user.id, { before: { name: before.name }, after: { name: updated.name }, label: String(updated.name) });
    });
    return await getProfile(input.user.id);
}

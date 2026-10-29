// @ts-nocheck
import { createHash } from 'node:crypto';
export class IntakeError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
export const fail = (status, message) => { throw new IntakeError(status, message); };
export const hash = (value) => createHash('sha256').update(value).digest();
export function text(value, label, max, optional = false) {
    if (optional && value === undefined)
        return '';
    if (typeof value !== 'string' || value.length > max || (!optional && !value.trim())) {
        return fail(400, `Invalid ${label} (maximum ${max} characters).`);
    }
    return value.trim();
}
export function pageUrl(value) {
    const raw = text(value, 'page URL', 1000);
    try {
        const url = new URL(raw);
        const origins = (process.env.WEBSITE_LEAD_ORIGINS || 'https://www.vellinfotech.com,https://vellinfotech.com')
            .split(',').map(origin => origin.trim());
        if (!origins.includes(url.origin) || url.username || url.password)
            throw new Error();
        // Do not retain arbitrary query strings that could contain personal data.
        return url.origin + url.pathname;
    }
    catch {
        return fail(400, 'Page URL must belong to a configured website origin.');
    }
}

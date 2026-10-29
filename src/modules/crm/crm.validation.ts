// @ts-nocheck
export class CrmError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
export const fail = (status, message) => { throw new CrmError(status, message); };
export function text(value, label, max = 200, optional = false) { if (value === undefined && optional)
    return ''; if (typeof value !== 'string' || value.length > max || (!optional && !value.trim()))
    fail(400, `Enter ${label} (maximum ${max} characters).`); return value.trim(); }
export function id(value, label = 'record') { const n = Number(value); if (!['string', 'number'].includes(typeof value) || !Number.isSafeInteger(n) || n < 1)
    fail(400, `Invalid ${label}.`); return n; }
export function amount(value) { const n = Number(value); if (!['string', 'number'].includes(typeof value) || String(value).trim() === '' || !Number.isSafeInteger(n) || n < 0 || n > 100000000)
    fail(400, 'Amount must be a whole rupee value between 0 and 100,000,000.'); return n; }
export function day(value) { const s = text(value, 'closing date', 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(Date.parse(s)) || new Date(s).toISOString().slice(0, 10) !== s)
    fail(400, 'Enter a valid closing date.'); return s; }
export function choice(value, values) { if (typeof value !== 'string' || !values.includes(value))
    fail(400, 'Select a valid status.'); return String(value); }
export function activityTime(value) { const local = text(value, 'activity time', 16); if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) || !Number.isFinite(Date.parse(local + '+05:30')) || new Date(Date.parse(local + '+05:30') + 19800000).toISOString().slice(0, 16) !== local)
    fail(400, 'Enter a valid activity date and time in IST.'); return new Date(local + '+05:30').toISOString(); }
export function email(value) { const s = text(value, 'email').toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
    fail(400, 'Enter a valid email.'); return s; }
export function phone(value) { const s = text(value, 'phone', 25, true); if (s && (!/^\+?[\d\s().-]{7,25}$/.test(s) || s.replace(/\D/g, '').length > 15))
    fail(400, 'Enter a valid phone number.'); return s; }
export function website(value) { const s = text(value, 'website', 300, true); if (s) {
    try {
        const u = new URL(s);
        if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password)
            throw Error();
    }
    catch {
        fail(400, 'Website must be an HTTP or HTTPS URL.');
    }
} return s; }

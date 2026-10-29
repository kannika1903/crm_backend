// @ts-nocheck
export class HttpError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
export function fail(status, message) { throw new HttpError(status, message); }
export function str(value, name, max = 200) {
    if (typeof value !== 'string' || !value.trim() || value.length > max)
        fail(400, `${name} is required (maximum ${max} characters).`);
    return value.trim();
}
export function integer(value, name, min = 1, max = 100000000) {
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < min || n > max)
        fail(400, `${name} must be between ${min} and ${max}.`);
    return n;
}
export function choice(value, values, name) {
    if (!values.includes(value))
        fail(400, `Invalid ${name}.`);
    return value;
}
export function email(value) {
    const s = str(value, 'Email').toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
        fail(400, 'Enter a valid email.');
    return s;
}
export function date(value, name) {
    const s = str(value, name, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(Date.parse(s)) || new Date(s).toISOString().slice(0, 10) !== s)
        fail(400, `Invalid ${name}.`);
    return s;
}

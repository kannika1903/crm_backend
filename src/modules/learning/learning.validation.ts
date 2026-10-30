// @ts-nocheck
export class LearningError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
export function fail(status, message) { throw new LearningError(status, message); }
export function id(value) { const n = Number(value); if (!['string', 'number'].includes(typeof value) || !Number.isSafeInteger(n) || n < 1)
    fail(400, 'Invalid record ID.'); return n; }
export function text(value, label, max, required = true) { if (typeof value !== 'string' || value.length > max || (required && !value.trim()))
    fail(400, `Enter ${label} (maximum ${max} characters).`); return value.trim(); }
export function day(value) { const s = text(value, 'a valid date', 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(Date.parse(s)) || new Date(s).toISOString().slice(0, 10) !== s)
    fail(400, 'Enter a valid calendar date.'); return s; }
export const MAX_BYTES = 10 * 1024 * 1024;
export function attachments(value, extensions = /[.](pdf|txt|md|csv|png|jpe?g|zip|docx|xlsx|pptx|py|js|ts|html|css|sql|ipynb)$/i) {
    if (value === undefined)
        return [];
    if (!Array.isArray(value) || value.length > 3)
        fail(400, 'Attach up to 3 files with a combined size of 10 MB.');
    let total = 0;
    return value.map(f => {
        if (!f || typeof f !== 'object')
            fail(400, 'Invalid attachment.');
        const name = text(f.name, 'a file name', 150);
        if (name.includes('/') || name.includes('\\') || [...name].some(character => character.charCodeAt(0) < 32) || !extensions.test(name))
            fail(400, 'Use a supported document, image, archive, or source-code file.');
        if (typeof f.data !== 'string' || f.data.length > Math.ceil(MAX_BYTES / 3) * 4 || f.data.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(f.data))
            fail(400, 'Invalid file content.');
        const content = Buffer.from(f.data, 'base64');
        if (content.toString('base64') !== f.data)
            fail(400, 'Invalid file content.');
        total += content.length;
        if (!content.length || total > MAX_BYTES)
            fail(400, 'Files must be nonempty and total no more than 10 MB.');
        return { name, content };
    });
}

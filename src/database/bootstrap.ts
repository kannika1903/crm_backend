// @ts-nocheck
import { db, hashPassword } from './db.js';
if ((await db.get('SELECT id FROM users LIMIT 1')))
    throw new Error('Bootstrap requires an empty database.');
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;
const name = process.env.ADMIN_NAME?.trim();
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length < 12 || !name) {
    throw new Error('Set ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD (at least 12 characters) in the process environment.');
}
(await db.execute("INSERT INTO users (name,email,password,role) VALUES (?,?,?,'admin')", name, email, hashPassword(password)));
console.log('Administrator created. Add staff through Team & access and courses through Course catalogue.');
await db.disconnect();

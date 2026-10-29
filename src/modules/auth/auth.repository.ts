import { db } from '../../database/db.js';

export function findActiveUserByEmail(...values: unknown[]) {
    return db.get('SELECT * FROM users WHERE lower(email)=lower(?) AND active=1', ...values);
}

export function deleteExpiredSessions(...values: unknown[]) {
    return db.execute('DELETE FROM sessions WHERE expires < ?', ...values);
}

export function insertSession(...values: unknown[]) {
    return db.execute('INSERT INTO sessions VALUES (?,?,?)', ...values);
}

export function deleteSession(...values: unknown[]) {
    return db.execute('DELETE FROM sessions WHERE token=?', ...values);
}

export function findSessionUser(...values: unknown[]) {
    return db.get('SELECT u.id,u.name,u.email,u.role,u.access_profile FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1', ...values);
}

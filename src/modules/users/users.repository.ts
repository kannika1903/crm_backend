import { db } from '../../database/db.js';

export function findPasswordResetTarget(...values: unknown[]) {
    return db.get('SELECT id,name,password FROM users WHERE id=?', ...values);
}

export function findAdministratorPassword(...values: unknown[]) {
    return db.get('SELECT password FROM users WHERE id=?', ...values);
}

export function updatePassword(...values: unknown[]) {
    return db.execute('UPDATE users SET password=? WHERE id=?', ...values);
}

export function revokePasswordResetSessions(...values: unknown[]) {
    return db.execute('DELETE FROM sessions WHERE user_id=?', ...values);
}

export function insertUser(...values: unknown[]) {
    return db.execute('INSERT INTO users (name,email,password,role,access_profile) VALUES (?,?,?,?,?)', ...values);
}

export function findUser(...values: unknown[]) {
    return db.get('SELECT * FROM users WHERE id=?', ...values);
}

export function findActiveTrainerTask(...values: unknown[]) {
    return db.get("SELECT id FROM learning_tasks WHERE trainer_id=? AND status NOT IN ('Completed','Cancelled') LIMIT 1", ...values);
}

export function findActiveLead(...values: unknown[]) {
    return db.get("SELECT id FROM leads WHERE counsellor_id=? AND status NOT IN ('Enrolled','Lost','Converted','Junk lead','Not interested') LIMIT 1", ...values);
}

export function updateActiveStatus(...values: unknown[]) {
    return db.execute('UPDATE users SET active=? WHERE id=?', ...values);
}

export function revokeUserSessions(...values: unknown[]) {
    return db.execute('DELETE FROM sessions WHERE user_id=?', ...values);
}

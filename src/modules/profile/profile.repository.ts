import { db } from '../../database/db.js';

export function findProfile(columns: string[], ...values: unknown[]) {
    return db.get(`SELECT u.id,u.name,u.email,u.role,u.active,
    COALESCE(p.phone,(SELECT l.phone FROM enrolments e JOIN leads l ON l.id=e.lead_id WHERE e.student_id=u.id ORDER BY e.id DESC LIMIT 1),'') phone,
    ${columns.filter(key => key !== 'phone').map(key => `COALESCE(p.${key},'') ${key}`).join(',')},p.updated_at,
    (SELECT COUNT(*) FROM sessions s WHERE s.user_id=u.id AND s.expires>?) active_sessions,
    (SELECT created_at FROM audit WHERE actor_id=u.id AND entity='session' AND action='Signed in' ORDER BY id DESC LIMIT 1) last_sign_in,
    (SELECT created_at FROM audit WHERE entity='user' AND entity_id=u.id AND action IN ('Password reset by administrator','Password changed') ORDER BY id DESC LIMIT 1) last_password_reset
    FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.id=?`, ...values);
}

export function updateName(...values: unknown[]) {
    return db.execute('UPDATE users SET name=? WHERE id=?', ...values);
}

export function upsertProfile(columns: string[], ...values: unknown[]) {
    return db.execute(`INSERT INTO user_profiles (user_id,${columns.join(',')}) VALUES (?,${columns.map(() => '?').join(',')})
      ON CONFLICT(user_id) DO UPDATE SET ${columns.map(key => `${key}=excluded.${key}`).join(',')},updated_at=CURRENT_TIMESTAMP::text`, ...values);
}

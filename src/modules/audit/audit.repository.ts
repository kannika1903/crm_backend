import { db } from '../../database/db.js';

// Keep access/security events stored, but omit them from business activity history.
export const businessEventCondition = "a.entity NOT IN ('session', 'audit')";

export function findAuditRecord(tables: any, entity: any, ...values: unknown[]) {
    return db.get(`SELECT * FROM ${tables[entity]} WHERE id=?`, ...values);
}

export function findEnrolmentLabel(...values: unknown[]) {
    return db.get(`SELECT u.name || ' · ' || c.name label
    FROM enrolments e JOIN users u ON u.id=e.student_id JOIN courses c ON c.id=e.course_id WHERE e.id=?`, ...values);
}

export function insertEvent(...values: unknown[]) {
    return db.execute(`INSERT INTO audit (actor_id,action,entity,entity_id,actor_name,actor_role,record_label,outcome,details)
    VALUES (?,?,?,?,?,?,?,?,?)`, ...values);
}

export function countEvents(where: any, ...values: unknown[]) {
    return db.get(`SELECT COUNT(*) total FROM audit a ${where}`, ...values);
}

export function listEvents(where: any, ...values: unknown[]) {
    return db.all(`SELECT a.* FROM audit a ${where} ORDER BY a.created_at DESC,a.id DESC LIMIT ? OFFSET ?`, ...values);
}

export function listActors(...values: unknown[]) {
    return db.all(`SELECT COALESCE(a.actor_id,0) id,MAX(a.actor_name) name FROM audit a WHERE ${businessEventCondition} GROUP BY a.actor_id ORDER BY name`, ...values);
}

import { db } from '../../database/db.js';

export function insertLead(columns: string[], ...values: unknown[]) {
    return db.execute(`INSERT INTO leads (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`, ...values);
}

export function updateLead(LEAD_METADATA_COLUMNS: string[], ...values: unknown[]) {
    return db.execute(`UPDATE leads SET status=?,follow_up=?,counsellor_id=?,name=?,email=?,phone=?,${LEAD_METADATA_COLUMNS.map(column => column + '=?').join(',')},course_id=?,source=?,mode=? WHERE id=?`, ...values);
}

export function reassignOpenActivities(...values: unknown[]) {
    return db.execute("UPDATE crm_activities SET owner_id=? WHERE entity='lead' AND entity_id=? AND owner_id=? AND status='Open'", ...values);
}

export function listNotes(...values: unknown[]) {
    return db.all('SELECT n.id,n.body,n.created_at,u.name FROM notes n JOIN users u ON u.id=n.author_id WHERE lead_id=? ORDER BY n.id DESC', ...values);
}

export function insertNote(...values: unknown[]) {
    return db.execute('INSERT INTO notes (lead_id,author_id,body) VALUES (?,?,?)', ...values);
}

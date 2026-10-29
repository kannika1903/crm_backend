import { db } from '../database/db.js';

export function findActiveCounsellor(...values: unknown[]) {
    return db.get("SELECT id FROM users WHERE id=? AND role IN ('admin','counsellor') AND active=1 AND access_profile IN ('','administrator','sales_manager','counsellor')", ...values);
}

export function findCourse(...values: unknown[]) {
    return db.get('SELECT id FROM courses WHERE id=?', ...values);
}

export function findLeadWithConversion(...values: unknown[]) {
    return db.get('SELECT l.*,x.created_at converted_at FROM leads l LEFT JOIN crm_conversions x ON x.lead_id=l.id WHERE l.id=?', ...values);
}

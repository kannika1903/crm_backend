import { db } from '../../database/db.js';

export function findSubmission(...values: unknown[]) {
    return db.get('SELECT * FROM website_submissions WHERE submission_id=?', ...values);
}

export function findCourseByName(...values: unknown[]) {
    return db.get('SELECT id,name FROM courses WHERE lower(name)=lower(?)', ...values);
}

export function findLeadByEmail(...values: unknown[]) {
    return db.get('SELECT * FROM leads WHERE lower(email)=lower(?)', ...values);
}

export function findContactByEmail(...values: unknown[]) {
    return db.get('SELECT id FROM crm_contacts WHERE lower(email)=lower(?)', ...values);
}

export function listExistingPhoneNumbers(...values: unknown[]) {
    return db.all('SELECT phone FROM leads UNION ALL SELECT phone FROM crm_contacts', ...values);
}

export function listCounsellors(...values: unknown[]) {
    return db.all("SELECT id FROM users WHERE active=1 AND role='counsellor' AND access_profile IN ('','counsellor') ORDER BY id", ...values);
}

export function findLastAssignment(...values: unknown[]) {
    return db.get('SELECT last_owner_id FROM website_assignment WHERE id=1', ...values);
}

export function findFallbackOwner(...values: unknown[]) {
    return db.get("SELECT id FROM users WHERE active=1 AND role='admin' AND access_profile IN ('','administrator','sales_manager') ORDER BY id LIMIT 1", ...values);
}

export function findActiveOwner(...values: unknown[]) {
    return db.get("SELECT id FROM users WHERE id=? AND active=1 AND role IN ('admin','counsellor')", ...values);
}

export function insertWebsiteLead(...values: unknown[]) {
    return db.execute(`INSERT INTO leads (name,email,phone,course_id,counsellor_id,source,mode,status,follow_up)
        VALUES (?,?,?,?,?,'Website',?,'Not contacted',?)`, ...values);
}

export function upsertLastAssignment(...values: unknown[]) {
    return db.execute('INSERT INTO website_assignment (id,last_owner_id) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET last_owner_id=excluded.last_owner_id', ...values);
}

export function findLeadConversion(...values: unknown[]) {
    return db.get('SELECT contact_id FROM crm_conversions WHERE lead_id=?', ...values);
}

export function insertEnquiryNote(...values: unknown[]) {
    return db.execute('INSERT INTO crm_notes (entity,entity_id,author_id,body) VALUES (?,?,?,?)', ...values);
}

export function insertFollowUp(...values: unknown[]) {
    return db.execute(`INSERT INTO crm_activities (type,subject,entity,entity_id,owner_id,due_at,status,priority,description)
      VALUES ('call','Follow up website enquiry',?,?,?,?,'Open','High',?)`, ...values);
}

export function insertSubmission(...values: unknown[]) {
    return db.execute('INSERT INTO website_submissions (submission_id,payload_hash,lead_id,activity_id,duplicate) VALUES (?,?,?,?,?)', ...values);
}

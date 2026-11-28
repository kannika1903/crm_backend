import { db } from '../../database/db.js';

export function findActiveOwner(...values: unknown[]) {
    return db.get("SELECT id FROM users WHERE id=? AND active=1 AND role IN ('admin','counsellor') AND access_profile IN ('','administrator','sales_manager','counsellor')", ...values);
}

export function findOwnedAccountRelation(...values: unknown[]) {
    return db.get('SELECT id FROM crm_contacts WHERE account_id=? AND owner_id=? UNION ALL SELECT id FROM crm_deals WHERE account_id=? AND owner_id=? LIMIT 1', ...values);
}

export function findRecord(table: any, ...values: unknown[]) {
    return db.get(`SELECT * FROM ${table} WHERE id=?`, ...values);
}
export function lockDeal(value: number) {
    return db.get('SELECT * FROM crm_deals WHERE id=? FOR UPDATE', value);
}

export function listOwners(...values: unknown[]) {
    return db.all("SELECT id,name,role FROM users WHERE active=1 AND role IN ('admin','counsellor') AND access_profile IN ('','administrator','sales_manager','counsellor') ORDER BY name", ...values);
}

export function listAccounts(all: any, ...values: unknown[]) {
    return db.all(`SELECT a.*,u.name owner FROM crm_accounts a JOIN users u ON u.id=a.owner_id ${all ? '' : 'WHERE a.owner_id=? OR EXISTS (SELECT 1 FROM crm_contacts c WHERE c.account_id=a.id AND c.owner_id=?) OR EXISTS (SELECT 1 FROM crm_deals d WHERE d.account_id=a.id AND d.owner_id=?)'} ORDER BY a.id DESC`, ...values);
}

export function listContacts(all: any, ...values: unknown[]) {
    return db.all(`SELECT c.*,u.name owner,a.name account FROM crm_contacts c JOIN users u ON u.id=c.owner_id LEFT JOIN crm_accounts a ON a.id=c.account_id ${all ? '' : 'WHERE c.owner_id=?'} ORDER BY c.id DESC`, ...values);
}

export function listDeals(all: any, ...values: unknown[]) {
    return db.all(`SELECT d.*,u.name owner,c.name contact,a.name account,
    (SELECT x.enrolment_id FROM crm_deal_enrolments x WHERE x.deal_id=d.id) enrolment_id
    FROM crm_deals d JOIN users u ON u.id=d.owner_id JOIN crm_contacts c ON c.id=d.contact_id LEFT JOIN crm_accounts a ON a.id=d.account_id ${all ? '' : 'WHERE d.owner_id=?'} ORDER BY d.id DESC`, ...values);
}

export function listActivities(all: any, ...values: unknown[]) {
    return db.all(`SELECT a.*,u.name owner FROM crm_activities a JOIN users u ON u.id=a.owner_id ${all ? '' : 'WHERE a.owner_id=?'} ORDER BY a.due_at,a.id DESC`, ...values);
}

export function updateRecord(tables: any, entity: any, columns: string[], ...values: unknown[]) {
    return db.execute(`UPDATE ${tables[entity]} SET ${columns.map(c => `${c}=?`).join(',')}${entity === 'deal' ? ',updated_at=CURRENT_TIMESTAMP::text' : ''} WHERE id=?`, ...values);
}

export function insertRecord(tables: any, entity: any, columns: string[], ...values: unknown[]) {
    return db.execute(`INSERT INTO ${tables[entity]} (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`, ...values);
}

export function listContactDeals(...values: unknown[]) {
    return db.all('SELECT * FROM crm_deals WHERE contact_id=?', ...values);
}

export function updateDealOwner(...values: unknown[]) {
    return db.execute('UPDATE crm_deals SET owner_id=?,updated_at=CURRENT_TIMESTAMP::text WHERE id=?', ...values);
}

export function listConvertedContactLeads(...values: unknown[]) {
    return db.all('SELECT l.* FROM leads l JOIN crm_conversions x ON x.lead_id=l.id WHERE x.contact_id=?', ...values);
}

export function updateLeadOwner(...values: unknown[]) {
    return db.execute('UPDATE leads SET counsellor_id=? WHERE id=?', ...values);
}

export function reassignContactActivities(...values: unknown[]) {
    return db.execute("UPDATE crm_activities SET owner_id=? WHERE owner_id=? AND status='Open' AND ((entity='contact' AND entity_id=?) OR (entity='deal' AND entity_id IN (SELECT id FROM crm_deals WHERE contact_id=?)))", ...values);
}

export function listSourceLeads(...values: unknown[]) {
    return db.all('SELECT lead_id FROM crm_conversions WHERE contact_id=?', ...values);
}

export function listLegacyNotes(...values: unknown[]) {
    return db.all("SELECT n.id,n.body,n.created_at,u.name author,'lead' entity,n.lead_id entity_id FROM notes n JOIN users u ON u.id=n.author_id WHERE n.lead_id=?", ...values);
}

export function listRecordNotes(...values: unknown[]) {
    return db.all('SELECT n.*,u.name author FROM crm_notes n JOIN users u ON u.id=n.author_id WHERE n.entity=? AND n.entity_id=?', ...values);
}

export function listRecordActivities(...values: unknown[]) {
    return db.all('SELECT a.*,u.name owner FROM crm_activities a JOIN users u ON u.id=a.owner_id WHERE a.entity=? AND a.entity_id=? ORDER BY a.due_at', ...values);
}

export function listLeadTimeline(...values: unknown[]) {
    return db.all("SELECT id,action,actor_name,created_at,details FROM audit WHERE entity='lead' AND entity_id=?", ...values);
}

export function listRecordTimeline(...values: unknown[]) {
    return db.all('SELECT id,action,actor_name,created_at,details FROM audit WHERE entity=? AND entity_id=?', ...values);
}

export function findLeadConversion(...values: unknown[]) {
    return db.get('SELECT * FROM crm_conversions WHERE lead_id=?', ...values);
}

export function findOwnerName(...values: unknown[]) {
    return db.get('SELECT name FROM users WHERE id=?', ...values);
}

export function findDealEnrolment(...values: unknown[]) {
    return db.get('SELECT e.id,u.name,c.name course FROM crm_deal_enrolments x JOIN enrolments e ON e.id=x.enrolment_id JOIN users u ON u.id=e.student_id JOIN courses c ON c.id=e.course_id WHERE x.deal_id=?', ...values);
}

export function insertNote(...values: unknown[]) {
    return db.execute('INSERT INTO crm_notes (entity,entity_id,author_id,body) VALUES (?,?,?,?)', ...values);
}

export function findConversionForPreview(...values: unknown[]) {
    return db.get('SELECT lead_id FROM crm_conversions WHERE lead_id=?', ...values);
}

export function findMatchingContact(...values: unknown[]) {
    return db.get('SELECT * FROM crm_contacts WHERE lower(email)=lower(?)', ...values);
}

export function findMatchingAccount(...values: unknown[]) {
    return db.get('SELECT * FROM crm_accounts WHERE lower(name)=lower(?)', ...values);
}

export function findExistingConversion(...values: unknown[]) {
    return db.get('SELECT lead_id FROM crm_conversions WHERE lead_id=?', ...values);
}

export function findConversionAccount(...values: unknown[]) {
    return db.get('SELECT * FROM crm_accounts WHERE lower(name)=lower(?)', ...values);
}

export function insertConvertedAccount(...values: unknown[]) {
    return db.execute('INSERT INTO crm_accounts (name,website,phone,industry,owner_id) VALUES (?,?,?,?,?)', ...values);
}

export function findConversionContact(...values: unknown[]) {
    return db.get('SELECT * FROM crm_contacts WHERE lower(email)=lower(?)', ...values);
}

export function linkContactAccount(...values: unknown[]) {
    return db.execute('UPDATE crm_contacts SET account_id=? WHERE id=?', ...values);
}

export function insertConvertedContact(...values: unknown[]) {
    return db.execute('INSERT INTO crm_contacts (name,email,phone,designation,account_id,owner_id,current_address,permanent_address) VALUES (?,?,?,?,?,?,?,?)', ...values);
}

export function fillContactAddresses(...values: unknown[]) {
    return db.execute("UPDATE crm_contacts SET current_address=CASE WHEN current_address='' THEN ? ELSE current_address END,permanent_address=CASE WHEN permanent_address='' THEN ? ELSE permanent_address END WHERE id=?", ...values);
}

export function insertConvertedDeal(...values: unknown[]) {
    return db.execute('INSERT INTO crm_deals (name,contact_id,account_id,owner_id,amount,closing_date,stage) VALUES (?,?,?,?,?,?,?)', ...values);
}

export function insertConversion(...values: unknown[]) {
    return db.execute('INSERT INTO crm_conversions (lead_id,contact_id,account_id,deal_id,converted_by) VALUES (?,?,?,?,?)', ...values);
}

export function markLeadConverted(...values: unknown[]) {
    return db.execute("UPDATE leads SET status='Converted',follow_up=NULL,counsellor_id=? WHERE id=?", ...values);
}

export function moveLeadActivities(...values: unknown[]) {
    return db.execute("UPDATE crm_activities SET entity='contact',entity_id=? WHERE entity='lead' AND entity_id=?", ...values);
}

export function moveLeadNotes(...values: unknown[]) {
    return db.execute("UPDATE crm_notes SET entity='contact',entity_id=? WHERE entity='lead' AND entity_id=?", ...values);
}

export function findBulkLeadConversion(...values: unknown[]) {
    return db.get('SELECT lead_id FROM crm_conversions WHERE lead_id=?', ...values);
}

export function updateBulkLead(b: any, ...values: unknown[]) {
    return db.execute(`UPDATE leads SET ${b.action === 'stage' ? 'status' : 'counsellor_id'}=? WHERE id=?`, ...values);
}

export function reassignOpenLeadActivities(...values: unknown[]) {
    return db.execute("UPDATE crm_activities SET owner_id=? WHERE entity='lead' AND entity_id=? AND owner_id=? AND status='Open'", ...values);
}

export function updateDealStage(...values: unknown[]) {
    return db.execute('UPDATE crm_deals SET stage=?,updated_at=CURRENT_TIMESTAMP::text WHERE id=?', ...values);
}

export function findContactAccountStatus(...values: unknown[]) {
    return db.get('SELECT role,active FROM users WHERE lower(email)=lower(?)', ...values);
}

export function findDealEnrolmentLink(...values: unknown[]) {
    return db.get('SELECT deal_id FROM crm_deal_enrolments WHERE deal_id=?', ...values);
}

export function findEnrolmentCourse(...values: unknown[]) {
    return db.get('SELECT id FROM courses WHERE id=?', ...values);
}

export function findEnrolmentUser(...values: unknown[]) {
    return db.get('SELECT id,role,active FROM users WHERE lower(email)=lower(?)', ...values);
}

export function insertStudent(...values: unknown[]) {
    return db.execute("INSERT INTO users (name,email,password,role) VALUES (?,?,?,'student')", ...values);
}

export function insertStudentProfile(...values: unknown[]) {
    return db.execute('INSERT INTO user_profiles (user_id,phone) VALUES (?,?)', ...values);
}

export function findDealSourceLead(...values: unknown[]) {
    return db.get('SELECT lead_id FROM crm_conversions WHERE deal_id=?', ...values);
}

export function findExistingLeadEnrolment(...values: unknown[]) {
    return db.get('SELECT id FROM enrolments WHERE lead_id=?', ...values);
}

export function insertEnrolment(...values: unknown[]) {
    return db.execute('INSERT INTO enrolments (student_id,lead_id,course_id,counsellor_id,batch,start_date,total_fee,gst_rate) VALUES (?,?,?,?,?,?,?,(SELECT gst_rate FROM courses WHERE id=?))', ...values, values[2]);
}

export function insertDealEnrolmentLink(...values: unknown[]) {
    return db.execute('INSERT INTO crm_deal_enrolments (deal_id,enrolment_id) VALUES (?,?)', ...values);
}

export function findActivityOwner(...values: unknown[]) {
    return db.get('SELECT id,name,role FROM users WHERE id=?', ...values);
}

export function insertActivity(...values: unknown[]) {
    return db.execute("INSERT INTO crm_activities (type,subject,entity,entity_id,owner_id,due_at,status,priority,description) VALUES (?,?,?,?,?,?,'Open',?,?)", ...values);
}

export function findActivity(...values: unknown[]) {
    return db.get('SELECT * FROM crm_activities WHERE id=?', ...values);
}

export function findUpdatedActivityOwner(...values: unknown[]) {
    return db.get('SELECT id,name,role FROM users WHERE id=?', ...values);
}

export function updateActivity(...values: unknown[]) {
    return db.execute('UPDATE crm_activities SET type=?,subject=?,entity=?,entity_id=?,owner_id=?,due_at=?,priority=?,description=?,status=?,completed_at=? WHERE id=?', ...values);
}

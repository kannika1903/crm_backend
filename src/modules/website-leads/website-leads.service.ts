// @ts-nocheck
import * as repository from './website-leads.repository.js';
import { timingSafeEqual } from 'node:crypto';
import { transaction } from '../../database/db.js';
import { recordAudit } from '../audit/audit.service.js';
import { fail, hash, text, pageUrl } from './website-leads.validation.js';

export async function submitEnquiry(input) {
    const secret = process.env.WEBSITE_LEAD_API_KEY || '';
    if (secret.length < 32)
        fail(503, 'Website lead intake is not configured.');
    const authorization = input.authorization || '';
    if (!authorization.startsWith('Bearer ') || !timingSafeEqual(hash(authorization.slice(7)), hash(secret))) {
        fail(401, 'Invalid website integration credentials.');
    }
    // Only the website server calls this endpoint. Its secret must never enter browser code.
    if (input.origin)
        fail(403, 'Use the website server to submit enquiries.');
    if (!input.isJson || !input.body || typeof input.body !== 'object' || Array.isArray(input.body)) {
        fail(400, 'Submit a JSON object.');
    }
    const b = input.body;
    const submissionId = text(b.submission_id, 'submission ID', 100);
    if (!/^[a-zA-Z0-9_-]{8,100}$/.test(submissionId))
        fail(400, 'Use a stable submission ID of 8–100 letters, digits, underscores or hyphens.');
    const name = text(b.name, 'name', 100);
    const email = text(b.email, 'email', 200).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        fail(400, 'Enter a valid email address.');
    const phone = text(b.phone, 'phone', 20);
    if (!/^\+?[\d\s()-]{10,20}$/.test(phone) || phone.replace(/\D/g, '').length < 10)
        fail(400, 'Enter a valid phone number.');
    const courseName = text(b.course, 'course', 200);
    const mode = text(b.mode, 'training mode', 20);
    if (!['Online', 'Classroom'].includes(mode))
        fail(400, 'Training mode must be Online or Classroom.');
    if (b.consent !== true)
        fail(400, 'Contact consent is required.');
    const page = pageUrl(b.page_url);
    const message = text(b.message, 'message', 1000, true);
    const utm = ['utm_source', 'utm_medium', 'utm_campaign'].map(key => text(b[key], key, 150, true));
    const payloadHash = hash(JSON.stringify({ name, email, phone, courseName, mode, page, message, utm, consent: true })).toString('hex');
    const result = await transaction(async () => {
        const receipt = (await repository.findSubmission(submissionId));
        if (receipt) {
            if (receipt.payload_hash !== payloadHash)
                fail(409, 'Submission ID was already used for different enquiry details.');
            return { lead_id: Number(receipt.lead_id), activity_id: Number(receipt.activity_id), duplicate: Boolean(receipt.duplicate), replay: true };
        }
        const course = (await repository.findCourseByName(courseName));
        if (!course)
            fail(400, 'Course is not in the CRM catalogue. Map the website course to its CRM name.');
        const existing = (await repository.findLeadByEmail(email));
        // A separate contact without an original lead needs staff review rather than another prospect record.
        if (!existing && (await repository.findContactByEmail(email))) {
            fail(409, 'This email already belongs to a CRM contact. Send this enquiry to staff for review.');
        }
        if (!existing) {
            const digits = phone.replace(/\D/g, '').slice(-10);
            const matchingPhone = (await repository.listExistingPhoneNumbers())
                .some(row => String(row.phone).replace(/\D/g, '').slice(-10) === digits);
            if (matchingPhone)
                fail(409, 'This phone already belongs to another CRM record. Send this enquiry to staff for review.');
        }
        const owners = (await repository.listCounsellors());
        const lastOwner = Number((await repository.findLastAssignment())?.last_owner_id || 0);
        const selectedOwner = owners.find(owner => Number(owner.id) > lastOwner) || owners[0]
            || (await repository.findFallbackOwner());
        if (!selectedOwner)
            fail(503, 'No active staff member is available to receive enquiries.');
        const ownerId = Number(existing?.counsellor_id || selectedOwner.id);
        if (!(await repository.findActiveOwner(ownerId))) {
            fail(409, 'The existing lead owner is inactive. An administrator must reassign it before intake can continue.');
        }
        let leadId = Number(existing?.id);
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
        if (!existing) {
            leadId = Number((await repository.insertWebsiteLead(name, email, phone, Number(course.id), ownerId, mode, today)).id);
            (await repository.upsertLastAssignment(ownerId));
        }
        const note = ['Website enquiry (automatically captured)', `Submission: ${submissionId}`, `Page: ${page}`,
            `Name: ${name}`, `Email: ${email}`, `Phone: ${phone}`, `Course: ${course.name}`, `Mode: ${mode}`,
            `Contact consent: granted at ${new Date().toISOString()}`,
            ...utm.map((value, i) => value ? `${['UTM source', 'UTM medium', 'UTM campaign'][i]}: ${value}` : ''), message ? `Message: ${message}` : ''].filter(Boolean).join('\n');
        // Converted leads retain their status; new interest becomes a contact follow-up.
        const conversion = (await repository.findLeadConversion(leadId));
        const entity = conversion ? 'contact' : 'lead';
        const entityId = Number(conversion?.contact_id || leadId);
        (await repository.insertEnquiryNote(entity, entityId, ownerId, note));
        const activityId = Number((await repository.insertFollowUp(entity, entityId, ownerId, new Date(Date.now() + 3600000).toISOString(), `Website enquiry ${submissionId}. Course: ${course.name}. Review the original lead notes.`)).id);
        (await repository.insertSubmission(submissionId, payloadHash, leadId, activityId, existing ? 1 : 0));
        await recordAudit(null, existing ? 'Website enquiry received for existing lead' : 'Website lead created', entity, entityId, { label: `Website enquiry ${submissionId}`, system: 'Website integration' });
        await recordAudit(null, 'Website follow-up created', 'activity', activityId, { label: `Website enquiry ${submissionId}`, system: 'Website integration' });
        return { lead_id: leadId, activity_id: activityId, duplicate: Boolean(existing), replay: false };
    });
    return { accepted: true, ...result };
}

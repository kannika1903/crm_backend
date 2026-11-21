// @ts-nocheck
import * as repository from './workspace.repository.js';

import { LEAD_SOURCES } from '../leads/lead-sources.js';
import { LEAD_STATUSES } from '../leads/lead-statuses.js';
import { ACCESS_PROFILES, accessView, allowed } from '../../middleware/access.js';

import { getProfile } from '../profile/profile.service.js';
import { getCrmWorkspace } from '../crm/crm.service.js';
import { learningWorkspace } from '../learning/learning.service.js';
import { workspaceBatches } from '../batches/batches.service.js';
import { studentAttendance } from '../batches/attendance.service.js';
import { listTransfers } from '../enrolments/transfers.repository.js';
import { placementNotifications } from '../placements/placements.service.js';

export async function getWorkspace(input) {
    const { role, id } = input.user;
    const leads = role === 'student' ? [] : (await repository.listLeads(role, ...(role === 'admin' ? [] : [id])));
    const enrolments = (await repository.listEnrolments(input.user.access_profile === 'trainer' ? 'trainer' : role, ...(role === 'admin' ? [] : [id])));
    const payments = (await repository.listPayments(role, ...(role === 'admin' ? [] : [id])));
    const canTrain = allowed(input.user, 'students') || allowed(input.user, 'fees') || allowed(input.user, 'course_tracking');
    const visibleEnrolments = canTrain ? enrolments.map(row => {
        row.course_status = row.enrolment_status === 'Transferred' ? 'Transferred' : row.progress >= 100 ? 'Completed' : row.progress > 0 ? 'In progress' : 'Not started';
        if (allowed(input.user, 'fees'))
            return row;
        const { total_fee, paid, cash_paid, transfer_credit, transferred_credit, ...learning } = row;
        return learning;
    }) : [];
    return { user: input.user, access: accessView(input.user), staffProfiles: allowed(input.user, 'team') ? Object.entries(ACCESS_PROFILES).filter(([key]) => key !== 'student').map(([key, value]) => ({ key, ...value })) : [], profile: await getProfile(id), crm: await getCrmWorkspace(input.user), leads: allowed(input.user, 'leads') ? leads : [], enrolments: visibleEnrolments, payments: allowed(input.user, 'fees') ? payments : [],
        batches: await workspaceBatches(input.user),
        attendance: await studentAttendance(input.user),
        transfers: allowed(input.user, 'fees') ? await listTransfers(role, id) : [],
        placementNotifications: await placementNotifications(input.user),
        courses: canTrain || allowed(input.user, 'leads') ? (await repository.listCourses()).map(row => allowed(input.user, 'fees') || allowed(input.user, 'catalogue', true) ? row : (({ fee, ...course }) => course)(row)) : [], leadSources: LEAD_SOURCES, leadStatuses: LEAD_STATUSES,
        counsellors: !allowed(input.user, 'leads') ? [] : (await repository.listCounsellors()),
        users: allowed(input.user, 'team') ? (await repository.listUsers()).map(user => ({ ...user, access: accessView(user) })) : [],
        learning: await learningWorkspace(input.user), audit: allowed(input.user, 'audit') ? (await repository.listRecentAuditEvents()) : [] };
}

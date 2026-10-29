// @ts-nocheck
import { db, hashPassword, transaction } from '../db.js';
import { recordAudit } from '../../modules/audit/audit.service.js';
try {
    if (process.env.NODE_ENV === 'production')
        throw new Error('Demo trainer creation is disabled in production.');
    const admin = (await db.get("SELECT id,name,role,access_profile FROM users WHERE lower(email)='admin@vellinfotech.demo' AND role='admin' AND active=1"));
    const student = (await db.get("SELECT id,name FROM users WHERE lower(email)='student@vellinfotech.demo' AND role='student' AND active=1"));
    if (!admin || !student)
        throw new Error('This command requires the existing demo administrator and student.');
    const enrolments = (await db.all('SELECT id,trainer_id FROM enrolments WHERE student_id=?', student.id));
    if (!enrolments.length)
        throw new Error('Enrol the demo student before linking a trainer.');
    await transaction(async () => {
        let trainer = (await db.get("SELECT id,name,role,access_profile,active FROM users WHERE lower(email)='trainer@vellinfotech.demo'"));
        if (trainer && (trainer.role !== 'counsellor' || trainer.access_profile !== 'trainer' || trainer.active !== 1))
            throw new Error('The trainer email is already used by another account or an inactive account.');
        if (!trainer) {
            const result = (await db.execute('INSERT INTO users (name,email,password,role,access_profile) VALUES (?,?,?,?,?)', 'Demo Trainer', 'trainer@vellinfotech.demo', hashPassword('VellDemo@2026'), 'counsellor', 'trainer'));
            trainer = { id: result.id, name: 'Demo Trainer', role: 'counsellor', access_profile: 'trainer', active: 1 };
            await recordAudit(admin, 'Demo trainer account created', 'user', Number(trainer.id));
            console.log('Created trainer@vellinfotech.demo. Demo password: VellDemo@2026');
        }
        else
            console.log('Trainer already exists; its password and permissions were preserved.');
        for (const enrolment of enrolments) {
            if (enrolment.trainer_id && enrolment.trainer_id !== trainer.id)
                throw new Error(`Enrolment ${enrolment.id} already has a different trainer; no changes were made.`);
            if (!enrolment.trainer_id) {
                (await db.execute('UPDATE enrolments SET trainer_id=? WHERE id=?', trainer.id, enrolment.id));
                await recordAudit(admin, 'Trainer assigned', 'enrolment', Number(enrolment.id));
            }
        }
        console.log(JSON.stringify({ trainer_id: Number(trainer.id), trainer_email: 'trainer@vellinfotech.demo', access_profile: 'trainer', student_id: Number(student.id), student_name: student.name, enrolments: enrolments.map(e => Number(e.id)) }));
    });
}
finally {
    await db.disconnect();
}

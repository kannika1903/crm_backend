// @ts-nocheck
import { db, hashPassword, transaction } from '../db.js';
if (process.env.NODE_ENV === 'production')
    throw new Error('Demo seeding is disabled in production.');
if ((await db.get('SELECT id FROM users LIMIT 1'))) {
    console.log('Database already contains users; no data changed.');
}
else {
    await transaction(async () => {
        const password = hashPassword('VellDemo@2026');
        const userSql = 'INSERT INTO users (name,email,password,role) VALUES (?,?,?,?)';
        await db.execute(userSql, 'Priya Raman', 'admin@vellinfotech.demo', password, 'admin');
        await db.execute(userSql, 'Divya Suresh', 'counsellor@vellinfotech.demo', password, 'counsellor');
        await db.execute(userSql, 'Arun Kumar', 'student@vellinfotech.demo', password, 'student');
        await db.execute(userSql, 'Karthik Raj', 'karthik@vellinfotech.demo', password, 'counsellor');
        const courseSql = 'INSERT INTO courses (name,category,duration,fee) VALUES (?,?,?,?)';
        for (const values of [
            ['Full Stack Development', 'Development', '16 weeks', 45000], ['Python', 'Development', '10 weeks', 25000],
            ['Data Science', 'Data & AI', '20 weeks', 55000], ['AWS Training', 'Cloud', '12 weeks', 35000],
            ['Software Testing', 'Quality assurance', '12 weeks', 30000], ['DevOps', 'Cloud', '14 weeks', 40000],
            ['Java', 'Development', '12 weeks', 30000], ['Salesforce', 'Enterprise', '12 weeks', 35000]
        ])
            await db.execute(courseSql, ...values);
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
        const leadSql = 'INSERT INTO leads (name,email,phone,course_id,counsellor_id,source,mode,status,follow_up) VALUES (?,?,?,?,?,?,?,?,?)';
        const leads = [
            ['Arun Kumar', 'student@vellinfotech.demo', '9000000001', 1, 2, 'Website', 'Classroom', 'Enrolled', null],
            ['Sneha R', 'sneha@example.com', '9000000002', 3, 2, 'Website', 'Online', 'Interested', today],
            ['Vishal S', 'vishal@example.com', '9000000003', 4, 2, 'Referral', 'Classroom', 'Demo scheduled', today],
            ['Meera Krishnan', 'meera@example.com', '9000000004', 2, 4, 'Walk-in', 'Classroom', 'New', today],
            ['Rahul M', 'rahul@example.com', '9000000005', 6, 2, 'Website', 'Online', 'Contacted', today],
            ['Swathi K', 'swathi@example.com', '9000000006', 5, 4, 'Social media', 'Online', 'Interested', today],
            ['Deepak Raj', 'deepak@example.com', '9000000007', 7, 2, 'Referral', 'Classroom', 'New', today]
        ];
        for (const values of leads)
            await db.execute(leadSql, ...values);
        (await db.execute('INSERT INTO enrolments (student_id,lead_id,course_id,counsellor_id,batch,start_date,total_fee,progress) VALUES (3,1,1,2,?,?,45000,35)', 'FS • Weekend / 09:30 IST', today));
        (await db.execute("INSERT INTO payments (enrolment_id,amount,method,reference,recorded_by) VALUES (1,15000,'UPI','DEMO-RECEIPT-001',1)"));
        (await db.execute('INSERT INTO notes (lead_id,author_id,body) VALUES (2,2,?)', 'Interested in weekend sessions. Discuss course syllabus during the next call.'));
    });
    console.log('Demo data created. Accounts: admin@vellinfotech.demo, counsellor@vellinfotech.demo, student@vellinfotech.demo. Password: VellDemo@2026');
}
await db.disconnect();

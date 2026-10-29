// @ts-nocheck
import { db, hashPassword, transaction } from '../db.js';
import { ACCESS_PROFILES } from '../../middleware/access.js';
import { recordAudit } from '../../modules/audit/audit.service.js';
try {
    if (process.env.NODE_ENV === 'production')
        throw new Error('Demo staff creation is disabled in production.');
    if (!(await db.get("SELECT id FROM users WHERE lower(email)='admin@vellinfotech.demo' AND role='admin'"))) {
        throw new Error('Demo team creation requires the existing demonstration database.');
    }
    await transaction(async () => {
        for (const [profileKey, address] of [['sales_manager', 'manager'], ['marketing', 'marketing'], ['finance', 'finance'], ['placement', 'placement']]) {
            const email = `${address}@vellinfotech.demo`, profile = ACCESS_PROFILES[profileKey];
            if ((await db.get('SELECT id FROM users WHERE lower(email)=lower(?)', email))) {
                console.log(`Already exists: ${email}; no changes.`);
                continue;
            }
            const result = (await db.execute('INSERT INTO users (name,email,password,role,access_profile) VALUES (?,?,?,?,?)', `Demo ${profile.name}`, email, hashPassword('VellDemo@2026'), profile.role, profileKey));
            await recordAudit(null, 'Demo staff account created', 'user', Number(result.id), { label: `Demo ${profile.name}` });
            console.log(`Added ${profile.name}: ${email}`);
        }
    });
}
finally {
    await db.disconnect();
}

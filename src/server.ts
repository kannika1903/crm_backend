// @ts-nocheck
import { app } from './app.js';
import { db } from './database/db.js';
if (process.env.NODE_ENV === 'production' && (await db.get("SELECT id FROM users WHERE lower(email) LIKE '%@vellinfotech.demo' LIMIT 1"))) {
    throw new Error('Use a fresh production database and npm run bootstrap. Demo accounts are not permitted in production.');
}
const port = Number(process.env.PORT || 4000);
const host = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
app.listen(port, host, async (error) => {
    if (error) {
        console.error(`Unable to start CRM API on port ${port}: ${error.message}`);
        await db.disconnect();
        process.exit(1);
    }
    console.log(`Vell Infotech CRM API: http://localhost:${port}`);
});

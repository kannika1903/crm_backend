import type { Request } from 'express';
export function sessionToken(req: Request) {
 return req.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith('crm_session='))?.slice(12);
}

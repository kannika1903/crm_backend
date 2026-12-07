export function sessionCookieOptions(environment: NodeJS.ProcessEnv = process.env) {
    const production = environment.NODE_ENV === 'production';
    const sameSite = environment.SESSION_COOKIE_SAME_SITE || (production ? 'none' : 'lax');
    if (!['strict', 'lax', 'none'].includes(sameSite)) throw new Error('SESSION_COOKIE_SAME_SITE must be strict, lax or none.');
    return { httpOnly: true, sameSite: sameSite as 'strict' | 'lax' | 'none', secure: production || sameSite === 'none', path: '/' };
}
export const cookieOptions = sessionCookieOptions();

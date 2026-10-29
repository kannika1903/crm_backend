export function canUseMessages(user: {role: string; access_profile?: string}) {
    return user.role === 'student' || (user.role === 'counsellor' && user.access_profile === 'trainer');
}

/**
 * How a chat assignment reads in History (Inbox and CRM handoff II.3): every assignment carries its
 * reason, set by the server.
 */
export function assignmentText(d: Record<string, unknown>, actorName?: string | null): string {
    const to = typeof d.to_name === 'string' ? d.to_name : null;
    const by = typeof d.by === 'string' ? d.by : (actorName ?? null);
    switch (d.reason) {
        case 'contact_owner':
            return `Assigned to ${to ?? 'a teammate'} · their contact owner`;
        case 'available_agent':
            return `Assigned to ${to ?? 'a teammate'} · available, fewest chats waiting`;
        case 'became_available':
            return `Assigned to ${to ?? 'a teammate'} · became available`;
        case 'opening':
            return `Assigned to ${to ?? 'a teammate'} · at opening time`;
        case 'first_reply':
            return `${to ?? 'A teammate'} claimed it with the first reply`;
        case 'taken':
            return `${to ?? 'A teammate'} took this chat`;
        case 'reassigned':
            return `Reassigned to ${to ?? 'a teammate'}${by ? ` by ${by}` : ''}`;
        case 'owner_left':
            return 'Unassigned · the owner no longer has this number';
        case 'unassigned':
            return `Unassigned${by ? ` by ${by}` : ''}`;
        default:
            return to ? `Assigned to ${to}${by ? ` by ${by}` : ''}` : `Unassigned${by ? ` by ${by}` : ''}`;
    }
}

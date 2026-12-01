import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { api } from './api';

/**
 * Available / Away (Inbox and CRM handoff II.3). New chats go only to agents who are Available AND
 * active in engageX in the last 10 minutes; after 30 minutes without activity the server sets them
 * to Away. The server decides; screens only show it.
 */
export type Availability = {
    status: 'available' | 'away';
    available: boolean;
    away_reason: 'manual' | 'idle' | 'signed_out' | null;
    last_active_at: string | null;
};

const KEY = ['me', 'availability'] as const;

export function useAvailability() {
    return useQuery({
        queryKey: KEY,
        queryFn: () => api<{ data: Availability }>('/api/v1/me/availability').then((r) => r.data),
        refetchInterval: 60_000,
        staleTime: 30_000,
    });
}

export function useSetAvailability() {
    const qc = useQueryClient();

    return useCallback(
        async (status: Availability['status']) => {
            const r = await api<{ data: Availability }>('/api/v1/me/availability', { method: 'PUT', body: { status } });
            qc.setQueryData(KEY, r.data);
            void qc.invalidateQueries({ queryKey: ['conversations'] });

            return r.data;
        },
        [qc],
    );
}

/** What Away means right now, for the switch's hint. */
export function awayLine(a: Availability | undefined): string {
    if (!a) return '';
    if (a.status === 'available') return a.available ? 'New chats can come to you' : 'Available · new chats come once you’re active';
    if (a.away_reason === 'idle') return 'Away after 30 minutes with no activity';
    if (a.away_reason === 'signed_out') return 'Away since you signed out';

    return 'No new chats come to you. Your chats stay yours.';
}

let lastSent = 0;
/** Real use (clicks, typing, scrolling, opening chats), sent at most once a minute while the page is in view. */
export function sendActivity(onResult?: (a: Availability) => void): void {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    const now = Date.now();
    if (now - lastSent < 60_000) return;
    lastSent = now;
    api<{ data: Availability }>('/api/v1/me/activity', { method: 'POST' })
        .then((r) => onResult?.(r.data))
        .catch(() => {
            lastSent = 0; // try again on the next interaction
        });
}

/** Pilot measure "still used" (handoff XII.5): the CRM panel or deal drawer was opened, once a day each. */
export function noteCrmUse(kind: 'panel' | 'drawer'): void {
    try {
        const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
        const key = `engage.crm-usage.${kind}`;
        if (localStorage.getItem(key) === day) return;
        localStorage.setItem(key, day);
    } catch {
        // storage off: still counted, the server keeps one row a day
    }
    void api('/api/v1/me/crm-usage', { method: 'POST', body: { kind } }).catch(() => undefined);
}

'use client';

import { useQuery } from '@tanstack/react-query';
import { MoonIcon } from 'lucide-react';

import { api } from '@/lib/api';

type HoursStatus =
    | { open: true }
    | { open: false; special: string | null; opens_at: string | null; opens_label: string; away_on: boolean; waiting: number; closes_before_open: number };

/**
 * One line above the chat list while the business is closed (Inbox and CRM handoff II.5; phone brief
 * A): "Closed · UAE National Day · opens on Friday 4 Dec at 09:00 · away message on · 2 waiting · 1
 * window closes before you open". Nothing is shown while open.
 */
export function HoursStrip({ phoneNumberId }: { phoneNumberId?: string | null }) {
    const { data } = useQuery({
        queryKey: ['inbox', 'hours-status', phoneNumberId ?? null],
        queryFn: () =>
            api<{ data: HoursStatus }>(`/api/v1/inbox/hours-status${phoneNumberId ? `?phone_number_id=${encodeURIComponent(phoneNumberId)}` : ''}`).then(
                (r) => r.data,
            ),
        refetchInterval: 60_000,
        staleTime: 30_000,
    });
    if (!data || data.open) return null;
    const parts = [
        'Closed',
        data.special,
        `opens ${data.opens_label}`,
        data.away_on ? 'away message on' : null,
        data.waiting > 0 ? `${data.waiting} waiting` : null,
    ].filter(Boolean);

    return (
        <div className="flex items-center gap-2 border-b bg-muted/60 px-3 py-1.5 text-[12.5px] text-muted-foreground" role="status">
            <MoonIcon className="size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1 truncate">
                {parts.join(' · ')}
                {data.closes_before_open > 0 && (
                    <b className="font-semibold text-bad">
                        {' · '}
                        {data.closes_before_open} {data.closes_before_open === 1 ? 'window closes' : 'windows close'} before you open
                    </b>
                )}
            </span>
        </div>
    );
}

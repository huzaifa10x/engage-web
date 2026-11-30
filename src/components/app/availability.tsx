'use client';

import { useQueryClient } from '@tanstack/react-query';
import { CheckIcon, ChevronDownIcon } from 'lucide-react';
import { useEffect } from 'react';
import { toast } from 'sonner';

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { errorMessage } from '@/lib/api';
import { type Availability, awayLine, sendActivity, useAvailability, useSetAvailability } from '@/lib/presence';
import { cn } from '@/lib/utils';

const dot = (a: Availability | undefined) => (a?.status === 'available' ? (a.available ? 'bg-emerald-500' : 'bg-emerald-500/50') : 'bg-muted-foreground/50');

/**
 * Sends "active" on real use (clicks, typing, scrolling, opening chats) from desktop and the phone,
 * at most once a minute. An open tab alone never counts, so a PC left on overnight gets no chats.
 */
export function ActivityPing() {
    const qc = useQueryClient();
    useEffect(() => {
        const ping = () => sendActivity((a) => qc.setQueryData(['me', 'availability'], a));
        const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
        events.forEach((e) => window.addEventListener(e, ping, { passive: true }));
        ping();

        return () => events.forEach((e) => window.removeEventListener(e, ping));
    }, [qc]);

    return null;
}

function useChoose() {
    const set = useSetAvailability();

    return async (status: Availability['status']) => {
        try {
            await set(status);
            toast.success(
                status === 'available' ? 'You’re Available. New chats can come to you.' : 'You’re Away. New chats go to teammates; your chats stay yours.',
            );
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };
}

/** Desktop top bar: “● Available ▾”. */
export function AvailabilitySwitch({ className }: { className?: string }) {
    const { data } = useAvailability();
    const choose = useChoose();
    const label = data?.status === 'away' ? 'Away' : 'Available';

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                className={cn('inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[13px] font-medium hover:bg-muted', className)}
                title="Your availability for new chats"
            >
                <i className={cn('size-2 rounded-full', dot(data))} aria-hidden />
                {label}
                <ChevronDownIcon className="size-3.5 text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
                {(['available', 'away'] as const).map((s) => (
                    <DropdownMenuItem key={s} onSelect={() => void choose(s)} className="items-start gap-2 py-2">
                        <i className={cn('mt-1.5 size-2 shrink-0 rounded-full', s === 'available' ? 'bg-emerald-500' : 'bg-muted-foreground/50')} aria-hidden />
                        <span className="min-w-0 flex-1">
                            <b className="block font-medium">{s === 'available' ? 'Available' : 'Away'}</b>
                            <span className="block text-xs text-muted-foreground">
                                {s === 'available' ? 'New chats come to you while you’re active' : 'New chats go to teammates. Your chats stay yours.'}
                            </span>
                        </span>
                        {data?.status === s && <CheckIcon className="mt-1 size-4" />}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/** Phone: the row at the top of More and on Home, with an iOS-style switch. */
export function AvailabilityRow({ className }: { className?: string }) {
    const { data } = useAvailability();
    const choose = useChoose();
    const on = data?.status === 'available';

    return (
        <button
            type="button"
            onClick={() => void choose(on ? 'away' : 'available')}
            className={cn('flex min-h-14 w-full items-center gap-3 rounded-2xl border bg-card px-4 py-3 text-left active:scale-[.99]', className)}
            aria-pressed={on}
        >
            <i className={cn('size-2.5 shrink-0 rounded-full', dot(data))} aria-hidden />
            <span className="min-w-0 flex-1">
                <b className="block text-[15px] font-semibold">{on ? 'Available' : 'Away'}</b>
                <span className="block truncate text-[12.5px] text-muted-foreground">{awayLine(data)}</span>
            </span>
            <span className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors', on ? 'bg-primary' : 'bg-muted')} aria-hidden>
                <span
                    className={cn('absolute top-0.5 size-6 rounded-full bg-white shadow transition-transform', on ? 'translate-x-[22px]' : 'translate-x-0.5')}
                />
            </span>
        </button>
    );
}

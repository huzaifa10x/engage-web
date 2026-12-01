'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronRightIcon, ClockIcon, MonitorIcon } from 'lucide-react';
import { useState } from 'react';

import { api } from '@/lib/api';

import { BottomSheet } from './kit';

type Day = { open: boolean; from: string; to: string; from2?: string | null; to2?: string | null };
type Holiday = { from: string; to: string; name: string; closed: boolean; open_from: string | null; open_to: string | null };
type HoursSettings = {
    business_hours: { enabled: boolean; days: Record<string, Day> };
    holidays: Holiday[];
    away: { enabled: boolean; text: string };
    open_now: boolean;
    next_open: string | null;
};

const DAYS: [string, string][] = [
    ['mon', 'Monday'],
    ['tue', 'Tuesday'],
    ['wed', 'Wednesday'],
    ['thu', 'Thursday'],
    ['fri', 'Friday'],
    ['sat', 'Saturday'],
    ['sun', 'Sunday'],
];
const range = (d: Day) => (!d.open ? 'Closed' : `${d.from}–${d.to}${d.from2 && d.to2 ? `, ${d.from2}–${d.to2}` : ''}`);
const date = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** More › Business hours on the phone (phone brief A): the hours read-only, with “Edit on desktop”. */
export function BusinessHoursRow() {
    const [open, setOpen] = useState(false);
    const { data } = useQuery({
        queryKey: ['tenant', 'inbox-settings'],
        queryFn: () => api<{ data: HoursSettings }>('/api/v1/tenant/inbox-settings').then((r) => r.data),
        staleTime: 60_000,
    });
    const on = data?.business_hours.enabled;
    const upcoming = (data?.holidays ?? []).filter((h) => h.to >= new Date().toISOString().slice(0, 10)).slice(0, 5);

    return (
        <>
            <button type="button" onClick={() => setOpen(true)} className="flex min-h-13 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-muted/60">
                <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                    <ClockIcon className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">Business hours</span>
                    <span className="block truncate text-[12.5px] text-muted-foreground">
                        {!data ? ' ' : !on ? 'Off · always open' : data.open_now ? 'Open now' : `Closed · opens ${data.next_open ?? 'soon'}`}
                    </span>
                </span>
                <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </button>
            <BottomSheet open={open} onOpenChange={setOpen} title="Business hours">
                <div className="grid gap-3 px-4 pb-4 text-[14.5px]">
                    {!on ? (
                        <p className="text-muted-foreground">Business hours are off: engageX treats you as always open.</p>
                    ) : (
                        <>
                            <ul className="divide-y rounded-xl border">
                                {DAYS.map(([key, label]) => (
                                    <li key={key} className="flex justify-between gap-3 px-3 py-2">
                                        <span>{label}</span>
                                        <span className="text-muted-foreground tabular-nums">
                                            {data?.business_hours.days[key] ? range(data.business_hours.days[key]) : '—'}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                            {upcoming.length > 0 && (
                                <div>
                                    <p className="mb-1 text-[12.5px] font-semibold text-muted-foreground uppercase">Holidays and special hours</p>
                                    <ul className="grid gap-1">
                                        {upcoming.map((h) => (
                                            <li key={h.from + h.name} className="flex justify-between gap-3">
                                                <span className="truncate">{h.name || 'Special hours'}</span>
                                                <span className="shrink-0 text-muted-foreground">
                                                    {date(h.from)}
                                                    {h.to !== h.from ? `–${date(h.to)}` : ''} · {h.closed ? 'Closed' : `${h.open_from}–${h.open_to}`}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                            <p className="text-[13px] text-muted-foreground">
                                Away message {data?.away.enabled ? 'on' : 'off'}. UAE time. New chats that arrive while closed wait until opening.
                            </p>
                        </>
                    )}
                    <p className="flex items-center gap-2 rounded-xl bg-muted px-3 py-2 text-[13px]">
                        <MonitorIcon className="size-4 shrink-0" aria-hidden /> Edit on desktop: Settings › Business hours
                    </p>
                </div>
            </BottomSheet>
        </>
    );
}

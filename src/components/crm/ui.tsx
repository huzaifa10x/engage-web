'use client';

import { forwardRef } from 'react';

import type { StageGroup } from '@/lib/types';
import { cn } from '@/lib/utils';

/**
 * The building blocks of the Contacts & CRM screens, as the desktop prototype draws them: a screen
 * header (title, one line under it, actions on the right), white cards with a small heading, stage
 * and status chips, plain bordered buttons and the prototype's date labels.
 */

export function ScreenHead({ title, sub, children }: { title: React.ReactNode; sub?: React.ReactNode; children?: React.ReactNode }) {
    return (
        <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-60 flex-1">
                <h1 className="text-[22px] font-[650] tracking-[-0.01em]">{title}</h1>
                {sub && <p className="mt-0.5 text-[13px] text-muted-foreground">{sub}</p>}
            </div>
            {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
        </div>
    );
}

/** The screen body: the prototype's 16px rhythm between blocks. */
export const Screen = ({ children, className }: { children: React.ReactNode; className?: string }) => (
    <div className={cn('flex max-w-[1440px] flex-col gap-4', className)}>{children}</div>
);

export function Box({
    title,
    action,
    children,
    className,
}: {
    title?: React.ReactNode;
    action?: React.ReactNode;
    children?: React.ReactNode;
    className?: string;
}) {
    return (
        <section className={cn('flex flex-col gap-2.5 rounded-[10px] border bg-card px-4 py-3.5', className)}>
            {(title || action) && (
                <h3 className="flex items-center justify-between gap-2 text-[13px] font-[650]">
                    <span className="flex items-center gap-1.5">{title}</span>
                    {action}
                </h3>
            )}
            {children}
        </section>
    );
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean; small?: boolean; danger?: boolean };

export const Btn = forwardRef<HTMLButtonElement, BtnProps>(function Btn({ primary, small, danger, className, type = 'button', ...rest }, ref) {
    return (
        <button
            ref={ref}
            type={type}
            className={cn(
                'inline-flex items-center gap-1.5 rounded-md border bg-card px-2.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors hover:bg-background disabled:cursor-not-allowed disabled:opacity-45',
                small && 'px-2 py-1 text-[12.5px]',
                primary && 'border-primary bg-primary font-semibold text-primary-foreground hover:bg-primary-hover',
                danger && 'border-bad bg-bad text-white hover:bg-bad',
                className,
            )}
            {...rest}
        />
    );
});

/** A text link styled as the prototype's blue links. */
export const Lnk = ({ className, type = 'button', ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button type={type} className={cn('font-medium text-[inherit] text-info hover:underline', className)} {...rest} />
);

/** A deal's stage: plain for open stages, green for Won, red for Lost. */
export function StageChip({ name, group }: { name: string; group?: StageGroup | null }) {
    return (
        <span
            className={cn(
                'rounded border bg-background px-2 py-px text-[11.5px] font-semibold whitespace-nowrap',
                group === 'won' && 'border-transparent bg-good-bg text-good',
                group === 'lost' && 'border-transparent bg-bad-bg text-bad',
            )}
        >
            {name}
        </span>
    );
}

/** A small rounded label: "Returning customer", "No deal yet", "Unused". */
export function Pill({ children, tone }: { children: React.ReactNode; tone?: 'good' | 'info' }) {
    return (
        <span
            className={cn(
                'rounded-full border px-[7px] py-px text-[11px] font-semibold whitespace-nowrap text-ink-2',
                tone === 'good' && 'border-transparent bg-good-bg text-good',
                tone === 'info' && 'border-transparent bg-info-bg text-info',
            )}
        >
            {children}
        </span>
    );
}

/** Marketing consent as the prototype shows it: Opted in (green), Opted out (red), Unknown (grey). */
export function ConsentTag({ state }: { state: string }) {
    const label = state === 'opted_in' ? 'Opted in' : state === 'opted_out' ? 'Opted out' : 'Unknown';

    return (
        <span
            className={cn(
                'rounded px-[7px] py-px text-[11.5px] font-semibold whitespace-nowrap',
                state === 'opted_in' ? 'bg-good-bg text-good' : state === 'opted_out' ? 'bg-bad-bg text-bad' : 'border bg-background text-ink-2',
            )}
        >
            {label}
        </span>
    );
}

// ── Dates, in the workspace's own day ──────────────────────────────────────────────────────

const DAY = 86_400_000;
const dayKey = (t: number) => new Date(t).toDateString();

export const clock = (t: string | number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** Today, Tomorrow, Yesterday, "Wed 2 Dec". */
export function dayLabel(t: string | number, now = Date.now()): string {
    const d = new Date(t).getTime();
    if (dayKey(d) === dayKey(now)) return 'Today';
    if (dayKey(d) === dayKey(now + DAY)) return 'Tomorrow';
    if (dayKey(d) === dayKey(now - DAY)) return 'Yesterday';

    return new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
}

/** A time today, otherwise the day. */
export const when = (t: string | number, now = Date.now()) => (dayKey(new Date(t).getTime()) === dayKey(now) ? clock(t) : dayLabel(t, now));
/** "Tomorrow 03:03". */
export const whenFull = (t: string | number, now = Date.now()) => `${dayLabel(t, now)} ${clock(t)}`;

/** A follow-up's due time: red when overdue, amber when due today. */
export function Due({ at, now, className }: { at: string; now: number; className?: string }) {
    const t = new Date(at).getTime();
    const over = t < now;
    const today = !over && dayKey(t) === dayKey(now);

    return (
        <span className={cn('text-[12px] text-muted-foreground', over && 'font-semibold text-bad', today && 'font-semibold text-warn', className)}>
            {over ? 'Overdue · ' : ''}
            {whenFull(at, now)}
        </span>
    );
}

export const aed = (n: number) => `AED ${Math.round(n).toLocaleString('en-US')}`;

/** The prototype's table: white, rounded, small uppercase headings, rows that open on click. */
export const th = 'border-b bg-[#fbfcf9] px-3 py-[9px] text-left text-[11px] font-semibold tracking-[0.05em] text-muted-foreground uppercase';
export const td = 'border-b border-line-2 px-3 py-2.5 align-middle';
export const field =
    'h-[31px] rounded-md border bg-card px-2 text-[13px] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20';

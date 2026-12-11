'use client';

import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { plainClick, useTransitionNav } from '@/components/app/page-transition';
import { useSession } from '@/components/app/session';
import { useDeals } from '@/components/contacts/contact-record';
import { useTeamOwners } from '@/components/contacts/crm-fields';
import { CloseEnquiryDialog } from '@/components/contacts/enquiry-card';
import { useNow } from '@/components/inbox/conversation-list';
import { DealDrawer } from '@/components/inbox/deal-drawer';
import { StepDialog } from '@/components/inbox/inbox-dialogs';
import { Skeleton } from '@/components/ui/skeleton';
import { api, errorMessage } from '@/lib/api';
import { P } from '@/lib/permissions';
import type { CrmStage, Enquiry, NextStep } from '@/lib/types';
import { cn } from '@/lib/utils';

import { ContactPicker } from './contact-picker';
import { Btn, Due, Screen, ScreenHead, whenFull } from './ui';

type Row = NextStep & {
    contact: { id: string; name: string; deleted: boolean } | null;
    chat_id: string | null;
    window_closed?: boolean;
    deal?: { id: string; title: string } | null;
};
type Feed = { data: Row[]; meta: { counts: Record<string, number>; everyone: boolean; can_see_everyone: boolean } };
type Bucket = 'Overdue' | 'Today' | 'Tomorrow' | 'Later' | 'Done';

const DAY = 86_400_000;

/**
 * Contacts & CRM › Follow-ups (prototype): every follow-up in one list, grouped Overdue, Today,
 * Tomorrow, Later (and Done when shown), Mine or Everyone. Each row: Open chat, Open deal,
 * Reschedule, Done. Resolving a chat or winning a deal doesn't complete them.
 */
export function FollowUpsScreen() {
    const { can } = useSession();
    const qc = useQueryClient();
    const router = useRouter();
    const go = useTransitionNav();
    const now = useNow();
    const [who, setWho] = useState<'mine' | 'everyone'>('mine');
    const [done, setDone] = useState(false);
    const [moving, setMoving] = useState<Row | null>(null);
    const [adding, setAdding] = useState<string | null>(null);
    const [picking, setPicking] = useState(false);
    const [dealId, setDealId] = useState<string | null>(null);
    const buckets = ['overdue', 'today', 'upcoming', ...(done ? ['done'] : [])];
    const feeds = useQueries({
        queries: buckets.map((b) => ({ queryKey: ['next-steps', b, who], queryFn: () => api<Feed>('next-steps', { query: { bucket: b, who } }) })),
    });
    const loading = feeds.some((f) => f.isLoading);
    const meta = feeds[0]?.data?.meta;
    const rows = feeds.flatMap((f) => f.data?.data ?? []);
    const bucketOf = (s: Row): Bucket => {
        if (s.status === 'done') return 'Done';
        const t = new Date(s.due_at).getTime();
        if (t < now) return 'Overdue';
        const day = new Date(t).toDateString();
        if (day === new Date(now).toDateString()) return 'Today';
        if (day === new Date(now + DAY).toDateString()) return 'Tomorrow';

        return 'Later';
    };
    const order: Bucket[] = ['Overdue', 'Today', 'Tomorrow', 'Later', 'Done'];
    const n = (b: Bucket) => rows.filter((r) => bucketOf(r) === b).length;
    const reload = () => {
        void qc.invalidateQueries({ queryKey: ['next-steps'] });
        void qc.invalidateQueries({ queryKey: ['contacts'] });
    };
    const setStatus = async (s: Row, status: 'done' | 'open') => {
        try {
            await api(`next-steps/${s.id}`, { method: 'PATCH', body: { status } });
            reload();
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };

    return (
        <Screen>
            <ScreenHead
                title="Follow-ups"
                sub="Every follow-up from chats, contacts and deals in one list. Resolving a chat or winning a deal doesn't complete them."
            >
                {can(P.ContactsUpdate) && (
                    <Btn primary onClick={() => setPicking(true)}>
                        + Add follow-up
                    </Btn>
                )}
            </ScreenHead>
            <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex overflow-hidden rounded-md border bg-card" role="group" aria-label="Whose follow-ups">
                    {(['mine', 'everyone'] as const).map((w) => (
                        <button
                            key={w}
                            type="button"
                            aria-pressed={who === w}
                            disabled={w === 'everyone' && meta?.can_see_everyone === false}
                            onClick={() => setWho(w)}
                            className={cn('px-2.5 py-[5px] text-[12.5px] font-medium text-ink-2 disabled:opacity-45', who === w && 'bg-foreground text-white')}
                        >
                            {w === 'mine' ? 'Mine' : 'Everyone'}
                        </button>
                    ))}
                </div>
                <label className="flex items-center gap-1.5 text-[13px] text-ink-2">
                    <input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} /> Show done
                </label>
                <span className="text-[13px] text-muted-foreground">
                    {order
                        .slice(0, 4)
                        .map((b) => `${b} ${n(b)}`)
                        .join(' · ')}
                </span>
            </div>

            {loading ? (
                <div className="grid gap-2">
                    <Skeleton className="h-14" />
                    <Skeleton className="h-14" />
                </div>
            ) : rows.length === 0 ? (
                <div className="rounded-[10px] border bg-card p-8 text-center text-[13px] text-muted-foreground">
                    <b className="block text-[14px] font-semibold text-foreground">Nothing to follow up</b>
                    Follow-ups added from a chat, a contact or a deal show up here.
                </div>
            ) : (
                order.map((b) => {
                    const xs = rows.filter((r) => bucketOf(r) === b).sort((x, y) => +new Date(x.due_at) - +new Date(y.due_at));
                    if (xs.length === 0) return null;

                    return (
                        <div key={b}>
                            <p
                                className={cn(
                                    'mt-1 mb-1.5 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase',
                                    b === 'Overdue' && 'text-bad',
                                )}
                            >
                                {b} · {xs.length}
                            </p>
                            {xs.map((s) => (
                                <div
                                    key={s.id}
                                    className={cn(
                                        'mb-1.5 flex flex-wrap items-center gap-3 rounded-lg border bg-card px-3 py-2.5',
                                        s.status === 'done' && 'opacity-60',
                                    )}
                                >
                                    <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-[13px]">
                                        <b className={cn('font-semibold', s.status === 'done' && 'line-through')}>{s.title}</b>
                                        {s.status === 'done' ? (
                                            <span className="text-[12px] text-muted-foreground">Done{s.done_at ? ` · ${whenFull(s.done_at, now)}` : ''}</span>
                                        ) : (
                                            <Due at={s.due_at} now={now} />
                                        )}
                                    </div>
                                    <div className="min-w-[180px] text-right text-[12.5px] text-ink-2">
                                        {s.contact && !s.contact.deleted ? (
                                            <Link
                                                href={`/contacts/${s.contact.id}`}
                                                onClick={(e) => {
                                                    if (!plainClick(e)) return;
                                                    e.preventDefault();
                                                    go(`/contacts/${s.contact!.id}`, 'forward');
                                                }}
                                                className="font-medium text-info hover:underline"
                                            >
                                                {s.contact.name}
                                            </Link>
                                        ) : (
                                            <span>{s.contact?.name ?? 'Deleted contact'}</span>
                                        )}
                                        <br />
                                        <span className="text-muted-foreground">
                                            {s.deal ? `Deal: ${s.deal.title}` : 'No deal linked'} · {s.assigned?.name ?? 'Unassigned'}
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {s.chat_id && (
                                            <Btn small onClick={() => router.push(`/inbox?c=${s.chat_id}${s.window_closed ? '&compose=template' : ''}`)}>
                                                Open chat
                                            </Btn>
                                        )}
                                        {s.deal && (
                                            <Btn small onClick={() => setDealId(s.deal!.id)}>
                                                Open deal
                                            </Btn>
                                        )}
                                        {s.status === 'done' ? (
                                            <Btn small onClick={() => void setStatus(s, 'open')}>
                                                Reopen
                                            </Btn>
                                        ) : (
                                            <>
                                                <Btn small onClick={() => setMoving(s)}>
                                                    Reschedule
                                                </Btn>
                                                <Btn small primary onClick={() => void setStatus(s, 'done')}>
                                                    Done
                                                </Btn>
                                            </>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    );
                })
            )}

            {moving && <StepFor contactId={moving.contact_id} step={moving} onClose={() => setMoving(null)} onDone={reload} />}
            {adding && <StepFor contactId={adding} step={null} onClose={() => setAdding(null)} onDone={reload} />}
            <ContactPicker
                title="Add follow-up: choose a contact"
                open={picking}
                onOpenChange={setPicking}
                onPick={(c) => {
                    setPicking(false);
                    setAdding(c.id);
                }}
            />
            {dealId && <DealFor id={dealId} onClose={() => setDealId(null)} />}
        </Screen>
    );
}

/** The follow-up form for one contact (its deals to link). */
function StepFor({ contactId, step, onClose, onDone }: { contactId: string; step: NextStep | null; onClose: () => void; onDone: () => void }) {
    const owners = useTeamOwners();
    const deals = useDeals(contactId);
    if (!deals.data) return null;

    return (
        <StepDialog
            contactId={contactId}
            deals={deals.data}
            currentDealId={step?.enquiry_id ?? deals.data.find((d) => d.open)?.id ?? null}
            step={step}
            open
            onOpenChange={(o) => {
                if (!o) {
                    onClose();
                    onDone();
                }
            }}
            owners={owners}
            defaultOwner={step?.assigned?.id ?? null}
        />
    );
}

/** "Open deal": the deal drawer, loaded by id. */
function DealFor({ id, onClose }: { id: string; onClose: () => void }) {
    const qc = useQueryClient();
    const owners = useTeamOwners();
    const deal = useQuery({ queryKey: ['enquiries', id], queryFn: () => api<{ data: Enquiry }>(`enquiries/${id}`).then((r) => r.data) });
    const [closing, setClosing] = useState<CrmStage | null>(null);
    const refresh = () => {
        void qc.invalidateQueries({ queryKey: ['enquiries'] });
        void qc.invalidateQueries({ queryKey: ['next-steps'] });
    };
    const move = async (d: Enquiry, st: CrmStage) => {
        if ((st.group ?? 'open') !== 'open') return setClosing(st);
        try {
            await api(`contacts/${d.contact_id}/stage`, {
                method: 'POST',
                body: { stage_id: st.id, version: d.stage_version, enquiry_id: d.id, via: 'contact' },
            });
            refresh();
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };

    return (
        <>
            <DealDrawer
                deal={deal.data ?? null}
                onClose={onClose}
                chatId={deal.data?.contact?.chat_id ?? null}
                onStage={(d, st) => void move(d, st)}
                owners={owners}
            />
            {closing && deal.data && (
                <CloseEnquiryDialog
                    enquiry={deal.data}
                    stage={closing}
                    open
                    onOpenChange={(o) => !o && setClosing(null)}
                    onDone={() => {
                        setClosing(null);
                        refresh();
                    }}
                />
            )}
        </>
    );
}

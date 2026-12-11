'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { useSession } from '@/components/app/session';
import { useTeamOwners } from '@/components/contacts/crm-fields';
import { CloseEnquiryDialog } from '@/components/contacts/enquiry-card';
import { useNow } from '@/components/inbox/conversation-list';
import { DealDrawer } from '@/components/inbox/deal-drawer';
import { NewDealDialog } from '@/components/inbox/inbox-dialogs';
import { Skeleton } from '@/components/ui/skeleton';
import { useFlip } from '@/hooks/use-flip';
import { useStaggerOnce } from '@/hooks/use-stagger-once';
import { api, errorMessage } from '@/lib/api';
import { P } from '@/lib/permissions';
import { useContact, useEnquiryBoard } from '@/lib/queries';
import type { Contact, CrmStage, Enquiry } from '@/lib/types';
import { cn } from '@/lib/utils';

import { ContactPicker } from './contact-picker';
import { aed, Btn, field, Screen, ScreenHead, StageChip, when, whenFull } from './ui';

/**
 * Contacts & CRM › Pipeline (prototype): your stages as columns with their count and AED total, Won and
 * Lost last (Show won and lost), "Lost in the last 30 days" by reason, search and deal owner. Drag a
 * card to move it; Won and Lost ask what they need. A card opens the deal drawer.
 */
export function PipelineScreen() {
    const { can } = useSession();
    const qc = useQueryClient();
    const now = useNow();
    const owners = useTeamOwners();
    const [search, setSearch] = useState('');
    const [q, setQ] = useState('');
    const [owner, setOwner] = useState('');
    const [closed, setClosed] = useState(true);
    const [drawer, setDrawer] = useState<Enquiry | null>(null);
    const [closing, setClosing] = useState<{ deal: Enquiry; stage: CrmStage } | null>(null);
    const [over, setOver] = useState<string | null>(null);
    const [picking, setPicking] = useState(false);
    const [dealFor, setDealFor] = useState<string | null>(null);
    useEffect(() => {
        const t = setTimeout(() => setQ(search.trim()), 200);
        return () => clearTimeout(t);
    }, [search]);
    const board = useEnquiryBoard({ owner: owner || null, search: q || null });
    const stages = board.data?.stages ?? [];
    const cols = stages.filter((s) => closed || (s.group ?? 'open') === 'open');
    // Cards glide to their new column when moved; the first load rises in once.
    const flip = useFlip();
    const stagger = useStaggerOnce(cols.some((s) => s.enquiries.length > 0));
    const stats = board.data?.stats;
    const all = stages.flatMap((s) => s.enquiries);
    const canMove = can(P.ContactsUpdate);

    const refresh = () => {
        void qc.invalidateQueries({ queryKey: ['enquiries'] });
        void qc.invalidateQueries({ queryKey: ['contacts'] });
    };
    const move = async (d: Enquiry, st: CrmStage) => {
        if (d.stage?.id === st.id) return;
        if ((st.group ?? 'open') !== 'open') return setClosing({ deal: d, stage: st });
        try {
            await api(`contacts/${d.contact_id}/stage`, {
                method: 'POST',
                body: { stage_id: st.id, version: d.stage_version, enquiry_id: d.id, via: 'leads' },
            });
            refresh();
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };

    return (
        <Screen>
            <ScreenHead
                title="Pipeline"
                sub={
                    stats
                        ? `${stats.open_count} open deal${stats.open_count === 1 ? '' : 's'} · ${aed(stats.open_value)} open value. Drag a card to move it. The columns are your stages from Manage stages.`
                        : ' '
                }
            >
                {canMove && (
                    <Btn primary onClick={() => setPicking(true)}>
                        + New deal
                    </Btn>
                )}
            </ScreenHead>
            <div className="flex flex-wrap items-center gap-2">
                <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search deal or contact"
                    aria-label="Search deals"
                    className={cn(field, 'min-w-[220px]')}
                />
                <select value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Deal owner" className={field}>
                    <option value="">All deal owners</option>
                    {owners.map((o) => (
                        <option key={o.id} value={o.id}>
                            {o.name}
                        </option>
                    ))}
                    <option value="none">No owner</option>
                </select>
                <label className="flex items-center gap-1.5 text-[13px] text-ink-2">
                    <input type="checkbox" checked={closed} onChange={(e) => setClosed(e.target.checked)} /> Show won and lost
                </label>
            </div>
            {stats?.lost_30d && stats.lost_30d.count > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-card px-3 py-2 text-[12.5px]">
                    <b className="mr-1.5 font-semibold">Lost in the last 30 days · {stats.lost_30d.count}</b>
                    {stats.lost_30d.reasons.map((r) => (
                        <span key={r.reason} className="rounded-full border bg-background px-2 py-0.5">
                            {r.reason.replace(/^Other: /, '“') + (r.reason.startsWith('Other: ') ? '”' : '')} · {r.count}
                        </span>
                    ))}
                </div>
            )}

            {board.isLoading ? (
                <div className="flex gap-3">
                    {[0, 1, 2, 3].map((i) => (
                        <Skeleton key={i} className="h-72 w-[260px]" />
                    ))}
                </div>
            ) : (
                <div ref={flip} className="flex items-start gap-3 overflow-x-auto pb-2">
                    {cols.map((s) => {
                        const group = s.group ?? 'open';

                        return (
                            <div
                                key={s.id}
                                onDragOver={(e) => {
                                    if (!canMove) return;
                                    e.preventDefault();
                                    setOver(s.id);
                                }}
                                onDragLeave={() => setOver((o) => (o === s.id ? null : o))}
                                onDrop={(e) => {
                                    e.preventDefault();
                                    setOver(null);
                                    const d = all.find((x) => x.id === e.dataTransfer.getData('text/plain'));
                                    if (d) void move(d, s);
                                }}
                                className={cn(
                                    'flex max-h-[calc(100dvh-290px)] w-[260px] flex-none flex-col rounded-[10px] bg-[#eef0ea]',
                                    over === s.id && 'outline-2 -outline-offset-2 outline-primary outline-dashed',
                                )}
                            >
                                <div className="flex items-baseline justify-between gap-2 px-3 pt-2.5 pb-1.5">
                                    <b className="flex items-center gap-1.5 text-[13px] font-semibold">
                                        {s.name}
                                        {group !== 'open' && <StageChip name={group} group={group} />}
                                    </b>
                                    <span className="text-[12px] whitespace-nowrap text-muted-foreground tabular-nums">
                                        {s.count} · {aed(s.value)}
                                    </span>
                                </div>
                                <div className={cn('flex min-h-[60px] flex-col gap-2 overflow-y-auto px-2 pt-1 pb-2.5', stagger)}>
                                    {s.enquiries.length === 0 && <p className="px-1 py-1.5 text-[12.5px] text-muted-foreground">No deals</p>}
                                    {s.enquiries.map((d) => (
                                        <DealCard key={d.id} deal={d} now={now} draggable={canMove} onOpen={() => setDrawer(d)} />
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
            {board.data?.truncated && (
                <p className="text-[12.5px] text-muted-foreground">Showing the 200 most recently active deals. Search or filter by owner to narrow it.</p>
            )}

            <DealDrawer
                deal={drawer ? (all.find((x) => x.id === drawer.id) ?? drawer) : null}
                onClose={() => setDrawer(null)}
                chatId={drawer?.contact?.chat_id ?? null}
                onStage={(d, st) => void move(d, st)}
                owners={owners}
            />
            {closing && (
                <CloseEnquiryDialog
                    enquiry={closing.deal}
                    stage={closing.stage}
                    open
                    onOpenChange={(o) => !o && setClosing(null)}
                    onDone={() => {
                        setClosing(null);
                        refresh();
                    }}
                />
            )}
            <ContactPicker
                title="New deal: choose a contact"
                open={picking}
                onOpenChange={setPicking}
                onPick={(c) => {
                    setPicking(false);
                    setDealFor(c.id);
                }}
            />
            {dealFor && <NewDealFor contactId={dealFor} owners={owners} onClose={() => setDealFor(null)} />}
        </Screen>
    );
}

function NewDealFor({ contactId, owners, onClose }: { contactId: string; owners: ReturnType<typeof useTeamOwners>; onClose: () => void }) {
    const contact = useContact(contactId).data as Contact | undefined;
    if (!contact) return null;

    return <NewDealDialog contact={contact} open onOpenChange={(o) => !o && onClose()} owners={owners} defaultOwner={contact.owner?.id ?? null} />;
}

/** A card: deal name, contact and value, owner and last activity, lost reason, source, next follow-up. */
function DealCard({ deal: d, now, draggable, onOpen }: { deal: Enquiry; now: number; draggable: boolean; onOpen: () => void }) {
    const [dragging, setDragging] = useState(false);
    const fu = d.next_step;
    const due = fu ? new Date(fu.due_at).getTime() : 0;
    const overdue = !!fu && due < now;
    const today = !!fu && !overdue && new Date(due).toDateString() === new Date(now).toDateString();

    return (
        <button
            type="button"
            data-flip={d.id}
            draggable={draggable}
            onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', d.id);
                setDragging(true);
            }}
            onDragEnd={() => setDragging(false)}
            onClick={onOpen}
            className={cn(
                'flex w-full cursor-grab flex-col gap-1 rounded-lg border bg-card px-2.5 py-[9px] text-left transition-[transform,box-shadow,opacity,border-color] duration-[120ms] ease-[var(--ease-out)] hover:border-[#c7cebc]',
                // Picked up: the card lifts (shadow, 1.02) as the drag starts; the original stays as a faint placeholder.
                draggable && 'active:scale-[1.02] active:cursor-grabbing active:shadow-[0_12px_28px_rgba(28,25,23,.15)]',
                dragging && 'opacity-40',
            )}
        >
            <b className="text-[13px] font-semibold">{d.title ?? `Deal ${d.number}`}</b>
            <span className="flex justify-between gap-1.5 text-[12px] text-ink-2">
                <span className="truncate">{d.contact?.name ?? '—'}</span>
                <span className="whitespace-nowrap">{d.value != null ? aed(d.value) : '—'}</span>
            </span>
            <span className="flex justify-between gap-1.5 text-[12px] text-muted-foreground">
                <span className="truncate">{d.owner?.name ?? 'No owner'}</span>
                <span>{d.last_activity_at ? when(d.last_activity_at, now) : ''}</span>
            </span>
            {d.group === 'lost' && d.lost_reason && <span className="text-[12px] text-bad">Lost: {d.lost_reason}</span>}
            <span className="text-[12px] text-muted-foreground" title="Where the deal came from">
                {d.source_label || 'No tracked source'}
            </span>
            <span className={cn('text-[12px] text-muted-foreground', overdue && 'font-semibold text-bad', today && 'font-semibold text-warn')}>
                {fu ? `${fu.title} · ${overdue ? 'Overdue · ' : ''}${whenFull(fu.due_at, now)}` : 'No follow-up'}
            </span>
        </button>
    );
}

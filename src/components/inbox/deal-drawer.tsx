'use client';

import { useQueryClient } from '@tanstack/react-query';
import { CheckIcon, MessageCircleIcon, PencilIcon, RotateCcwIcon } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { useSession } from '@/components/app/session';
import { EnquiryEditDialog, invalidateEnquiry } from '@/components/contacts/enquiry-card';
import { Kv } from '@/components/inbox/inbox-dialogs';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { api, errorMessage } from '@/lib/api';
import { fmtDay, fmtMoney, fmtWhen } from '@/lib/inbox';
import { P } from '@/lib/permissions';
import { type Assignee, useNextSteps, useStageHistory, useStages } from '@/lib/queries';
import type { CrmStage, Enquiry } from '@/lib/types';
import { noteCrmUse } from '@/lib/presence';
import { cn } from '@/lib/utils';

/**
 * One deal drawer (Inbox and CRM handoff VII.2), the same from the Inbox, the pipeline and the contact
 * record: the deal's name, stage with Move to and the full stage list, the lost reason when lost,
 * source, value, deal owner, its follow-ups with Done and Reopen, Open chat and the deal's history.
 * Esc closes it; on phones it is a bottom sheet.
 */
export function DealDrawer({
    deal,
    onClose,
    chatId,
    active = false,
    onMakeActive,
    onStage,
}: {
    deal: Enquiry | null;
    onClose: () => void;
    /** The chat to open from the drawer (absent: the deal's own chat, if any). */
    chatId?: string | null;
    /** This deal is the chat's active deal. */
    active?: boolean;
    onMakeActive?: (deal: Enquiry) => void;
    /** A stage was chosen; Won and Lost open their sheet (reference, lost reason). */
    onStage: (deal: Enquiry, stage: CrmStage) => void;
    owners?: Assignee[];
}) {
    const { can } = useSession();
    const qc = useQueryClient();
    const stages = useStages(!!deal);
    const steps = useNextSteps(deal?.contact_id ?? null, true);
    const history = useStageHistory(deal?.contact_id, !!deal);
    const [editing, setEditing] = useState(false);
    useEffect(() => {
        if (deal) noteCrmUse('drawer');
    }, [deal]);
    const list = (stages.data ?? []).filter((s) => !s.archived).sort((a, b) => a.position - b.position);
    const openStages = list.filter((s) => (s.group ?? 'open') === 'open');
    const won = list.find((s) => s.group === 'won');
    const flow = [...openStages, ...(won ? [won] : [])];
    const next = deal?.open ? (flow[flow.findIndex((s) => s.id === deal.stage?.id) + 1] ?? (deal.stage ? null : flow[0])) : null;
    const mine = (steps.data ?? []).filter((s) => s.enquiry_id === deal?.id && s.status !== 'cancelled');
    const events = (history.data ?? []).filter((e) => e.enquiry_id === deal?.id);
    const canMove = can(P.StagesChange) || can(P.InboxReply);
    const canEdit = can(P.ContactsUpdate);
    const setStep = async (id: string, status: 'done' | 'open') => {
        try {
            await api(`next-steps/${id}`, { method: 'PATCH', body: { status } });
            if (deal) invalidateEnquiry(qc, deal.contact_id);
            toast.success(status === 'done' ? 'Follow-up done' : 'Follow-up reopened');
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };

    return (
        <Sheet open={!!deal} onOpenChange={(o) => !o && onClose()}>
            <SheetContent className="sm:max-w-md">
                {deal && (
                    <>
                        <SheetHeader className="border-b px-5 pt-5 pb-3">
                            <SheetTitle className="flex items-center gap-2 pr-8 text-[18px]" dir="auto">
                                <span className="min-w-0 truncate">{deal.title ?? `Deal ${deal.number}`}</span>
                                {canEdit && (
                                    <Button
                                        size="icon-sm"
                                        variant="ghost"
                                        onClick={() => setEditing(true)}
                                        aria-label="Edit name, value and owner"
                                        title="Edit"
                                    >
                                        <PencilIcon />
                                    </Button>
                                )}
                            </SheetTitle>
                            <SheetDescription className="flex flex-wrap items-center gap-1.5">
                                <span
                                    className={cn(
                                        'inline-flex h-6 items-center rounded-full border px-2 text-[12px] font-semibold',
                                        deal.group === 'won' && 'border-good/30 bg-good-bg text-good',
                                        deal.group === 'lost' && 'bg-muted text-muted-foreground',
                                    )}
                                >
                                    {deal.stage?.name ?? 'No stage'}
                                </span>
                                {active && <span className="text-[12px] text-brand-600">Active deal of this chat</span>}
                            </SheetDescription>
                        </SheetHeader>
                        <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto px-5 py-4 text-[13px]">
                            {canMove && (
                                <div className="flex flex-wrap items-center gap-2">
                                    {next && (
                                        <Button size="sm" onClick={() => onStage(deal, next)}>
                                            Move to {next.name} →
                                        </Button>
                                    )}
                                    <Select
                                        value={deal.stage?.id ?? ''}
                                        onValueChange={(id) => {
                                            const st = list.find((s) => s.id === id);
                                            if (st) onStage(deal, st);
                                        }}
                                    >
                                        <SelectTrigger size="sm" className="w-44" aria-label="Stage">
                                            <SelectValue placeholder="Choose a stage" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {list.map((s) => (
                                                <SelectItem key={s.id} value={s.id}>
                                                    {s.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <Link href="/settings/pipeline" className="text-[12px] text-muted-foreground underline-offset-2 hover:underline">
                                        Manage stages
                                    </Link>
                                </div>
                            )}
                            <div className="rounded-lg border px-3">
                                {deal.group === 'lost' && <Kv k="Lost because" v={deal.lost_reason?.replace(/^Other: /, '') ?? 'No reason recorded'} />}
                                <Kv k="Value" v={deal.value === null ? 'Not set' : fmtMoney(deal.value, deal.value_period)} />
                                <Kv k="Deal owner" v={deal.owner?.name ?? 'No owner'} />
                                <Kv k="Source" v={deal.source_label || 'No tracked source'} />
                                <Kv k="Created" v={fmtDay(deal.started_at)} />
                            </div>
                            <section>
                                <p className="mb-1.5 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">Follow-ups ({mine.length})</p>
                                {mine.length === 0 && <p className="text-muted-foreground">No follow-ups for this deal.</p>}
                                <ul className="grid gap-1.5">
                                    {mine.map((s) => (
                                        <li key={s.id} className="flex items-center gap-2 rounded-lg border px-3 py-2">
                                            <span className="min-w-0 flex-1">
                                                <b className={cn('block font-semibold', s.status === 'done' && 'text-muted-foreground line-through')}>
                                                    {s.title || s.type_label}
                                                </b>
                                                <small className="block text-[11px] text-muted-foreground">
                                                    {fmtWhen(s.due_at)} · {s.assigned?.name.split(' ')[0] ?? ''}
                                                </small>
                                            </span>
                                            {canEdit &&
                                                (s.status === 'done' ? (
                                                    <Button size="sm" variant="outline" onClick={() => void setStep(s.id, 'open')}>
                                                        <RotateCcwIcon /> Reopen
                                                    </Button>
                                                ) : (
                                                    <Button size="sm" variant="outline" onClick={() => void setStep(s.id, 'done')}>
                                                        <CheckIcon /> Done
                                                    </Button>
                                                ))}
                                        </li>
                                    ))}
                                </ul>
                            </section>
                            <section>
                                <p className="mb-1.5 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">History</p>
                                <ol className="grid gap-1.5 border-l-2 border-line-2 pl-3">
                                    {events.length === 0 && <li className="text-muted-foreground">No stage changes yet</li>}
                                    {events.map((e) => (
                                        <li key={e.id}>
                                            {e.from ? `${e.from.name} → ` : ''}
                                            {e.to?.name ?? 'No stage'}
                                            {e.reason ? ` · ${e.reason.replace(/^Other: /, '')}` : ''}
                                            <small className="block text-[11px] text-muted-foreground">
                                                {e.changed_by ?? 'Automatically'} · {fmtWhen(e.changed_at)}
                                            </small>
                                        </li>
                                    ))}
                                </ol>
                            </section>
                        </div>
                        <div className="flex flex-wrap gap-2 border-t px-5 py-3">
                            {chatId !== undefined && chatId !== null && (
                                <Button size="sm" variant="outline" asChild>
                                    <Link href={`/inbox?c=${chatId}`} onClick={onClose}>
                                        <MessageCircleIcon /> Open chat
                                    </Link>
                                </Button>
                            )}
                            {deal.open && !active && onMakeActive && (
                                <Button size="sm" onClick={() => onMakeActive(deal)}>
                                    Make active
                                </Button>
                            )}
                        </div>
                        {editing && <EnquiryEditDialog enquiry={deal} open onOpenChange={setEditing} />}
                    </>
                )}
            </SheetContent>
        </Sheet>
    );
}

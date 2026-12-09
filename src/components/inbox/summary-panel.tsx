'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { IdentityLine, PHONE_SOURCE_LABEL, phoneHidden, PhoneHidden, TechnicalIds } from '@/components/contacts/phone-hidden';
import { useSession } from '@/components/app/session';
import { CloseEnquiryDialog, EnquiryEditDialog, invalidateEnquiry, useMoveEnquiry } from '@/components/contacts/enquiry-card';
import { RecordConsentDialog } from '@/components/contacts/record-consent-dialog';
import { Btn, Due, Lnk, StageChip } from '@/components/crm/ui';
import { ContactOrders } from '@/components/inbox/contact-orders';
import { DealDrawer } from '@/components/inbox/deal-drawer';
import { EditContactDialog, NewDealDialog, StepDialog } from '@/components/inbox/inbox-dialogs';
import { RingAvatar } from '@/components/inbox/window-ring';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useStored } from '@/hooks/use-stored';
import { api, errorMessage } from '@/lib/api';
import { contactSource } from '@/lib/format';
import { fmtMoney, fmtPhone, fmtWhen } from '@/lib/inbox';
import { P } from '@/lib/permissions';
import { noteCrmUse } from '@/lib/presence';
import {
    type Assignee,
    keys,
    pinChatDeal,
    requestConsent,
    updateContactRecord,
    useContactFields,
    useConversationEvents,
    useConversationNotes,
    useInboxTeams,
    useNextSteps,
    useResolutions,
    useStages,
    useTags,
} from '@/lib/queries';
import type { Conversation, CrmStage, Enquiry, NextStep } from '@/lib/types';
import { cn } from '@/lib/utils';

import { eventText, WaitAlertsSection } from './context-panel';

type Tab = 'contact' | 'notes' | 'history';
const label = 'flex items-center justify-between gap-2 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase';
const card = 'flex flex-col gap-1.5 rounded-[10px] border bg-card px-3 py-2.5';

/**
 * The Inbox right panel on a computer (prototype): a summary that is always visible (who, which deal,
 * what next), then Contact / Notes / History. Everything saves to the same contact, deal and follow-ups
 * as Contacts & CRM; none of it changes the chat, its reply state or the WhatsApp window.
 */
export function SummaryPanel({ c, now, owners, onWriteNote }: { c: Conversation; now: number; owners: Assignee[]; onWriteNote?: () => void }) {
    const { feature } = useSession();
    const contact = c.contact;
    const [tab, setTab] = useStored<Tab>('engage.inbox.panel-tab', 'contact');
    const notesOn = feature('internal_notes').enabled;
    const notes = useConversationNotes(c.id, notesOn);
    const events = useConversationEvents(c.id);
    useEffect(() => {
        noteCrmUse('panel');
    }, []);
    if (!contact) return null;
    const tabs: [Tab, string][] = [
        ['contact', 'Contact'],
        ...(notesOn ? [['notes', `Notes${notes.data?.length ? ` ${notes.data.length}` : ''}`] as [Tab, string]] : []),
        ['history', `History${events.data?.length ? ` ${events.data.length}` : ''}`],
    ];
    const current = tabs.some(([k]) => k === tab) ? tab : 'contact';

    return (
        <div className="flex flex-col">
            <div className="flex flex-col gap-2.5 border-b px-3.5 pt-3.5 pb-3">
                <Who c={c} now={now} />
                <DealCard c={c} owners={owners} />
                <FollowUpCard c={c} now={now} owners={owners} />
            </div>
            <div role="tablist" aria-label="Customer details" className="flex border-b px-2">
                {tabs.map(([k, t]) => (
                    <button
                        key={k}
                        type="button"
                        role="tab"
                        aria-selected={current === k}
                        onClick={() => setTab(k)}
                        className={cn(
                            '-mb-px flex-1 border-b-2 border-transparent px-2 py-2.5 text-[13px] font-medium text-muted-foreground hover:text-foreground',
                            current === k && 'border-foreground font-semibold text-foreground',
                        )}
                    >
                        {t}
                    </button>
                ))}
            </div>
            <div className="flex flex-col gap-4 px-3.5 py-3.5 text-[13px]">
                {current === 'contact' ? (
                    <ContactTab c={c} />
                ) : current === 'notes' ? (
                    <section className="flex flex-col gap-2">
                        <h4 className={label}>
                            Internal notes
                            {onWriteNote && (
                                <Lnk className="text-[12.5px] tracking-normal normal-case" onClick={onWriteNote}>
                                    + Write a note
                                </Lnk>
                            )}
                        </h4>
                        {(notes.data ?? []).length === 0 ? (
                            <p className="text-[12.5px] text-muted-foreground">No notes yet. Notes are only seen by your team.</p>
                        ) : (
                            [...(notes.data ?? [])]
                                .sort((a, b) => +new Date(b.created_at ?? 0) - +new Date(a.created_at ?? 0))
                                .map((n) => (
                                    <div key={n.id} className="rounded-lg border border-dashed border-[#e2b566] bg-[#fff4e0] px-2.5 py-2">
                                        <p className="text-[11px] font-semibold text-[#a85f00]">
                                            {n.author}
                                            {n.created_at ? ` · ${fmtWhen(n.created_at, now)}` : ''}
                                        </p>
                                        <p className="whitespace-pre-wrap" dir="auto">
                                            {n.body}
                                        </p>
                                    </div>
                                ))
                        )}
                    </section>
                ) : (
                    <HistoryTab c={c} now={now} />
                )}
            </div>
        </div>
    );
}

function Who({ c, now }: { c: Conversation; now: number }) {
    const { can } = useSession();
    const router = useRouter();
    const qc = useQueryClient();
    const contact = c.contact!;
    const saved = !!contact.name;

    return (
        <div className="flex items-start gap-2.5">
            <RingAvatar name={contact.display_name} expiresAt={c.window.expires_at} className="size-11 text-[14px]" now={now} />
            <div className="min-w-0 flex-1">
                <b className="flex min-w-0 flex-wrap items-center gap-1.5 text-[15px] font-semibold" dir="auto">
                    <span className="truncate">{contact.display_name}</span>
                    {c.deal?.returning_customer && (
                        <span className="rounded bg-good-bg px-1.5 text-[11px] font-semibold text-good" title="Has a Won deal">
                            Returning customer
                        </span>
                    )}
                </b>
                <span className="block text-[12.5px] text-muted-foreground">
                    <IdentityLine contact={contact} fallback="No phone" /> · Contact owner {contact.owner?.name ?? 'none'}
                </span>
                {!saved && contact.profile_name && (
                    <span className="block text-[12px] text-muted-foreground">
                        From WhatsApp profile · not saved
                        {can(P.ContactsUpdate) && (
                            <>
                                {' · '}
                                <Lnk
                                    onClick={async () => {
                                        try {
                                            await updateContactRecord(contact.id, { name: contact.profile_name });
                                            void qc.invalidateQueries({ queryKey: keys.conversation(c.id) });
                                            toast.success('Name saved to contacts.');
                                        } catch (e) {
                                            toast.error(errorMessage(e));
                                        }
                                    }}
                                >
                                    Save name
                                </Lnk>
                            </>
                        )}
                    </span>
                )}
            </div>
            {can(P.ContactsView) && (
                <Lnk className="shrink-0 text-[13px]" onClick={() => router.push(`/contacts/${contact.id}`)}>
                    Open record
                </Lnk>
            )}
        </div>
    );
}

function useDeals(contactId: string) {
    return useQuery({
        queryKey: ['contacts', contactId, 'enquiries'],
        queryFn: () => api<{ data: Enquiry[] }>(`contacts/${contactId}/enquiries`).then((r) => r.data),
    });
}

/** Active deal: the one pinned to this chat if still open, otherwise the open deal updated last. Never Won or Lost. */
function DealCard({ c, owners }: { c: Conversation; owners: Assignee[] }) {
    const { can, membership } = useSession();
    const qc = useQueryClient();
    const contact = c.contact!;
    const deals = useDeals(contact.id);
    const stages = useStages(true);
    const all = deals.data ?? [];
    const d = all.find((e) => e.id === c.deal?.active_deal?.id && e.open) ?? null;
    const open = all.filter((x) => x.open);
    const closed = all.filter((x) => !x.open);
    const pipe = useMemo(() => {
        const list = (stages.data ?? []).filter((s) => !s.archived);

        return [...list.filter((s) => (s.group ?? 'open') === 'open').sort((a, b) => a.position - b.position), ...list.filter((s) => s.group === 'won')];
    }, [stages.data]);
    const lost = (stages.data ?? []).find((s) => s.group === 'lost' && !s.archived) ?? null;
    const [drawer, setDrawer] = useState<Enquiry | null>(null);
    const [closing, setClosing] = useState<{ deal: Enquiry; stage: CrmStage } | null>(null);
    const [adding, setAdding] = useState(false);
    const [editing, setEditing] = useState(false);
    const move = useMoveEnquiry(d ?? ({ contact_id: contact.id, id: '', stage_version: 0 } as Enquiry), 'chat');
    const canMove = can(P.StagesChange) || can(P.InboxReply);
    const canEdit = can(P.ContactsUpdate);
    const refresh = () => invalidateEnquiry(qc, contact.id);
    const next = d ? (pipe[pipe.findIndex((s) => s.id === d.stage?.id) + 1] ?? (d.stage ? null : pipe[0])) : null;

    const goStage = async (deal: Enquiry, st: CrmStage) => {
        if (deal.stage?.id === st.id || !canMove) return;
        if ((st.group ?? 'open') !== 'open') return setClosing({ deal, stage: st });
        try {
            if (deal.id === d?.id) await move.mutateAsync({ stageId: st.id });
            else {
                await api(`contacts/${contact.id}/stage`, {
                    method: 'POST',
                    body: { stage_id: st.id, version: deal.stage_version, enquiry_id: deal.id, via: 'chat' },
                });
                refresh();
            }
            toast.success(`Moved to ${st.name}`);
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };
    const makeActive = async (x: Enquiry) => {
        try {
            await pinChatDeal(c.id, x.id);
            refresh();
            void qc.invalidateQueries({ queryKey: keys.conversation(c.id) });
            toast.success(`${x.title ?? `Deal ${x.number}`} is now the active deal for this chat.`);
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };

    return (
        <div className={card}>
            <div className={label}>
                Active deal
                {open.length > 1 ? (
                    <DropdownMenu>
                        <DropdownMenuTrigger className="text-[12.5px] font-medium tracking-normal text-info normal-case hover:underline">
                            {open.length} open deals ▾
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-64">
                            {open.map((x) => (
                                <DropdownMenuItem key={x.id} onSelect={() => (x.id === d?.id ? setDrawer(x) : void makeActive(x))}>
                                    <span className="min-w-0 flex-1 truncate">{x.title ?? `Deal ${x.number}`}</span>
                                    <span className="text-[11px] text-muted-foreground">{x.id === d?.id ? 'Active' : 'Make active'}</span>
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                ) : (
                    !d &&
                    closed.length > 0 && (
                        <DropdownMenu>
                            <DropdownMenuTrigger className="text-[12.5px] font-medium tracking-normal text-info normal-case hover:underline">
                                {closed.length} closed deal{closed.length > 1 ? 's' : ''}
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-64">
                                {closed.map((x) => (
                                    <DropdownMenuItem key={x.id} onSelect={() => setDrawer(x)}>
                                        <span className="min-w-0 flex-1 truncate">{x.title ?? `Deal ${x.number}`}</span>
                                        <span className="text-[11px] text-muted-foreground">{x.stage?.name}</span>
                                    </DropdownMenuItem>
                                ))}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )
                )}
            </div>
            {!d ? (
                <>
                    <p className="text-[13px] text-muted-foreground">{deals.isLoading ? 'Loading…' : 'No open deal linked to this chat.'}</p>
                    {canEdit && (
                        <div>
                            <Btn small onClick={() => setAdding(true)}>
                                + Add deal
                            </Btn>
                        </div>
                    )}
                </>
            ) : (
                <>
                    <b className="text-[14px] font-semibold" dir="auto">
                        {d.title ?? `Deal ${d.number}`}
                    </b>
                    <span className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-ink-2">
                        <StageChip name={d.stage?.name ?? 'No stage'} group={d.group} />
                        <span>{d.value === null ? 'No value yet' : fmtMoney(d.value, d.value_period)}</span>
                        <span>· {d.owner?.name ?? 'No owner'}</span>
                    </span>
                    <span className="text-[12px] text-muted-foreground">Source: {d.source_label || 'No tracked source'}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        {canMove && next && (
                            <Btn small primary onClick={() => void goStage(d, next)}>
                                Move to {next.name} →
                            </Btn>
                        )}
                        <Btn small onClick={() => setDrawer(d)}>
                            View deal
                        </Btn>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Btn small aria-label="Deal actions" title="Deal actions">
                                    ⋯
                                </Btn>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56">
                                {canMove && (
                                    <>
                                        <DropdownMenuLabel className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                                            Move to
                                        </DropdownMenuLabel>
                                        {[...pipe, ...(lost ? [lost] : [])].map((st) => (
                                            <DropdownMenuItem key={st.id} disabled={st.id === d.stage?.id} onSelect={() => void goStage(d, st)}>
                                                {st.name}
                                                {st.id === d.stage?.id ? ' · now' : ''}
                                            </DropdownMenuItem>
                                        ))}
                                        <DropdownMenuSeparator />
                                    </>
                                )}
                                {canEdit && <DropdownMenuItem onSelect={() => setEditing(true)}>Edit deal</DropdownMenuItem>}
                                {canEdit && <DropdownMenuItem onSelect={() => setAdding(true)}>New deal</DropdownMenuItem>}
                                {can(P.SettingsManage) && (
                                    <DropdownMenuItem asChild>
                                        <Link href="/settings/pipeline">Manage stages</Link>
                                    </DropdownMenuItem>
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </span>
                </>
            )}
            {adding && (
                <NewDealDialog contact={contact} open onOpenChange={setAdding} owners={owners} defaultOwner={c.assigned_membership_id ?? membership.id} />
            )}
            {d && editing && <EnquiryEditDialog enquiry={d} open onOpenChange={setEditing} />}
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
            <DealDrawer
                deal={drawer ? (all.find((x) => x.id === drawer.id) ?? drawer) : null}
                onClose={() => setDrawer(null)}
                chatId={c.id}
                active={drawer?.id === d?.id}
                onMakeActive={(x) => void makeActive(x)}
                onStage={(x, st) => void goStage(x, st)}
                owners={owners}
            />
        </div>
    );
}

function FollowUpCard({ c, now, owners }: { c: Conversation; now: number; owners: Assignee[] }) {
    const { can, membership } = useSession();
    const qc = useQueryClient();
    const contact = c.contact!;
    const steps = useNextSteps(contact.id);
    const deals = useDeals(contact.id);
    const [editing, setEditing] = useState<{ step: NextStep | null } | null>(null);
    const list = (steps.data ?? []).filter((s) => s.status === 'open').sort((a, b) => +new Date(a.due_at) - +new Date(b.due_at));
    const f = list[0];
    const canEdit = can(P.ContactsUpdate);
    const activeDeal = c.deal?.active_deal?.id ?? null;
    const dealName = (id: string | null) => (id ? ((deals.data ?? []).find((x) => x.id === id)?.title ?? 'A deal') : null);
    const done = async (s: NextStep) => {
        try {
            await api(`next-steps/${s.id}`, { method: 'PATCH', body: { status: 'done' } });
            invalidateEnquiry(qc, contact.id);
            void qc.invalidateQueries({ queryKey: ['inbox', 'events'] });
            void qc.invalidateQueries({ queryKey: ['next-steps'] });
            toast.success('Done. Pick the next follow-up when you know it.');
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };

    return (
        <div className={card}>
            <div className={label}>
                Next follow-up
                {list.length > 1 && (
                    <DropdownMenu>
                        <DropdownMenuTrigger className="text-[12.5px] font-medium tracking-normal text-info normal-case hover:underline">
                            {list.length} open
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-64">
                            {list.map((s) => (
                                <DropdownMenuItem key={s.id} disabled={!canEdit} onSelect={() => setEditing({ step: s })}>
                                    <span className="min-w-0 flex-1 truncate">{s.title || s.type_label}</span>
                                    <span className="text-[11px] text-muted-foreground">{fmtWhen(s.due_at, now)}</span>
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                )}
            </div>
            {f ? (
                <>
                    <b className="text-[13.5px] font-semibold">{f.title || f.type_label}</b>
                    <span className="text-[12.5px]">
                        <Due at={f.due_at} now={now} /> <span className="text-muted-foreground">· {f.assigned?.name ?? 'Unassigned'}</span>
                    </span>
                    <span className="text-[12px] text-muted-foreground">{dealName(f.enquiry_id) ? `Deal: ${dealName(f.enquiry_id)}` : 'No deal linked'}</span>
                    {canEdit && (
                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Btn small onClick={() => void done(f)}>
                                Mark done
                            </Btn>
                            <Btn small onClick={() => setEditing({ step: f })}>
                                Reschedule
                            </Btn>
                            <Lnk className="ml-1 text-[13px]" onClick={() => setEditing({ step: null })}>
                                + Add follow-up
                            </Lnk>
                        </span>
                    )}
                </>
            ) : (
                <>
                    <p className="text-[13px] text-muted-foreground">{steps.isLoading ? 'Loading…' : 'Nothing scheduled.'}</p>
                    {canEdit && (
                        <div>
                            <Btn small onClick={() => setEditing({ step: null })}>
                                + Add follow-up
                            </Btn>
                        </div>
                    )}
                </>
            )}
            {editing && deals.data && (
                <StepDialog
                    contactId={contact.id}
                    deals={deals.data}
                    currentDealId={editing.step?.enquiry_id ?? activeDeal}
                    step={editing.step}
                    open
                    onOpenChange={(o) => !o && setEditing(null)}
                    owners={owners}
                    defaultOwner={editing.step?.assigned?.id ?? c.assigned_membership_id ?? membership.id}
                />
            )}
        </div>
    );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
    return (
        <div className="flex items-baseline justify-between gap-3 py-[3px]">
            <span className="shrink-0 text-muted-foreground">{k}</span>
            <span className="min-w-0 text-right break-words">{children}</span>
        </div>
    );
}

const NO_TEAM = '__no_team__';

function ContactTab({ c }: { c: Conversation }) {
    const { can } = useSession();
    const qc = useQueryClient();
    const contact = c.contact!;
    const fields = useContactFields(true);
    const tags = useTags(true);
    const teams = useInboxTeams();
    const [more, setMore] = useState(false);
    const [recording, setRecording] = useState<'opted_in' | 'opted_out' | null>(null);
    const [editing, setEditing] = useState(false);
    const refresh = () => {
        void qc.invalidateQueries({ queryKey: keys.conversation(c.id) });
        void qc.invalidateQueries({ queryKey: keys.conversationsAll });
        void qc.invalidateQueries({ queryKey: ['contacts'] });
    };
    const ask = useMutation({
        mutationFn: () => requestConsent(c.id),
        onSuccess: () => {
            toast.success('Opt-in request sent. Consent changes only if they tap Yes.');
            refresh();
            void qc.invalidateQueries({ queryKey: keys.thread(c.id) });
        },
        onError: (e) => toast.error(errorMessage(e)),
    });
    const setTags = async (next: string[]) => {
        try {
            await updateContactRecord(contact.id, { tags: next });
            refresh();
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };
    const shown = (fields.data ?? []).filter((f) => f.show_in_inbox).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const visible = more ? shown : shown.slice(0, 6);
    const value = (v: unknown) =>
        v === null || v === undefined || v === '' ? null : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : Array.isArray(v) ? v.join(', ') : String(v);
    const consent = contact.consent_state === 'opted_in' ? 'Opted in' : contact.consent_state === 'opted_out' ? 'Opted out' : 'Unknown';
    const tone = (st: string) => (st === 'opted_in' ? 'bg-good-bg text-good' : st === 'opted_out' ? 'bg-bad-bg text-bad' : 'border bg-background text-ink-2');
    const canAsk = (c.window.replies_allowed ?? c.window.open) && contact.consent_state !== 'opted_out';
    const team = (teams.data ?? []).find((t) => t.id === c.assigned_team_id);

    return (
        <>
            <section>
                <h4 className={cn(label, 'mb-1.5')}>
                    Key fields
                    {can(P.SettingsManage) && (
                        <Link href="/settings/fields" className="text-[12.5px] font-medium tracking-normal text-info normal-case hover:underline">
                            Choose fields
                        </Link>
                    )}
                </h4>
                {shown.length === 0 && <p className="text-[12.5px] text-muted-foreground">No fields are shown in the Inbox yet.</p>}
                {visible.map((f) => {
                    const v = value(contact.attributes?.[f.key]);

                    return (
                        <Row key={f.id} k={f.label}>
                            {v ?? (f.required ? <span className="font-semibold text-warn">Missing</span> : <span className="text-muted-foreground">—</span>)}
                        </Row>
                    );
                })}
                {shown.length > 6 && (
                    <Lnk className="mt-1 text-[12.5px]" onClick={() => setMore(!more)}>
                        {more ? 'Show fewer' : `Show ${shown.length - 6} more`}
                    </Lnk>
                )}
            </section>

            <section>
                <h4 className={cn(label, 'mb-1.5')}>
                    Contact details
                    {can(P.ContactsUpdate) && (
                        <Lnk className="text-[12.5px] tracking-normal normal-case" onClick={() => setEditing(true)}>
                            Edit
                        </Lnk>
                    )}
                </h4>
                <Row k="Phone">
                    {contact.phone ? fmtPhone(contact.phone) : phoneHidden(contact) ? <PhoneHidden /> : <span className="text-muted-foreground">Not set</span>}
                </Row>
                {contact.username && <Row k="WhatsApp username">@{contact.username}</Row>}
                {contact.phone && contact.phone_source && <Row k="Phone source">{PHONE_SOURCE_LABEL[contact.phone_source] ?? contact.phone_source}</Row>}
                <Row k="WhatsApp number">{c.phone_number?.verified_name ?? c.phone_number?.display_phone_number ?? '—'}</Row>
                <Row k="Source">{contactSource(contact.source, contact.source_detail)}</Row>
                <Row k="Chat assigned to">{c.assigned_name ?? 'Unassigned'}</Row>
                <Row k="Contact owner">{contact.owner?.name ?? 'None'}</Row>
                {((teams.data ?? []).length > 0 || c.assigned_team_id) && (
                    <Row k="Team">
                        {can(P.InboxAssign) ? (
                            <select
                                aria-label="Team"
                                value={c.assigned_team_id ?? NO_TEAM}
                                onChange={async (e) => {
                                    try {
                                        await api(`conversations/${c.id}`, {
                                            method: 'PATCH',
                                            body: { assigned_team_id: e.target.value === NO_TEAM ? null : e.target.value },
                                        });
                                        refresh();
                                    } catch (err) {
                                        toast.error(errorMessage(err));
                                    }
                                }}
                                className="max-w-40 rounded border bg-card px-1 py-0.5 text-[12.5px]"
                            >
                                <option value={NO_TEAM}>No team</option>
                                {(teams.data ?? []).map((t) => (
                                    <option key={t.id} value={t.id}>
                                        {t.name}
                                    </option>
                                ))}
                            </select>
                        ) : (
                            (team?.name ?? 'No team')
                        )}
                    </Row>
                )}
                <TechnicalIds ids={contact.technical_ids} />
            </section>

            <section>
                <h4 className={cn(label, 'mb-1.5')}>
                    Tags
                    {can(P.ContactsUpdate) && (
                        <DropdownMenu>
                            <DropdownMenuTrigger className="text-[12.5px] font-medium tracking-normal text-info normal-case hover:underline">
                                + Add
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="max-h-72 w-48 overflow-y-auto">
                                {(tags.data ?? []).filter((t) => !contact.tags.includes(t.name)).length === 0 && (
                                    <p className="px-2 py-1.5 text-[12.5px] text-muted-foreground">No other tags. Create tags in Contacts & CRM.</p>
                                )}
                                {(tags.data ?? [])
                                    .filter((t) => !contact.tags.includes(t.name))
                                    .map((t) => (
                                        <DropdownMenuItem key={t.name} onSelect={() => void setTags([...contact.tags, t.name])}>
                                            {t.name}
                                        </DropdownMenuItem>
                                    ))}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}
                </h4>
                <div className="flex flex-wrap gap-1.5">
                    {contact.tags.length === 0 && <span className="text-[12.5px] text-muted-foreground">No tags</span>}
                    {contact.tags.map((t) => (
                        <span key={t} className="inline-flex items-center gap-1 rounded-full border bg-background py-0.5 pr-1 pl-2 text-[12px]">
                            {t}
                            {can(P.ContactsUpdate) && (
                                <button
                                    type="button"
                                    aria-label={`Remove tag ${t}`}
                                    title="Remove tag"
                                    className="rounded px-0.5 text-muted-foreground hover:text-foreground"
                                    onClick={() => void setTags(contact.tags.filter((x) => x !== t))}
                                >
                                    ×
                                </button>
                            )}
                        </span>
                    ))}
                </div>
            </section>

            <section className="flex flex-col gap-1.5">
                <h4 className={label}>
                    Marketing consent
                    <span className={cn('rounded px-1.5 py-px text-[11px] font-semibold tracking-normal normal-case', tone(contact.consent_state))}>
                        {consent}
                    </span>
                </h4>
                {(contact.consents ?? []).length > 1 &&
                    (contact.consents ?? []).map((n) => (
                        <Row key={n.phone_number_id} k={n.name ?? n.number ?? 'WhatsApp number'}>
                            <span className={cn('rounded px-1.5 py-px text-[11px] font-semibold', tone(n.state))}>
                                {n.state === 'opted_in' ? 'Opted in' : n.state === 'opted_out' ? 'Opted out' : 'Unknown'}
                            </span>
                        </Row>
                    ))}
                {contact.consent_state === 'opted_in' ? (
                    <p className="text-[12.5px] text-muted-foreground">They can opt out any time by replying STOP.</p>
                ) : contact.consent_state === 'opted_out' ? (
                    <p className="text-[12.5px] text-muted-foreground">
                        Opted out. This contact is left out of broadcasts. Only they can opt back in, by messaging START.
                    </p>
                ) : (
                    can(P.InboxReply) && (
                        <>
                            <div>
                                <Btn small disabled={!canAsk || ask.isPending} onClick={() => ask.mutate()}>
                                    {ask.isPending ? 'Sending…' : 'Ask for marketing opt-in'}
                                </Btn>
                            </div>
                            <p className="text-[12px] text-muted-foreground">
                                Sends an opt-in button. Consent changes only when the customer taps it.{canAsk ? '' : ' Needs an open window.'}
                            </p>
                        </>
                    )
                )}
                {can(P.ContactsUpdate) && (
                    <span className="flex flex-wrap gap-3 text-[12.5px]">
                        {contact.consent_state !== 'opted_in' && <Lnk onClick={() => setRecording('opted_in')}>Consent given elsewhere…</Lnk>}
                        {contact.consent_state !== 'opted_out' && <Lnk onClick={() => setRecording('opted_out')}>Record opt-out</Lnk>}
                    </span>
                )}
                <RecordConsentDialog
                    contact={contact}
                    open={recording !== null}
                    onOpenChange={(o) => {
                        if (!o) setRecording(null);
                        refresh();
                    }}
                    initialState={recording ?? 'opted_in'}
                    conversationId={c.id}
                />
            </section>
            <ContactOrders contactId={contact.id} />
            {editing && <EditContactDialog contact={contact} open onOpenChange={setEditing} />}
        </>
    );
}

/** Everything that happened in this chat, newest first, then how it was resolved before and the wait alerts. */
function HistoryTab({ c, now }: { c: Conversation; now: number }) {
    const events = useConversationEvents(c.id);
    const closures = useResolutions({ conversation_id: c.id, days: 0 });
    const list = [...(events.data ?? [])].reverse();

    return (
        <>
            <section className="flex flex-col gap-2">
                <h4 className={label}>History</h4>
                {list.length === 0 && <p className="text-[12.5px] text-muted-foreground">Nothing yet.</p>}
                {list.map((e) => (
                    <div key={e.id} className="grid grid-cols-[92px_minmax(0,1fr)] gap-2">
                        <time className="text-[12px] text-muted-foreground">{fmtWhen(e.at, now)}</time>
                        <span>{eventText(e)}</span>
                    </div>
                ))}
            </section>
            {(closures.data ?? []).length > 0 && (
                <section className="flex flex-col gap-2">
                    <h4 className={label}>Resolved before</h4>
                    {(closures.data ?? []).map((r) => (
                        <div key={r.id}>
                            <b className="font-semibold">{r.reason_label}</b> by {r.resolved_by?.name ?? 'the chatbot'}
                            <small className="block text-[12px] text-muted-foreground">
                                {fmtWhen(r.resolved_at, now)}
                                {r.reopened_at ? ` · reopened ${fmtWhen(r.reopened_at, now)}` : ' · still resolved'}
                            </small>
                            {r.flag && (
                                <small className="block text-[12px] text-bad">
                                    {r.flag.by.name}: {r.flag.note}
                                </small>
                            )}
                        </div>
                    ))}
                </section>
            )}
            <div className="-mx-3.5">
                <WaitAlertsSection conversationId={c.id} now={now} />
            </div>
        </>
    );
}

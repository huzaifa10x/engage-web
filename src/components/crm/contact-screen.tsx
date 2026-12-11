'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { IdentityLine, PHONE_SOURCE_LABEL, phoneHidden, PhoneHidden, TechnicalIds } from '@/components/contacts/phone-hidden';
import { plainClick, useTransitionNav } from '@/components/app/page-transition';
import { useSession } from '@/components/app/session';
import { describe, type TimelineEntry } from '@/components/contacts/contact-timeline';
import { useDeals } from '@/components/contacts/contact-record';
import { useTeamOwners } from '@/components/contacts/crm-fields';
import { CloseEnquiryDialog } from '@/components/contacts/enquiry-card';
import { useNow } from '@/components/inbox/conversation-list';
import { DealDrawer } from '@/components/inbox/deal-drawer';
import { NewDealDialog, StepDialog } from '@/components/inbox/inbox-dialogs';
import { RingAvatar } from '@/components/inbox/window-ring';
import { api, errorMessage } from '@/lib/api';
import { contactSource } from '@/lib/format';
import { fmtMoney, fmtPhone } from '@/lib/inbox';
import { P } from '@/lib/permissions';
import { updateContactRecord, type ContactRecordPatch, useContactFields, useNextSteps } from '@/lib/queries';
import type { Contact, ContactField, CrmStage, Enquiry, NextStep } from '@/lib/types';
import { cn } from '@/lib/utils';

import { DealStatus } from './contacts-screen';
import { Box, Btn, ConsentTag, Due, Lnk, Screen, StageChip, whenFull } from './ui';

const windowFor = (c: Contact) =>
    c.chat?.window_expires_at ?? (c.last_inbound_at ? new Date(new Date(c.last_inbound_at).getTime() + 86_400_000).toISOString() : null);

function Kv({ k, children }: { k: React.ReactNode; children: React.ReactNode }) {
    return (
        <div className="flex items-center justify-between gap-2.5 py-1 text-[13px]">
            <span className="text-muted-foreground">{k}</span>
            <span className="min-w-0 text-right">{children}</span>
        </div>
    );
}

/** A value that edits in place: looks like text, becomes an input on hover and focus; saves on change. */
function InlineEdit({
    value,
    onSave,
    label,
    type = 'text',
    placeholder = 'Add',
}: {
    value: string;
    onSave: (v: string) => void;
    label: string;
    type?: string;
    placeholder?: string;
}) {
    const [v, setV] = useState(value);
    const [was, setWas] = useState(value);
    if (was !== value) {
        setWas(value);
        setV(value);
    }

    return (
        <input
            value={v}
            type={type}
            aria-label={label}
            placeholder={placeholder}
            onChange={(e) => setV(e.target.value)}
            onBlur={() => v.trim() !== value.trim() && onSave(v.trim())}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className="-my-[3px] -mr-1.5 w-full min-w-0 rounded-md border border-transparent bg-transparent px-1.5 py-[3px] text-right placeholder:text-muted-foreground hover:border-border hover:bg-card focus:border-border focus:bg-card focus:outline-none"
        />
    );
}

/**
 * The contact record (prototype): deals, follow-ups and activity first; profile, field groups,
 * business, marketing consent and tags beside them. Contact owner and Open chat in the header.
 */
export function ContactScreen({ contact: c }: { contact: Contact }) {
    const { can } = useSession();
    const router = useRouter();
    const go = useTransitionNav();
    const qc = useQueryClient();
    const now = useNow();
    const owners = useTeamOwners();
    const deals = useDeals(c.id).data ?? [];
    const steps = useNextSteps(c.id, true).data ?? [];
    const fields = useContactFields().data ?? [];
    const timeline = useQuery({
        queryKey: ['contacts', c.id, 'timeline', 'record'],
        queryFn: () => api<{ data: TimelineEntry[] }>(`contacts/${c.id}/timeline`, { query: { per_page: 30 } }).then((r) => r.data),
    });
    const [newDeal, setNewDeal] = useState(false);
    const [step, setStep] = useState<NextStep | null | undefined>(undefined);
    const [drawer, setDrawer] = useState<Enquiry | null>(null);
    const [closing, setClosing] = useState<{ deal: Enquiry; stage: CrmStage } | null>(null);
    const [tagging, setTagging] = useState(false);
    const [tag, setTag] = useState('');
    const canEdit = can(P.ContactsUpdate);
    const refresh = () => qc.invalidateQueries({ queryKey: ['contacts'] });

    const save = async (body: ContactRecordPatch | { attributes: Record<string, unknown> }, done?: string) => {
        try {
            await api(`contacts/${c.id}`, { method: 'PATCH', body });
            await refresh();
            if (done) toast.success(done);
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };
    const setField = (f: ContactField, v: unknown) => {
        const attributes = { ...(c.attributes ?? {}) };
        if (v === '' || v === null || v === undefined) delete attributes[f.key];
        else attributes[f.key] = v;
        void save({ attributes });
    };
    const stepStatus = async (s: NextStep, status: 'done' | 'open') => {
        try {
            await api(`next-steps/${s.id}`, { method: 'PATCH', body: { status } });
            await refresh();
            void qc.invalidateQueries({ queryKey: ['next-steps'] });
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };
    const moveDeal = async (d: Enquiry, st: CrmStage) => {
        if ((st.group ?? 'open') !== 'open') return setClosing({ deal: d, stage: st });
        try {
            await api(`contacts/${c.id}/stage`, { method: 'POST', body: { stage_id: st.id, version: d.stage_version, enquiry_id: d.id, via: 'contact' } });
            await refresh();
            void qc.invalidateQueries({ queryKey: ['enquiries'] });
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };

    const dealList = [...deals].sort((a, b) => Number(b.open) - Number(a.open) || +new Date(b.updated_at ?? 0) - +new Date(a.updated_at ?? 0));
    const fus = [...steps]
        .filter((s) => s.status !== 'cancelled')
        .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || +new Date(a.due_at) - +new Date(b.due_at));
    const acts = (timeline.data ?? []).slice(0, 14);
    // Field groups as Settings › Contact fields orders them; fields without a group under "More details".
    const sorted = [...fields].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const groups = [...new Set(sorted.map((f) => f.group || 'More details'))];
    const shownConsents = (c.consents ?? []).filter((n) => n.chats || n.state !== 'unknown');
    const consentCards = shownConsents.length
        ? shownConsents
        : [{ phone_number_id: 'all', number: null, name: null, state: c.consent_state, source: null, changed_at: null }];
    const number =
        shownConsents[0]?.name ?? shownConsents[0]?.number ?? c.consents?.[0]?.name ?? c.consents?.[0]?.number ?? c.synced_from?.verified_name ?? null;

    return (
        <Screen>
            <Link
                href="/contacts"
                onClick={(e) => {
                    if (!plainClick(e)) return;
                    e.preventDefault();
                    go('/contacts', 'back');
                }}
                className="self-start text-[13px] font-medium text-info hover:underline"
            >
                ← All contacts
            </Link>
            <div className="flex flex-wrap items-end gap-3">
                <div className="flex min-w-60 flex-1 items-center gap-3">
                    <RingAvatar
                        name={c.display_name}
                        expiresAt={windowFor(c)}
                        hasChat={!!c.chat || !!c.last_inbound_at}
                        className="size-12 text-[17px]"
                        now={now}
                    />
                    <div className="min-w-0">
                        <h1 className="text-[22px] font-[650] tracking-[-0.01em]" dir="auto">
                            {c.display_name}
                        </h1>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1 text-[13px] text-muted-foreground">
                            <IdentityLine contact={c} fallback={c.email || 'No number'} /> · <DealStatus contact={c} /> · Source:{' '}
                            {contactSource(c.source, c.source_detail)}
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                        Contact owner
                        <select
                            value={c.owner?.id ?? ''}
                            disabled={!canEdit}
                            onChange={(e) => void save({ owner_membership_id: e.target.value || null })}
                            className="h-[31px] rounded-md border bg-card px-2 text-[13px] text-foreground"
                        >
                            <option value="">None</option>
                            {owners.map((o) => (
                                <option key={o.id} value={o.id}>
                                    {o.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    {c.chat ? (
                        <Btn primary onClick={() => router.push(`/inbox?c=${c.chat!.id}`)}>
                            Open chat
                        </Btn>
                    ) : (
                        can(P.InboxReply) &&
                        (c.phone || c.wa_id || c.reachable) && (
                            <Btn primary onClick={() => router.push(`/inbox?start=${c.id}`)}>
                                Start chat
                            </Btn>
                        )
                    )}
                </div>
            </div>

            <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1fr)_340px]">
                <div className="flex min-w-0 flex-col gap-4">
                    <Box
                        title={`Deals · ${dealList.length}`}
                        action={
                            canEdit && (
                                <Btn small onClick={() => setNewDeal(true)}>
                                    + New deal
                                </Btn>
                            )
                        }
                    >
                        {dealList.length === 0 ? (
                            <p className="text-[12.5px] text-muted-foreground">No deals yet.</p>
                        ) : (
                            <div className="flex flex-col">
                                {dealList.map((d) => (
                                    <button
                                        key={d.id}
                                        type="button"
                                        onClick={() => setDrawer(d)}
                                        className="flex items-start gap-2 border-b border-line-2 py-2 text-left text-[13px] last:border-b-0"
                                    >
                                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                            <b className="font-semibold">{d.title ?? `Deal ${d.number}`}</b>
                                            <span className="flex flex-wrap items-center gap-1 text-[12px] text-muted-foreground">
                                                <StageChip name={d.stage?.name ?? 'New'} group={d.group} />{' '}
                                                {d.value != null ? fmtMoney(d.value, d.value_period) : 'No value'} · {d.owner?.name ?? 'No owner'}
                                                {d.updated_at ? ` · updated ${whenFull(d.updated_at, now)}` : ''}
                                            </span>
                                            <span className="text-[12px] text-muted-foreground">
                                                {d.group === 'lost' && d.lost_reason ? <span className="text-bad">Lost: {d.lost_reason} · </span> : null}
                                                Source: {d.source_label || 'Unattributed'}
                                            </span>
                                        </span>
                                        {c.deal?.id === d.id && <StageChip name="Active in chat" />}
                                    </button>
                                ))}
                            </div>
                        )}
                    </Box>

                    <Box
                        title="Follow-ups"
                        action={
                            canEdit && (
                                <Btn small onClick={() => setStep(null)}>
                                    + Add follow-up
                                </Btn>
                            )
                        }
                    >
                        {fus.length === 0 ? (
                            <p className="text-[12.5px] text-muted-foreground">Nothing scheduled.</p>
                        ) : (
                            <div className="flex flex-col">
                                {fus.map((s) => {
                                    const deal = s.enquiry_id ? deals.find((d) => d.id === s.enquiry_id) : null;

                                    return (
                                        <div
                                            key={s.id}
                                            className={cn(
                                                'flex items-start gap-2 border-b border-line-2 py-2 text-[13px] last:border-b-0',
                                                s.status === 'done' && 'opacity-60',
                                            )}
                                        >
                                            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                                <b className={cn('font-semibold', s.status === 'done' && 'line-through')}>{s.title}</b>
                                                {s.status === 'done' ? (
                                                    <span className="text-[12px] text-muted-foreground">
                                                        Done{s.done_at ? ` · ${whenFull(s.done_at, now)}` : ''}
                                                    </span>
                                                ) : (
                                                    <Due at={s.due_at} now={now} />
                                                )}
                                                <span className="text-[12px] text-muted-foreground">
                                                    {deal ? `Deal: ${deal.title ?? `Deal ${deal.number}`} · ` : ''}
                                                    {s.assigned?.name ?? 'Unassigned'}
                                                </span>
                                            </span>
                                            {canEdit &&
                                                (s.status === 'done' ? (
                                                    <Btn small onClick={() => void stepStatus(s, 'open')}>
                                                        Reopen
                                                    </Btn>
                                                ) : (
                                                    <>
                                                        <Btn small onClick={() => void stepStatus(s, 'done')}>
                                                            Done
                                                        </Btn>
                                                        <Btn small onClick={() => setStep(s)}>
                                                            Reschedule
                                                        </Btn>
                                                    </>
                                                ))}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </Box>

                    <Box title="Activity">
                        {acts.length === 0 ? (
                            <p className="text-[12.5px] text-muted-foreground">{timeline.isLoading ? 'Loading…' : 'Nothing yet.'}</p>
                        ) : (
                            <div className="flex flex-col gap-2.5 text-[13px]">
                                {acts.map((e) => (
                                    <div key={e.id} className="flex gap-2.5">
                                        <time className="w-[92px] flex-none text-[12px] text-muted-foreground">{whenFull(e.occurred_at, now)}</time>
                                        <span className="min-w-0 [overflow-wrap:anywhere]">
                                            {describe(e)}
                                            {e.actor_name ? ` · ${e.actor_name}` : ''}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Box>
                </div>

                <div className="flex min-w-0 flex-col gap-4">
                    <Box title="Profile">
                        <div>
                            <Kv k="Name">
                                {canEdit ? (
                                    <InlineEdit label="Name" value={c.name ?? ''} placeholder={c.display_name} onSave={(v) => void save({ name: v || null })} />
                                ) : (
                                    c.display_name
                                )}
                            </Kv>
                            <Kv k="Phone">{c.phone ? fmtPhone(c.phone) : phoneHidden(c) ? <PhoneHidden /> : '—'}</Kv>
                            {c.username && <Kv k="WhatsApp username">@{c.username}</Kv>}
                            {c.phone && c.phone_source && <Kv k="Phone source">{PHONE_SOURCE_LABEL[c.phone_source] ?? c.phone_source}</Kv>}
                            {number && <Kv k="WhatsApp number">{number}</Kv>}
                            {c.email && (
                                <Kv k="Email">
                                    {canEdit ? (
                                        <InlineEdit label="Email" type="email" value={c.email} onSave={(v) => void save({ email: v || null })} />
                                    ) : (
                                        c.email
                                    )}
                                </Kv>
                            )}
                            <Kv k="Source">{contactSource(c.source, c.source_detail)}</Kv>
                        </div>
                        <TechnicalIds ids={c.technical_ids} />
                    </Box>

                    {groups.map((g, i) => (
                        <Box
                            key={g}
                            title={g}
                            action={
                                i === 0 &&
                                can(P.SettingsManage) && (
                                    <Link href="/settings/fields" className="text-[13px] font-medium text-info hover:underline">
                                        Manage fields
                                    </Link>
                                )
                            }
                        >
                            <div>
                                {sorted
                                    .filter((f) => (f.group || 'More details') === g)
                                    .map((f) => (
                                        <Kv
                                            key={f.id}
                                            k={
                                                <>
                                                    {f.label}
                                                    {f.required && ' *'}
                                                    {f.required && (c.attributes?.[f.key] === undefined || c.attributes?.[f.key] === '') && (
                                                        <span className="ml-1 font-semibold text-warn">Missing</span>
                                                    )}
                                                </>
                                            }
                                        >
                                            <FieldInput field={f} value={c.attributes?.[f.key]} disabled={!canEdit} onSave={(v) => setField(f, v)} />
                                        </Kv>
                                    ))}
                            </div>
                        </Box>
                    ))}

                    {/* Company and job title from imports or sync: shown only when set and no field group is already called Business. */}
                    {!groups.includes('Business') && (c.company || c.job_title) && (
                        <Box title="Business">
                            <div>
                                <Kv k="Company">
                                    {canEdit ? (
                                        <InlineEdit label="Company" value={c.company ?? ''} onSave={(v) => void save({ company: v || null })} />
                                    ) : (
                                        c.company || '—'
                                    )}
                                </Kv>
                                <Kv k="Job title">
                                    {canEdit ? (
                                        <InlineEdit label="Job title" value={c.job_title ?? ''} onSave={(v) => void save({ job_title: v || null })} />
                                    ) : (
                                        c.job_title || '—'
                                    )}
                                </Kv>
                            </div>
                        </Box>
                    )}

                    {/* Consent belongs to a WhatsApp number (handoff VI.3): one card per number the contact chats with, named when there are several. */}
                    {consentCards.map((n) => (
                        <Box
                            key={n.phone_number_id}
                            title={`Marketing consent${(c.consents ?? []).length > 1 && (n.name || n.number) ? ` · ${n.name ?? n.number}` : ''}`}
                            action={<ConsentTag state={n.state} />}
                        >
                            {n.source && (
                                <p className="text-[12.5px] text-muted-foreground">
                                    <b>Source:</b> {n.source}
                                </p>
                            )}
                            <p className="text-[12.5px] text-muted-foreground">
                                Changes only when the customer taps the opt-in button or replies STOP. Imported consent is labelled with where it came from.
                            </p>
                        </Box>
                    ))}

                    <Box title="Tags" action={canEdit && <Lnk onClick={() => setTagging(true)}>+ Add</Lnk>}>
                        <div className="flex flex-wrap gap-1.5">
                            {c.tags.length === 0 && !tagging && <span className="text-[12.5px] text-muted-foreground">No tags</span>}
                            {c.tags.map((t) => (
                                <span key={t} className="inline-flex items-center gap-1 rounded-full border bg-background py-0.5 pr-1 pl-2 text-[12px]">
                                    {t}
                                    {canEdit && (
                                        <button
                                            type="button"
                                            title="Remove tag"
                                            aria-label={`Remove ${t}`}
                                            className="px-1 text-muted-foreground hover:text-foreground"
                                            onClick={() => void save({ tags: c.tags.filter((x) => x !== t) })}
                                        >
                                            ×
                                        </button>
                                    )}
                                </span>
                            ))}
                            {tagging && (
                                <input
                                    autoFocus
                                    value={tag}
                                    onChange={(e) => setTag(e.target.value)}
                                    onBlur={() => {
                                        setTagging(false);
                                        setTag('');
                                    }}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Escape') (e.target as HTMLInputElement).blur();
                                        if (e.key === 'Enter' && tag.trim()) {
                                            void save({ tags: [...new Set([...c.tags, tag.trim()])] });
                                            setTag('');
                                        }
                                    }}
                                    placeholder="Tag name, then Enter"
                                    aria-label="New tag"
                                    className="h-[26px] rounded-md border bg-card px-2 text-[12.5px]"
                                />
                            )}
                        </div>
                    </Box>
                </div>
            </div>

            {newDeal && <NewDealDialog contact={c} open onOpenChange={setNewDeal} owners={owners} defaultOwner={c.owner?.id ?? null} />}
            {step !== undefined && (
                <StepDialog
                    contactId={c.id}
                    deals={deals}
                    currentDealId={step?.enquiry_id ?? c.deal?.id ?? null}
                    step={step}
                    open
                    onOpenChange={(o) => !o && setStep(undefined)}
                    owners={owners}
                    defaultOwner={c.owner?.id ?? null}
                />
            )}
            <DealDrawer
                deal={drawer ? (deals.find((x) => x.id === drawer.id) ?? drawer) : null}
                onClose={() => setDrawer(null)}
                chatId={c.chat?.id ?? null}
                active={drawer?.id === c.deal?.id}
                onStage={(d, st) => void moveDeal(d, st)}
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
                        void refresh();
                    }}
                />
            )}
        </Screen>
    );
}

/** A custom field edited in place: dropdown, Yes/No, number, date or text. */
function FieldInput({ field: f, value, disabled, onSave }: { field: ContactField; value: unknown; disabled: boolean; onSave: (v: unknown) => void }) {
    const text = value === null || value === undefined ? '' : Array.isArray(value) ? value.join(', ') : String(value);
    const cls =
        'h-[27px] max-w-[180px] rounded-md border border-transparent bg-transparent px-1 text-right text-[13px] hover:border-border focus:border-border';
    if (disabled) return <span>{text || '—'}</span>;
    if (f.type === 'select')
        return (
            <select value={text} onChange={(e) => onSave(e.target.value)} className={cls} aria-label={f.label}>
                <option value="">—</option>
                {(f.options ?? []).map((o) => (
                    <option key={o} value={o}>
                        {o}
                    </option>
                ))}
            </select>
        );
    if (f.type === 'boolean')
        return (
            <select
                value={value === true || value === 'true' ? 'true' : value === false || value === 'false' ? 'false' : ''}
                onChange={(e) => onSave(e.target.value === '' ? null : e.target.value === 'true')}
                className={cls}
                aria-label={f.label}
            >
                <option value="">—</option>
                <option value="true">Yes</option>
                <option value="false">No</option>
            </select>
        );
    if (f.type === 'date')
        return <input type="date" defaultValue={text.slice(0, 10)} onChange={(e) => onSave(e.target.value)} className={cls} aria-label={f.label} />;
    if (f.type === 'multi_select')
        return (
            <InlineEdit
                label={f.label}
                value={text}
                onSave={(v) =>
                    onSave(
                        v
                            .split(',')
                            .map((x) => x.trim())
                            .filter(Boolean),
                    )
                }
            />
        );

    return (
        <InlineEdit
            label={f.label}
            type={f.type === 'number' ? 'number' : 'text'}
            value={text}
            onSave={(v) => onSave(f.type === 'number' && v !== '' ? Number(v) : v)}
        />
    );
}

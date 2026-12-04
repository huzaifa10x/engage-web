'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { useSession } from '@/components/app/session';
import { ExportContactsDialog } from '@/components/contacts/export-dialog';
import { ImportContactsDialog } from '@/components/contacts/import-dialog';
import { NewContactDialog } from '@/components/contacts/new-contact-dialog';
import { useNow } from '@/components/inbox/conversation-list';
import { RingAvatar } from '@/components/inbox/window-ring';
import { Skeleton } from '@/components/ui/skeleton';
import { fmtPhone } from '@/lib/inbox';
import { P } from '@/lib/permissions';
import { type ContactFilters, useContactCounts, useContactFunnel, useContacts, useSegments, useTags } from '@/lib/queries';
import type { Contact, SegmentRule } from '@/lib/types';
import { cn } from '@/lib/utils';

import { ConditionChips, useConditionDefs } from './conditions';
import { Btn, ConsentTag, Due, field, Pill, Screen, ScreenHead, StageChip, td, th, when } from './ui';

const windowFor = (c: Contact) =>
    c.chat?.window_expires_at ?? (c.last_inbound_at ? new Date(new Date(c.last_inbound_at).getTime() + 86_400_000).toISOString() : null);

/** The Stage column: the active deal's stage and name, "· N more open", "Returning customer", or "No deal yet". */
export function DealStatus({ contact: c }: { contact: Contact }) {
    const d = c.deal;
    const returning = c.last_won_at ? (
        <Pill tone="good">
            <span title="Has a Won deal">Returning customer</span>
        </Pill>
    ) : null;
    if (d)
        return (
            <span className="inline-flex flex-wrap items-center gap-1.5">
                <StageChip name={d.stage?.name ?? 'New'} group={d.stage?.group} />
                <span>
                    {d.title || 'Untitled deal'}
                    {d.more_open > 0 && ` · ${d.more_open} more open`}
                </span>
                {returning}
            </span>
        );
    if (c.last_won_at)
        return (
            <span className="inline-flex flex-wrap items-center gap-1.5">
                {returning}
                <span className="text-muted-foreground">
                    last bought {new Date(c.last_won_at).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}
                </span>
            </span>
        );

    return <Pill>No deal yet</Pill>;
}

/**
 * Contacts & CRM › Contacts (prototype): search plus filter chips, "Save as segment", and one table:
 * Contact, Stage, Next follow-up, Contact owner, Consent, Customer last wrote. A row opens the record.
 */
export function ContactsScreen({ initialRules = [] }: { initialRules?: SegmentRule[] }) {
    const { can } = useSession();
    const router = useRouter();
    const now = useNow();
    const defs = useConditionDefs();
    const funnel = useContactFunnel().data;
    const [search, setSearch] = useState('');
    const [q, setQ] = useState('');
    const [rules, setRules] = useState<SegmentRule[]>(initialRules);
    const [adding, setAdding] = useState(false);
    const [importing, setImporting] = useState(false);
    const [exporting, setExporting] = useState(false);
    const segments = useSegments(exporting);
    const tags = useTags(exporting);
    useEffect(() => {
        const t = setTimeout(() => setQ(search.trim()), 200);
        return () => clearTimeout(t);
    }, [search]);

    const filters: ContactFilters = {
        q: q || undefined,
        filter: rules.length ? JSON.stringify({ match: 'all', rules }) : undefined,
        sort: 'activity',
    };
    const contacts = useContacts(filters);
    const counts = useContactCounts({ q: filters.q, filter: filters.filter });
    const rows = contacts.data?.pages.flatMap((p) => p.data) ?? [];
    const filtered = !!q || rules.length > 0;
    const sub =
        funnel === undefined
            ? ' '
            : `${funnel.all} contact${funnel.all === 1 ? '' : 's'} · ${funnel.open_deals ?? 0} open deal${funnel.open_deals === 1 ? '' : 's'} · ${funnel.open_follow_ups ?? 0} open follow-up${funnel.open_follow_ups === 1 ? '' : 's'}`;

    return (
        <Screen>
            <ScreenHead title="Contacts & CRM" sub={sub}>
                {can(P.ContactsExport) && <Btn onClick={() => setExporting(true)}>Export</Btn>}
                {can(P.ContactsImport) && <Btn onClick={() => setImporting(true)}>Import</Btn>}
                {can(P.ContactsCreate) && (
                    <Btn primary onClick={() => setAdding(true)}>
                        + Add contact
                    </Btn>
                )}
            </ScreenHead>

            <div className="flex flex-wrap items-center gap-1.5">
                <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search name, number or message"
                    aria-label="Search contacts"
                    className={cn(field, 'min-w-[220px]')}
                />
                <ConditionChips rules={rules} onChange={setRules} defs={defs} />
                {rules.length > 0 && (
                    <button type="button" className="px-1 text-[12.5px] text-muted-foreground hover:text-foreground" onClick={() => setRules([])}>
                        Clear
                    </button>
                )}
                <span className="flex-1" />
                <span className="text-[13px] text-muted-foreground tabular-nums">{counts.data ? `${counts.data.matching} of ${counts.data.total}` : ''}</span>
                {rules.length > 0 && can(P.ContactsUpdate) && (
                    <Btn primary onClick={() => router.push(`/segments/new?rules=${encodeURIComponent(JSON.stringify(rules))}`)}>
                        Save as segment
                    </Btn>
                )}
            </div>

            <ContactTable
                rows={rows}
                loading={contacts.isLoading}
                now={now}
                empty={
                    contacts.isError ? (
                        'Couldn’t load contacts. Try again.'
                    ) : filtered ? (
                        <>
                            No contacts match these filters.{' '}
                            {rules.length > 0 && (
                                <button type="button" className="font-medium text-info hover:underline" onClick={() => setRules([])}>
                                    Clear filters
                                </button>
                            )}
                        </>
                    ) : (
                        <>
                            <b className="block font-semibold text-foreground">No contacts yet.</b>
                            {can(P.ContactsCreate) && (
                                <span className="mt-3 inline-flex gap-2">
                                    <Btn primary onClick={() => setAdding(true)}>
                                        + Add contact
                                    </Btn>
                                    <Btn onClick={() => setImporting(true)}>Import</Btn>
                                </span>
                            )}
                        </>
                    )
                }
            />
            {contacts.hasNextPage && (
                <div className="flex justify-center">
                    <Btn onClick={() => contacts.fetchNextPage()} disabled={contacts.isFetchingNextPage}>
                        {contacts.isFetchingNextPage ? 'Loading…' : 'Load more'}
                    </Btn>
                </div>
            )}

            <NewContactDialog open={adding} onOpenChange={setAdding} />
            <ImportContactsDialog open={importing} onOpenChange={setImporting} />
            <ExportContactsDialog
                open={exporting}
                onOpenChange={setExporting}
                current={filters}
                segments={segments.data ?? []}
                tags={tags.data ?? []}
                syncNumbers={[]}
            />
        </Screen>
    );
}

/** The prototype's contacts table (Contacts and a segment's Members): a row opens the contact. */
export function ContactTable({ rows, loading, now, empty }: { rows: Contact[]; loading: boolean; now: number; empty: React.ReactNode }) {
    const router = useRouter();
    const open = (id: string) => router.push(`/contacts/${id}`);

    return (
        <div className="overflow-x-auto rounded-[10px] border bg-card">
            <table className="w-full border-collapse text-[13px]">
                <thead>
                    <tr>
                        {['Contact', 'Stage', 'Next follow-up', 'Contact owner', 'Consent', 'Customer last wrote'].map((h) => (
                            <th key={h} className={th}>
                                {h}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {loading &&
                        [0, 1, 2, 3, 4].map((i) => (
                            <tr key={i}>
                                <td colSpan={6} className={td}>
                                    <Skeleton className="h-7" />
                                </td>
                            </tr>
                        ))}
                    {!loading && rows.length === 0 && (
                        <tr>
                            <td colSpan={6} className="p-8 text-center text-muted-foreground">
                                {empty}
                            </td>
                        </tr>
                    )}
                    {rows.map((c) => (
                        <tr
                            key={c.id}
                            tabIndex={0}
                            onClick={() => open(c.id)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && e.target === e.currentTarget) open(c.id);
                            }}
                            className="cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 last:[&>td]:border-b-0 hover:[&>td]:bg-background"
                        >
                            <td className={td}>
                                <div className="flex items-center gap-2.5">
                                    <RingAvatar
                                        name={c.display_name}
                                        expiresAt={windowFor(c)}
                                        hasChat={!!c.chat || !!c.last_inbound_at}
                                        className="size-[34px] text-[12.5px]"
                                        now={now}
                                    />
                                    <span className="min-w-0">
                                        <b className="block font-semibold" dir="auto">
                                            {c.display_name}
                                        </b>
                                        <span className="block text-[12px] text-muted-foreground">
                                            {c.phone ? fmtPhone(c.phone) : c.username ? `@${c.username}` : c.email || 'Hidden'}
                                        </span>
                                    </span>
                                </div>
                            </td>
                            <td className={td}>
                                <DealStatus contact={c} />
                            </td>
                            <td className={td}>
                                {c.next_follow_up ? (
                                    <>
                                        {c.next_follow_up.title}
                                        <br />
                                        <Due at={c.next_follow_up.due_at} now={now} />
                                    </>
                                ) : (
                                    <span className="text-muted-foreground">—</span>
                                )}
                            </td>
                            <td className={td}>{c.owner?.name ?? '—'}</td>
                            <td className={td}>
                                <ConsentTag state={c.consent_state} />
                            </td>
                            <td className={cn(td, 'whitespace-nowrap text-muted-foreground')}>{c.last_inbound_at ? when(c.last_inbound_at, now) : 'Never'}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

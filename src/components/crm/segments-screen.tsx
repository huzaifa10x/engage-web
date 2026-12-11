'use client';

import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontalIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { useTransitionNav } from '@/components/app/page-transition';
import { useSession } from '@/components/app/session';
import { useTeamOwners } from '@/components/contacts/crm-fields';
import { useNow } from '@/components/inbox/conversation-list';
import { RingAvatar } from '@/components/inbox/window-ring';
import { confirmAction } from '@/components/ui/confirm';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { api, errorMessage } from '@/lib/api';
import { P } from '@/lib/permissions';
import { deleteSegment, previewSegment, saveSegment, useContacts, usePipeline, useSegments, useStages } from '@/lib/queries';
import type { Segment, SegmentRule } from '@/lib/types';
import { cn } from '@/lib/utils';

import { AddCondition, type ConditionDef, EditPopover, ruleText, useConditionDefs } from './conditions';
import { ContactTable, DealStatus } from './contacts-screen';
import { Btn, dayLabel, field, Screen, ScreenHead, td, th, whenFull } from './ui';

const DAY = 86_400_000;
const ago = (t: string | null | undefined, now: number) => {
    if (!t) return null;
    const d = Math.floor((now - new Date(t).getTime()) / DAY);

    return d < 1 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};
/** Not used for a campaign or a follow-up list in 90 days. */
const unused = (g: Segment, now: number) => {
    const t = g.last_used_at ?? g.created_at;

    return !!t && new Date(t).getTime() < now - 90 * DAY;
};
const rulesText = (g: { match: 'all' | 'any'; rules: SegmentRule[] }, defs: ConditionDef[]) =>
    (g.match === 'any' && g.rules.length > 1 ? 'Any of: ' : '') + (g.rules.map((r) => ruleText(r, defs)).join(' · ') || 'All contacts');

function UnusedTag() {
    return (
        <span
            className="ml-1.5 rounded border bg-background px-[7px] py-px text-[11.5px] font-semibold text-ink-2"
            title="Not used for a campaign or follow-up list in 90 days"
        >
            Unused
        </span>
    );
}

type Suggestion = { id: string; name: string; why: string; match: 'all'; rules: SegmentRule[]; fu: string };

/** Built from your stages and lost reasons; hidden once a segment with that name exists. */
function useSuggestions(segments: Segment[]): Suggestion[] {
    const stages = useStages().data ?? [];
    const pipeline = usePipeline().data;
    const first = stages.find((s) => !s.archived && (s.group ?? 'open') === 'open');
    const price = pipeline?.lost_reasons?.find((r) => /price/i.test(r.name));
    const list: Suggestion[] = [
        ...(price
            ? [
                  {
                      id: 'lost-price',
                      name: 'Lost on price',
                      why: 'Said no because of the price. Worth a message when you run an offer.',
                      match: 'all' as const,
                      rules: [{ field: 'lost_reason', op: 'is', value: [price.name] }],
                      fu: 'Send the new offer',
                  },
              ]
            : []),
        ...(first
            ? [
                  {
                      id: 'stuck',
                      name: `Stuck in ${first.name} for 2+ days`,
                      why: 'Enquired, then nothing happened. Give them to the team as follow-ups before they go cold.',
                      match: 'all' as const,
                      rules: [{ field: 'deal_stage', op: 'is', value: [first.id], days: 2 }],
                      fu: 'Qualify the enquiry',
                  },
              ]
            : []),
        {
            id: 'never',
            name: 'Asked but never booked',
            why: 'Wrote to you more than 14 days ago and never bought.',
            match: 'all',
            rules: [
                { field: 'bought', op: 'is', value: 'no' },
                { field: 'last_inbound_at', op: 'older_than_days', value: 14 },
            ],
            fu: 'Ask if they still need it',
        },
    ];
    const taken = new Set(segments.map((g) => g.name.toLowerCase()));

    return list.filter((s) => !taken.has(s.name.toLowerCase()));
}

/**
 * Contacts & CRM › Segments (prototype): groups of contacts that keep themselves up to date, each with
 * its contacts, who can get marketing, when it was last used and who made it; suggestions below.
 */
export function SegmentsScreen() {
    const { can } = useSession();
    const router = useRouter();
    const go = useTransitionNav();
    const now = useNow();
    const defs = useConditionDefs();
    const segments = useSegments();
    const list = segments.data ?? [];
    const sugg = useSuggestions(list);
    const counts = useQueries({
        queries: sugg.map((s) => ({
            queryKey: ['segments', 'preview', s.rules],
            queryFn: () => previewSegment({ match: s.match, rules: s.rules }),
            staleTime: 30_000,
        })),
    });
    const [fu, setFu] = useState<Segment | null>(null);
    const edit = can(P.ContactsUpdate);

    return (
        <Screen>
            <ScreenHead
                title="Segments"
                sub="Groups of contacts that keep themselves up to date. Use one to send a campaign or give your team a follow-up list."
            >
                {edit && (
                    <Btn primary onClick={() => go('/segments/new', 'forward')}>
                        + New segment
                    </Btn>
                )}
            </ScreenHead>
            <div className="overflow-x-auto rounded-[10px] border bg-card">
                <table className="w-full border-collapse text-[13px]">
                    <thead>
                        <tr>
                            <th className={th}>Segment</th>
                            <th className={cn(th, 'text-right')}>Contacts</th>
                            <th className={cn(th, 'text-right')}>Can get marketing</th>
                            <th className={th}>Last used</th>
                            <th className={th}>Created by</th>
                            <th className={th} />
                        </tr>
                    </thead>
                    <tbody>
                        {segments.isLoading && (
                            <tr>
                                <td colSpan={6} className={td}>
                                    <Skeleton className="h-7" />
                                </td>
                            </tr>
                        )}
                        {!segments.isLoading && list.length === 0 && (
                            <tr>
                                <td colSpan={6} className="p-8 text-center text-muted-foreground">
                                    No segments yet. Create one, or start from a suggestion below.
                                </td>
                            </tr>
                        )}
                        {list.map((g) => (
                            <tr
                                key={g.id}
                                tabIndex={0}
                                onClick={() => go(`/segments/${g.id}`, 'forward')}
                                onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && go(`/segments/${g.id}`, 'forward')}
                                className="cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 last:[&>td]:border-b-0 hover:[&>td]:bg-background"
                            >
                                <td className={td}>
                                    <b className="font-semibold">{g.name}</b>
                                    {unused(g, now) && <UnusedTag />}
                                    <span className="block text-[12px] text-muted-foreground">{rulesText(g, defs)}</span>
                                </td>
                                <td className={cn(td, 'text-right tabular-nums')}>{g.counts?.matched ?? '–'}</td>
                                <td className={cn(td, 'text-right tabular-nums')}>{g.counts?.eligible_marketing ?? '–'}</td>
                                <td className={td}>
                                    {ago(g.last_used_at, now) ?? <span className="text-muted-foreground">Never</span>}
                                    {g.scheduled_at && (
                                        <span className="block text-[12px] text-muted-foreground">Scheduled {dayLabel(g.scheduled_at, now)}</span>
                                    )}
                                </td>
                                <td className={td}>
                                    {g.created_by ?? '—'}
                                    {g.updated_at && <span className="block text-[12px] text-muted-foreground">edited {ago(g.updated_at, now)}</span>}
                                </td>
                                <td className={cn(td, 'text-right')} onClick={(e) => e.stopPropagation()}>
                                    <SegmentMenu segment={g} onFollowUps={() => setFu(g)} />
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {edit && sugg.length > 0 && (
                <section className="rounded-[10px] border bg-card">
                    <div className="flex flex-wrap items-baseline gap-2 border-b px-4 py-3">
                        <b className="text-[13px] font-[650]">Start from a suggestion</b>
                        <span className="text-[12.5px] text-muted-foreground">
                            Built from your stages and lost reasons. Opens in the builder so you can check it first.
                        </span>
                    </div>
                    {sugg.map((s, i) => (
                        <div key={s.id} className="flex items-center gap-3 border-b border-line-2 px-4 py-3 last:border-b-0">
                            <div className="min-w-0 flex-1 text-[13px]">
                                <b className="block font-semibold">{s.name}</b>
                                <span className="block text-ink-2">{s.why}</span>
                                <span className="block text-[12px] text-muted-foreground">{rulesText(s, defs)}</span>
                            </div>
                            <span className="text-[15px] font-semibold tabular-nums">{counts[i]?.data?.matched ?? '–'}</span>
                            <Btn
                                small
                                onClick={() =>
                                    go(
                                        `/segments/new?name=${encodeURIComponent(s.name)}&rules=${encodeURIComponent(JSON.stringify(s.rules))}&fu=${encodeURIComponent(s.fu)}`,
                                        'forward',
                                    )
                                }
                            >
                                Use
                            </Btn>
                        </div>
                    ))}
                </section>
            )}
            {fu && <FollowUpListDialog segment={fu} onClose={() => setFu(null)} />}
        </Screen>
    );
}

/** ⋯ on a segment: Open, Edit conditions, Send campaign, Follow-up list, Duplicate, Delete. */
function SegmentMenu({ segment: g, onFollowUps }: { segment: Segment; onFollowUps: () => void }) {
    const { can } = useSession();
    const router = useRouter();
    const go = useTransitionNav();
    const qc = useQueryClient();
    const edit = can(P.ContactsUpdate);
    const duplicate = async () => {
        try {
            let name = `${g.name} (copy)`;
            const taken = new Set((qc.getQueryData<Segment[]>(['segments']) ?? []).map((x) => x.name.toLowerCase()));
            for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${g.name} (copy ${n})`;
            const copy = await saveSegment(null, { name, match: g.match, rules: g.rules });
            void qc.invalidateQueries({ queryKey: ['segments'] });
            toast('Copy created. Rename it and change what you need.');
            go(`/segments/${copy.id}?edit=1`, 'forward');
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };
    const remove = async () => {
        const ok = await confirmAction({
            title: `Delete “${g.name}”?`,
            body: g.scheduled_at
                ? 'A campaign is scheduled to send to this segment. It will be cancelled.'
                : 'Contacts stay as they are. Only the segment is removed.',
            confirm: g.scheduled_at ? 'Delete and cancel campaign' : 'Delete',
            destructive: true,
        });
        if (!ok) return;
        try {
            await deleteSegment(g.id);
            void qc.invalidateQueries({ queryKey: ['segments'] });
            toast(`Segment “${g.name}” deleted.`);
            router.push('/segments');
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <button
                    type="button"
                    aria-label={`More for ${g.name}`}
                    title="More"
                    className="rounded-md p-1 text-muted-foreground hover:bg-background hover:text-foreground"
                >
                    <MoreHorizontalIcon className="size-4" />
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => go(`/segments/${g.id}`, 'forward')}>Open</DropdownMenuItem>
                {edit && <DropdownMenuItem onSelect={() => go(`/segments/${g.id}?edit=1`, 'forward')}>Edit conditions</DropdownMenuItem>}
                {can(P.CampaignsCreate) && <DropdownMenuItem onSelect={() => router.push(`/campaigns?segment=${g.id}`)}>Send campaign</DropdownMenuItem>}
                {edit && <DropdownMenuItem onSelect={onFollowUps}>Follow-up list</DropdownMenuItem>}
                {edit && (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onSelect={() => void duplicate()}>Duplicate</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem destructive onSelect={() => void remove()}>
                            Delete
                        </DropdownMenuItem>
                    </>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/** A segment: what it is, who's in it now, Edit, Follow-up list, Send campaign. */
export function SegmentScreen({ id, editing }: { id: string; editing: boolean }) {
    const { can } = useSession();
    const router = useRouter();
    const go = useTransitionNav();
    const now = useNow();
    const defs = useConditionDefs();
    const segments = useSegments();
    const g = segments.data?.find((x) => x.id === id);
    const [fu, setFu] = useState(false);
    const [tab, setTab] = useState<'members' | 'activity'>('members');
    const members = useContacts({ segment_id: id, sort: 'activity' });
    const activity = useQuery({
        queryKey: ['segments', id, 'activity'],
        queryFn: () => api<{ data: { at: string; text: string }[] }>(`segments/${id}/activity`).then((r) => r.data),
    });
    const rows = members.data?.pages.flatMap((p) => p.data) ?? [];

    if (segments.isLoading) return <Skeleton className="h-64" />;
    if (!g) return <p className="p-8 text-center text-sm text-muted-foreground">This segment was not found, or it was deleted.</p>;
    if (editing) return <SegmentBuilder segment={g} />;

    return (
        <Screen>
            <BackLink />
            <ScreenHead
                title={g.name}
                sub={`Updates by itself as contacts change${g.created_by ? ` · created by ${g.created_by}` : ''}${g.created_at ? ` ${ago(g.created_at, now)}` : ''}${g.updated_at ? ` · last edited${g.edited_by ? ` by ${g.edited_by}` : ''} ${ago(g.updated_at, now)}` : ''}`}
            >
                {can(P.ContactsUpdate) && <Btn onClick={() => go(`/segments/${g.id}?edit=1`, 'forward')}>Edit</Btn>}
                {can(P.ContactsUpdate) && <Btn onClick={() => setFu(true)}>Follow-up list</Btn>}
                {can(P.CampaignsCreate) && (
                    <Btn primary onClick={() => router.push(`/campaigns?segment=${g.id}`)}>
                        Send campaign
                    </Btn>
                )}
                <SegmentMenu segment={g} onFollowUps={() => setFu(true)} />
            </ScreenHead>
            <div className="flex flex-wrap gap-2.5">
                <Stat n={g.counts?.matched ?? '–'} label="contacts now" />
                <Stat n={g.counts?.eligible_marketing ?? '–'} label="can get marketing" />
                <Stat n={ago(g.last_used_at, now) ?? '—'} label={g.last_used_at ? 'last campaign' : 'never sent a campaign'} />
                {g.scheduled_at && <Stat n={dayLabel(g.scheduled_at, now)} label="campaign scheduled" />}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
                <span className="text-muted-foreground">{g.rules.length ? `Match ${g.match}:` : 'No conditions: every contact'}</span>
                {g.rules.map((r, i) => (
                    <span key={i} className="rounded border bg-background px-2 py-px text-[11.5px] font-semibold whitespace-nowrap">
                        {ruleText(r, defs)}
                    </span>
                ))}
                {unused(g, now) && <UnusedTag />}
            </div>
            <div role="tablist" className="flex gap-1 border-b">
                {(
                    [
                        ['members', 'Members', g.counts?.matched],
                        ['activity', 'Activity', activity.data?.length],
                    ] as const
                ).map(([k, label, n]) => (
                    <button
                        key={k}
                        type="button"
                        role="tab"
                        aria-selected={tab === k}
                        onClick={() => setTab(k)}
                        className={cn(
                            '-mb-px border-b-2 px-3 py-2 text-[13.5px] font-medium',
                            tab === k ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
                        )}
                    >
                        {label} <span className="ml-1 text-[12px] font-normal text-muted-foreground tabular-nums">{n ?? ''}</span>
                    </button>
                ))}
            </div>
            {tab === 'activity' ? (
                <div className="rounded-[10px] border bg-card px-4 py-3.5">
                    {(activity.data ?? []).length === 0 ? (
                        <p className="text-[12.5px] text-muted-foreground">{activity.isLoading ? 'Loading…' : 'Nothing yet.'}</p>
                    ) : (
                        <div className="flex flex-col gap-2.5 text-[13px]">
                            {activity.data!.map((x, i) => (
                                <div key={i} className="flex gap-2.5">
                                    <time className="w-[92px] flex-none text-[12px] text-muted-foreground">{whenFull(x.at, now)}</time>
                                    <span className="min-w-0">{x.text}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            ) : (
                <ContactTable
                    rows={rows}
                    loading={members.isLoading}
                    now={now}
                    empty="Nobody matches right now. Contacts join automatically when they meet the conditions."
                />
            )}
            {tab === 'members' && members.hasNextPage && (
                <div className="flex justify-center">
                    <Btn onClick={() => members.fetchNextPage()} disabled={members.isFetchingNextPage}>
                        {members.isFetchingNextPage ? 'Loading…' : 'Load more'}
                    </Btn>
                </div>
            )}
            {fu && <FollowUpListDialog segment={g} onClose={() => setFu(false)} />}
        </Screen>
    );
}

function Stat({ n, label }: { n: React.ReactNode; label: string }) {
    return (
        <div className="flex max-w-[280px] min-w-[150px] flex-1 flex-col rounded-[10px] border bg-card px-3.5 py-2.5">
            <b className="block text-[20px] font-[650] tabular-nums">{n}</b>
            <span className="text-[12px] text-muted-foreground">{label}</span>
        </div>
    );
}

function BackLink() {
    const router = useRouter();
    const go = useTransitionNav();

    return (
        <button type="button" onClick={() => go('/segments', 'back')} className="self-start text-[13px] font-medium text-info hover:underline">
            ← Segments
        </button>
    );
}

/** New segment or Edit: name, match all/any, condition rows, live preview of who matches. */
export function SegmentBuilder({ segment, initial }: { segment?: Segment; initial?: { name?: string; rules?: SegmentRule[] } }) {
    const router = useRouter();
    const go = useTransitionNav();
    const qc = useQueryClient();
    const now = useNow();
    const defs = useConditionDefs();
    const segments = useSegments().data ?? [];
    const [name, setName] = useState(segment?.name ?? initial?.name ?? '');
    const [match, setMatch] = useState<'all' | 'any'>(segment?.match ?? 'all');
    const [rules, setRules] = useState<SegmentRule[]>(segment?.rules ?? initial?.rules ?? []);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [body, setBody] = useState({ match, rules });
    useEffect(() => {
        const t = setTimeout(() => setBody({ match, rules }), 250);
        return () => clearTimeout(t);
    }, [match, rules]);
    const counts = useQuery({ queryKey: ['segments', 'preview', body], queryFn: () => previewSegment(body) });
    const preview = useContacts({ filter: JSON.stringify(body), sort: 'activity' });
    const first = preview.data?.pages[0]?.data.slice(0, 8) ?? [];
    // Who joins and who leaves by name (handoff X): compares the saved members with the preview (first page of each).
    const saved = useContacts({ segment_id: segment?.id ?? '', sort: 'activity' }, !!segment);
    const before = saved.data?.pages[0]?.data ?? [];
    const after = preview.data?.pages[0]?.data ?? [];
    const joining = segment && saved.data ? after.filter((c) => !before.some((b) => b.id === c.id)) : [];
    const leaving = segment && saved.data && preview.data ? before.filter((c) => !after.some((a) => a.id === c.id)) : [];
    const matched = counts.data?.matched ?? 0;
    const cancel = () => go(segment ? `/segments/${segment.id}` : '/segments', 'back');

    const save = async () => {
        const n = name.trim();
        const err = !n
            ? 'Give the segment a name.'
            : segments.some((x) => x.id !== segment?.id && x.name.toLowerCase() === n.toLowerCase())
              ? 'Another segment already has this name.'
              : '';
        setError(err);
        if (err) return;
        setSaving(true);
        try {
            const saved = await saveSegment(segment?.id ?? null, { name: n, match, rules });
            void qc.invalidateQueries({ queryKey: ['segments'] });
            toast(segment ? `“${n}” saved.` : `Segment “${n}” created with ${saved.counts?.matched ?? matched} contacts.`);
            go(`/segments/${saved.id}`, segment ? 'back' : 'forward');
        } catch (e) {
            toast.error(errorMessage(e));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Screen>
            <BackLink />
            <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex min-w-80 flex-col">
                    <input
                        autoFocus={!segment && !initial?.name}
                        value={name}
                        onChange={(e) => {
                            setName(e.target.value);
                            setError('');
                        }}
                        placeholder="Untitled segment"
                        aria-label="Segment name"
                        aria-invalid={!!error}
                        className="-ml-2 rounded-lg border border-transparent bg-transparent px-2 py-1 text-[22px] font-[650] tracking-[-0.01em] outline-none hover:border-border focus:border-primary focus:bg-card"
                    />
                    {error && <span className="px-1 text-[12.5px] text-bad">{error}</span>}
                </div>
                <span className="text-[13px] text-muted-foreground">{segment ? 'Editing' : 'New segment'}</span>
                <span className="flex-1" />
                <Btn onClick={cancel}>Cancel</Btn>
                <Btn primary disabled={saving} onClick={() => void save()}>
                    {segment ? 'Save changes' : 'Create segment'}
                </Btn>
            </div>
            <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
                <section className="flex flex-col gap-3 rounded-[10px] border bg-card px-4 py-3.5">
                    <b className="text-[13px] font-[650]">Who’s in it</b>
                    <div className="text-[13px] text-ink-2">
                        Contacts who match{' '}
                        <select
                            value={match}
                            onChange={(e) => setMatch(e.target.value as 'all' | 'any')}
                            aria-label="Match all or any"
                            className={cn(field, 'py-0.5')}
                        >
                            <option value="all">all</option>
                            <option value="any">any</option>
                        </select>{' '}
                        of these conditions
                    </div>
                    <div className="flex flex-col gap-1.5">
                        {rules.length === 0 && (
                            <p className="text-[12.5px] text-muted-foreground">No conditions yet, so every contact matches. Add one to narrow it down.</p>
                        )}
                        {rules.map((r, i) => (
                            <div key={i} className="flex items-center gap-1.5">
                                <span className="w-[30px] flex-none text-right text-[11px] font-semibold tracking-[.05em] text-muted-foreground uppercase">
                                    {i > 0 ? (match === 'any' ? 'or' : 'and') : ''}
                                </span>
                                <EditPopover
                                    defs={defs}
                                    rule={r}
                                    onApply={(next) => setRules(rules.map((x, j) => (j === i ? next : x)))}
                                    onRemove={() => setRules(rules.filter((_, j) => j !== i))}
                                >
                                    <button
                                        type="button"
                                        className={cn(
                                            'flex-1 rounded-lg border border-[#CFE7A0] bg-[#F3FADF] px-2.5 py-2 text-left text-[13.5px] font-medium text-foreground hover:border-primary',
                                            !defs.some((d) => d.field === r.field) && 'border-transparent bg-bad-bg text-bad',
                                        )}
                                    >
                                        {ruleText(r, defs)}
                                    </button>
                                </EditPopover>
                                <button
                                    type="button"
                                    title="Duplicate"
                                    aria-label="Duplicate condition"
                                    className="rounded px-1 text-muted-foreground hover:text-foreground"
                                    onClick={() => setRules([...rules.slice(0, i + 1), { ...r }, ...rules.slice(i + 1)])}
                                >
                                    ⧉
                                </button>
                                <button
                                    type="button"
                                    title="Remove"
                                    aria-label="Remove condition"
                                    className="rounded px-1 text-muted-foreground hover:text-bad"
                                    onClick={() => setRules(rules.filter((_, j) => j !== i))}
                                >
                                    ×
                                </button>
                            </div>
                        ))}
                    </div>
                    <div>
                        <AddCondition defs={defs} onAdd={(r) => setRules([...rules, r])}>
                            <Btn small>+ Add condition</Btn>
                        </AddCondition>
                    </div>
                    {segment?.scheduled_at && (
                        <p className="rounded-md bg-warn-bg px-3 py-2 text-[12.5px] text-warn">
                            A campaign is scheduled for {dayLabel(segment.scheduled_at, now)} using this segment. It goes to whoever matches when it sends, so
                            changes here change who gets it.
                        </p>
                    )}
                    <p className="text-[12.5px] text-muted-foreground">
                        Marketing consent is checked when you send a campaign, so you don’t need to add it here.
                    </p>
                </section>
                <section className="flex flex-col gap-3 rounded-[10px] border bg-card px-4 py-3.5">
                    <b className="text-[13px] font-[650]">Preview · updates as you edit</b>
                    <div className="flex gap-[22px] text-[12.5px] text-muted-foreground">
                        <span>
                            <b className="block text-[26px] leading-[1.1] font-[650] text-foreground tabular-nums">{counts.data?.matched ?? '–'}</b>match now
                        </span>
                        <span>
                            <b className="block text-[26px] leading-[1.1] font-[650] text-foreground tabular-nums">{counts.data?.eligible_marketing ?? '–'}</b>
                            can get marketing
                        </span>
                    </div>
                    {/* WhatsApp usernames: reachable with a phone, or by username only. */}
                    {counts.data?.split && counts.data.split.username_only > 0 && (
                        <p className="text-[12.5px] text-muted-foreground">
                            {counts.data.split.has_phone.toLocaleString()} with a phone number · {counts.data.split.username_only.toLocaleString()} by WhatsApp
                            username only (authentication templates need a phone number)
                        </p>
                    )}
                    {segment?.counts && counts.data && (joining.length > 0 || leaving.length > 0 || segment.counts.matched !== counts.data.matched) && (
                        <div className="flex flex-col gap-0.5 rounded-lg bg-background px-2.5 py-2 text-[12.5px] text-ink-2">
                            <span>
                                Saved now: {segment.counts.matched} · after saving: {counts.data.matched}
                            </span>
                            {joining.length > 0 && (
                                <span className="text-good">
                                    +{joining.length} join: {joining.map((c) => c.display_name).join(', ')}
                                </span>
                            )}
                            {leaving.length > 0 && (
                                <span className="text-bad">
                                    −{leaving.length} leave: {leaving.map((c) => c.display_name).join(', ')}
                                </span>
                            )}
                        </div>
                    )}
                    <div className="flex flex-col">
                        {preview.isLoading && <Skeleton className="h-24" />}
                        {!preview.isLoading && first.length === 0 && (
                            <p className="text-[12.5px] text-muted-foreground">Nobody matches. Try removing a condition.</p>
                        )}
                        {first.map((c) => (
                            <div key={c.id} className="flex items-center gap-2.5 border-b border-line-2 py-1.5 text-[13px]">
                                <RingAvatar
                                    name={c.display_name}
                                    expiresAt={c.chat?.window_expires_at ?? null}
                                    hasChat={!!c.chat}
                                    className="size-7 text-[11px]"
                                    now={now}
                                />
                                <div className="min-w-0">
                                    <b className="block truncate font-semibold">{c.display_name}</b>
                                    <span className="block text-[12px] text-muted-foreground">
                                        {c.deal ? (c.deal.stage?.name ?? 'New') : c.last_won_at ? 'Returning customer' : 'No deal yet'} ·{' '}
                                        {c.consent_state === 'opted_in' ? 'Opted in' : c.consent_state === 'opted_out' ? 'Opted out' : 'Unknown'}
                                    </span>
                                </div>
                            </div>
                        ))}
                        {matched > 8 && <p className="pt-2 text-[12.5px] text-muted-foreground">and {matched - 8} more</p>}
                    </div>
                </section>
            </div>
        </Screen>
    );
}

const at = (d: Date, h: number) => {
    const x = new Date(d);
    x.setHours(h, 0, 0, 0);

    return x;
};
function dueChoices(): [string, string][] {
    const now = new Date();
    const tomorrow = at(new Date(now.getTime() + DAY), 10);
    const monday = at(new Date(now.getTime() + ((8 - now.getDay()) % 7 || 7) * DAY), 9);

    return [
        ['Tomorrow at 10:00', tomorrow.toISOString()],
        ['Monday at 09:00', monday.toISOString()],
        ['In 2 hours', new Date(now.getTime() + 2 * 3_600_000).toISOString()],
    ];
}

/** Follow-up list: one follow-up per contact in the segment, assigned to each contact's owner. */
export function FollowUpListDialog({ segment: g, onClose, title: initialTitle }: { segment: Segment; onClose: () => void; title?: string }) {
    const router = useRouter();
    const qc = useQueryClient();
    const owners = useTeamOwners();
    const [choices] = useState(dueChoices);
    const [title, setTitle] = useState(initialTitle ?? 'Follow up');
    const [due, setDue] = useState(choices[0]![1]);
    const [who, setWho] = useState('');
    const [skip, setSkip] = useState(true);
    const [busy, setBusy] = useState(false);
    const go = async () => {
        setBusy(true);
        try {
            const r = await api<{ data: { created: number; skipped: number } }>(`segments/${g.id}/follow-ups`, {
                method: 'POST',
                body: { title: title.trim() || 'Follow up', due_at: due, assigned_membership_id: who || null, skip_existing: skip },
            });
            void qc.invalidateQueries({ queryKey: ['next-steps'] });
            void qc.invalidateQueries({ queryKey: ['contacts'] });
            void qc.invalidateQueries({ queryKey: ['segments'] });
            const { created, skipped } = r.data;
            toast(`${created} follow-up${created === 1 ? '' : 's'} created${skipped ? ` · ${skipped} skipped (already had one)` : ''}.`);
            onClose();
            router.push('/next-steps');
        } catch (e) {
            toast.error(errorMessage(e));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog open onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Follow-up list for “{g.name}”</DialogTitle>
                </DialogHeader>
                <p className="text-[13px] text-muted-foreground">
                    Creates one follow-up per contact. Each appears in Follow-ups, on the contact and in the chat, with a reminder when due.
                </p>
                <label className="flex flex-col gap-1 text-[12.5px] font-medium">
                    What to do
                    <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} className={field} />
                </label>
                <label className="flex flex-col gap-1 text-[12.5px] font-medium">
                    Due
                    <select value={due} onChange={(e) => setDue(e.target.value)} className={field}>
                        {choices.map(([l, v]) => (
                            <option key={l} value={v}>
                                {l}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="flex flex-col gap-1 text-[12.5px] font-medium">
                    Assign to
                    <select value={who} onChange={(e) => setWho(e.target.value)} className={field}>
                        <option value="">Each contact’s owner (no owner: you)</option>
                        {owners.map((o) => (
                            <option key={o.id} value={o.id}>
                                {o.name}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="flex items-center gap-2 text-[13px]">
                    <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} /> Skip contacts who already have an open follow-up
                </label>
                <div className="flex justify-end gap-2">
                    <Btn onClick={onClose}>Cancel</Btn>
                    <Btn primary disabled={busy || g.counts?.matched === 0} onClick={() => void go()}>
                        Create follow-ups
                    </Btn>
                </div>
            </DialogContent>
        </Dialog>
    );
}

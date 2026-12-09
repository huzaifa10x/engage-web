'use client';

import { useQuery } from '@tanstack/react-query';
import { XIcon } from 'lucide-react';
import { useState } from 'react';

import { useTeamOwners } from '@/components/contacts/crm-fields';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { api } from '@/lib/api';
import { contactSource } from '@/lib/format';
import { useContactFields, usePhoneNumbers, usePipeline, useStages, useTags } from '@/lib/queries';
import type { ContactField, SegmentRule } from '@/lib/types';
import { cn } from '@/lib/utils';

import { Btn, Lnk } from './ui';

/**
 * One filter engine for the Contacts list and Segments (prototype): conditions joined with AND (or
 * ANY in a segment); inside one condition several values can be ticked (any of them). Each condition
 * is a rule the server understands, so a Contacts filter can be saved as a segment as it is.
 */

type Kind = 'multi' | 'enum' | 'days' | 'num' | 'none';
type Group = 'Deals' | 'Conversation' | 'Marketing' | 'Contact' | 'Contact fields';
export type ConditionDef = {
    field: string;
    label: string;
    group: Group;
    kind: Kind;
    ops?: [string, string][];
    options: [string, string][];
    /** Deal stage: "in that stage for more than N days". */
    days?: boolean;
};

const IS: [string, string][] = [
    ['is', 'is'],
    ['is_not', 'is not'],
];
const DAYS: [string, string][] = [
    ['older_than_days', 'more than'],
    ['within_days', 'within the last'],
];
const NEVER: [string, string][] = [...DAYS, ['is_empty', 'never']];

/** Every condition with its choices, from the workspace's own stages, reasons, numbers, tags, team and fields. */
export function useConditionDefs(): ConditionDef[] {
    const stages = useStages().data ?? [];
    const pipeline = usePipeline().data;
    const numbers = usePhoneNumbers().data ?? [];
    const tags = useTags().data ?? [];
    const owners = useTeamOwners();
    const fields = useContactFields().data ?? [];
    const sources = useQuery({
        queryKey: ['contacts', 'count', 'sources'],
        queryFn: () => api<{ data: { sources: { value: string; count: number }[] } }>('contacts/count').then((r) => r.data.sources),
        staleTime: 60_000,
    }).data;

    const reasons: [string, string][] = [
        ...(pipeline?.lost_reasons ?? []).map((r): [string, string] => [r.name, r.deals ? `${r.name} · ${r.deals} deal${r.deals === 1 ? '' : 's'}` : r.name]),
        ...(pipeline?.typed_reasons ?? []).map((r): [string, string] => [r.reason, `“${r.reason.replace(/^Other: /, '')}” (typed under Other)`]),
        ...(pipeline?.other ? [['Other', 'Any reason typed under Other'] as [string, string]] : []),
        ['No reason recorded', 'No reason recorded'],
    ];

    return [
        {
            field: 'deal_stage',
            label: 'Deal stage',
            group: 'Deals',
            kind: 'multi',
            ops: IS,
            days: true,
            options: stages.filter((s) => !s.archived).map((s) => [s.id, s.name]),
        },
        {
            field: 'bought',
            label: 'Has bought before',
            group: 'Deals',
            kind: 'enum',
            options: [
                ['yes', 'Yes, has a Won deal'],
                ['no', 'No Won deal yet'],
            ],
        },
        { field: 'last_won', label: 'Last purchase', group: 'Deals', kind: 'days', ops: DAYS, options: [] },
        { field: 'lost_reason', label: 'Lost a deal because', group: 'Deals', kind: 'multi', options: reasons },
        { field: 'last_inbound_at', label: 'Customer last wrote', group: 'Conversation', kind: 'days', ops: NEVER, options: [] },
        {
            field: 'window',
            label: 'WhatsApp window',
            group: 'Conversation',
            kind: 'enum',
            options: [
                ['open', 'Open: a normal reply is possible'],
                ['closed', 'Closed: template only'],
            ],
        },
        {
            field: 'phone_number',
            label: 'WhatsApp number',
            group: 'Conversation',
            kind: 'multi',
            ops: IS,
            options: numbers.map((n) => [n.id, n.verified_name || n.display_phone_number || 'Number']),
        },
        {
            field: 'consent_state',
            label: 'Marketing consent',
            group: 'Marketing',
            kind: 'multi',
            ops: IS,
            options: [
                ['opted_in', 'Opted in'],
                ['unknown', 'Unknown'],
                ['opted_out', 'Opted out'],
            ],
        },
        { field: 'last_marketing_at', label: 'Last marketing message', group: 'Marketing', kind: 'days', ops: NEVER, options: [] },
        {
            field: 'tags',
            label: 'Tag',
            group: 'Contact',
            kind: 'multi',
            ops: [
                ['has', 'is'],
                ['not_has', 'is not'],
            ],
            options: tags.map((t) => [t.name, t.name]),
        },
        {
            field: 'owner',
            label: 'Contact owner',
            group: 'Contact',
            kind: 'multi',
            ops: IS,
            options: [...owners.map((o): [string, string] => [o.id, o.name]), ['none', 'No owner']],
        },
        { field: 'source', label: 'Source', group: 'Contact', kind: 'multi', ops: IS, options: (sources ?? []).map((s) => [s.value, contactSource(s.value)]) },
        // WhatsApp usernames: customers who hide their phone are still messaged by their WhatsApp user ID.
        {
            field: 'phone_known',
            label: 'Phone number',
            group: 'Contact',
            kind: 'enum',
            options: [
                ['known', 'Known'],
                ['hidden', 'Hidden (uses a WhatsApp username)'],
            ],
        },
        {
            field: 'has_username',
            label: 'Has a WhatsApp username',
            group: 'Contact',
            kind: 'enum',
            options: [
                ['yes', 'Yes'],
                ['no', 'No'],
            ],
        },
        ...fields.map(fieldDef),
    ];
}

/** Custom fields: dropdown and Yes/No pick a value, Number compares, the rest are filled in or empty. */
function fieldDef(f: ContactField): ConditionDef {
    const base = { field: `attr:${f.key}`, label: f.label, group: 'Contact fields' as const };
    if (f.type === 'select' || f.type === 'boolean')
        return {
            ...base,
            kind: 'enum',
            ops: [
                ['equals', 'is'],
                ['not_equals', 'is not'],
            ],
            options:
                f.type === 'boolean'
                    ? [
                          ['true', 'Yes'],
                          ['false', 'No'],
                      ]
                    : (f.options ?? []).map((o) => [o, o]),
        };
    if (f.type === 'number')
        return {
            ...base,
            kind: 'num',
            ops: [
                ['gt', 'more than'],
                ['lt', 'less than'],
            ],
            options: [],
        };

    return {
        ...base,
        kind: 'none',
        ops: [
            ['is_not_empty', 'is filled in'],
            ['is_empty', 'is empty'],
        ],
        options: [],
    };
}

const asList = (v: SegmentRule['value']): string[] => (Array.isArray(v) ? v : v === undefined || v === '' ? [] : [String(v)]);

/** "Deal stage is Quoted for more than 2 days", "Customer last wrote more than 14 days ago". */
export function ruleText(rule: SegmentRule, defs: ConditionDef[]): string {
    const d = defs.find((x) => x.field === rule.field);
    if (!d) return rule.field.startsWith('attr:') ? 'Removed field' : rule.field;
    const op = d.ops?.find(([k]) => k === rule.op)?.[1] ?? '';
    const name = (v: string) => (d.options.find(([k]) => k === v)?.[1] ?? v).split(':')[0]!.replace(/ · \d+ deals?$/, '');
    const n = Number(rule.value);
    if (d.kind === 'enum') return d.ops ? `${d.label} ${op} ${name(String(rule.value))}` : `${d.label}: ${name(String(rule.value))}`;
    if (d.kind === 'multi')
        return `${d.label} ${op ? `${op} ` : ''}${asList(rule.value).map(name).join(' or ')}${rule.days ? ` for more than ${rule.days} day${rule.days > 1 ? 's' : ''}` : ''}`;
    if (d.kind === 'days')
        return rule.op === 'is_empty' ? `${d.label}: never` : `${d.label} ${op} ${n} day${n === 1 ? '' : 's'}${rule.op === 'older_than_days' ? ' ago' : ''}`;
    if (d.kind === 'num') return `${d.label} ${op} ${rule.value}`;

    return `${d.label} ${op}`;
}

// ── The bar: search, chips, "+ Filter" ───────────────────────────────────────────────────────

export function ConditionChips({ rules, onChange, defs }: { rules: SegmentRule[]; onChange: (r: SegmentRule[]) => void; defs: ConditionDef[] }) {
    return (
        <>
            {rules.map((r, i) => (
                <EditPopover
                    key={i}
                    defs={defs}
                    rule={r}
                    onApply={(next) => onChange(rules.map((x, j) => (j === i ? next : x)))}
                    onRemove={() => onChange(rules.filter((_, j) => j !== i))}
                >
                    <button
                        type="button"
                        className={cn(
                            'inline-flex items-center gap-1.5 rounded-full border border-[#cfe7a0] bg-[#f3fadf] py-1 pr-1 pl-2.5 text-[12.5px] font-medium hover:border-good',
                            !defs.some((d) => d.field === r.field) && 'border-transparent bg-bad-bg text-bad',
                        )}
                    >
                        {ruleText(r, defs)}
                        <span
                            role="button"
                            tabIndex={0}
                            aria-label="Remove filter"
                            title="Remove filter"
                            onClick={(e) => {
                                e.stopPropagation();
                                onChange(rules.filter((_, j) => j !== i));
                            }}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.stopPropagation();
                                    onChange(rules.filter((_, j) => j !== i));
                                }
                            }}
                            className="rounded-full px-1 text-muted-foreground hover:bg-card hover:text-foreground"
                        >
                            <XIcon className="size-3" />
                        </span>
                    </button>
                </EditPopover>
            ))}
            <AddCondition defs={defs} onAdd={(r) => onChange([...rules, r])}>
                <Btn small>+ Filter</Btn>
            </AddCondition>
        </>
    );
}

/** "+ Filter" / "+ Add condition": pick a condition, then set it. */
export function AddCondition({ defs, onAdd, children }: { defs: ConditionDef[]; onAdd: (r: SegmentRule) => void; children: React.ReactNode }) {
    const [open, setOpen] = useState(false);
    const [def, setDef] = useState<ConditionDef | null>(null);
    const groups = [...new Set(defs.map((d) => d.group))];

    return (
        <Popover
            open={open}
            onOpenChange={(o) => {
                setOpen(o);
                if (!o) setDef(null);
            }}
        >
            <PopoverTrigger asChild>{children}</PopoverTrigger>
            <PopoverContent align="start" className="w-auto p-1">
                {def ? (
                    <Editor
                        def={def}
                        rule={fresh(def)}
                        onCancel={() => setOpen(false)}
                        onApply={(r) => {
                            onAdd(r);
                            setOpen(false);
                            setDef(null);
                        }}
                    />
                ) : (
                    <div className="max-h-[min(420px,70vh)] w-56 overflow-y-auto">
                        {groups.map((g) => (
                            <div key={g}>
                                <p className="px-2 pt-2 pb-1 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">{g}</p>
                                {defs
                                    .filter((d) => d.group === g)
                                    .map((d) => (
                                        <button
                                            key={d.field}
                                            type="button"
                                            onClick={() => setDef(d)}
                                            className="block w-full rounded px-2 py-1.5 text-left text-[13px] hover:bg-background"
                                        >
                                            {d.label}
                                        </button>
                                    ))}
                            </div>
                        ))}
                    </div>
                )}
            </PopoverContent>
        </Popover>
    );
}

export function EditPopover({
    defs,
    rule,
    onApply,
    onRemove,
    children,
}: {
    defs: ConditionDef[];
    rule: SegmentRule;
    onApply: (r: SegmentRule) => void;
    onRemove: () => void;
    children: React.ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const def = defs.find((d) => d.field === rule.field);

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>{children}</PopoverTrigger>
            <PopoverContent align="start" className="w-auto p-1">
                {def ? (
                    <Editor
                        def={def}
                        rule={rule}
                        onCancel={() => setOpen(false)}
                        onRemove={() => {
                            onRemove();
                            setOpen(false);
                        }}
                        onApply={(r) => {
                            onApply(r);
                            setOpen(false);
                        }}
                    />
                ) : (
                    <div className="w-64 p-2 text-[13px]">
                        This field was removed, so the condition no longer works.{' '}
                        <Lnk className="text-bad" onClick={onRemove}>
                            Remove it
                        </Lnk>
                    </div>
                )}
            </PopoverContent>
        </Popover>
    );
}

function fresh(def: ConditionDef): SegmentRule {
    const op = def.ops?.[0]?.[0] ?? 'is';
    if (def.kind === 'enum') return { field: def.field, op, value: def.options[0]?.[0] ?? '' };
    if (def.kind === 'multi') return { field: def.field, op, value: [] };
    if (def.kind === 'days' || def.kind === 'num') return { field: def.field, op, value: 7 };

    return { field: def.field, op };
}

function Editor({
    def,
    rule,
    onApply,
    onCancel,
    onRemove,
}: {
    def: ConditionDef;
    rule: SegmentRule;
    onApply: (r: SegmentRule) => void;
    onCancel: () => void;
    onRemove?: () => void;
}) {
    const [op, setOp] = useState(rule.op);
    const [values, setValues] = useState<string[]>(asList(rule.value));
    const [n, setN] = useState<string>(def.kind === 'days' || def.kind === 'num' ? String(rule.value ?? 7) : '7');
    const [days, setDays] = useState(rule.days ?? 0);
    const [error, setError] = useState('');
    const needsNumber = (def.kind === 'days' && op !== 'is_empty') || def.kind === 'num';

    const apply = () => {
        if ((def.kind === 'multi' || def.kind === 'enum') && values.length === 0) return setError('Tick at least one.');
        if (needsNumber && (n.trim() === '' || Number.isNaN(Number(n)) || Number(n) < 0)) return setError('Enter a number.');
        const r: SegmentRule = { field: def.field, op };
        if (def.kind === 'multi') r.value = values;
        if (def.kind === 'enum') r.value = values[0];
        if (needsNumber) r.value = Number(n);
        if (def.days && days > 0) r.days = days;
        onApply(r);
    };

    return (
        <div className="flex w-[300px] flex-col gap-2 px-2 pt-2 pb-1 text-[13px]">
            <b className="text-[13.5px]">{def.label}</b>
            {def.ops && (
                <select
                    value={op}
                    onChange={(e) => setOp(e.target.value)}
                    aria-label="Condition"
                    className="h-[29px] rounded-md border bg-card px-1.5 text-[13px]"
                >
                    {def.ops.map(([k, l]) => (
                        <option key={k} value={k}>
                            {l}
                        </option>
                    ))}
                </select>
            )}
            {(def.kind === 'multi' || def.kind === 'enum') && (
                <div className="flex max-h-[220px] flex-col gap-0.5 overflow-y-auto">
                    {def.options.length === 0 && <p className="py-1 text-muted-foreground">Nothing to choose yet.</p>}
                    {def.options.map(([v, l]) => (
                        <label key={v} className="flex cursor-pointer items-center gap-2 rounded px-0.5 py-1 hover:bg-background">
                            <input
                                type={def.kind === 'multi' ? 'checkbox' : 'radio'}
                                name={`ce-${def.field}`}
                                checked={values.includes(v)}
                                onChange={(e) =>
                                    setValues(def.kind === 'enum' ? [v] : e.target.checked ? [...new Set([...values, v])] : values.filter((x) => x !== v))
                                }
                            />
                            {l}
                        </label>
                    ))}
                </div>
            )}
            {def.days && (
                <label className="flex items-center gap-1.5 text-ink-2">
                    <input type="checkbox" checked={days > 0} onChange={(e) => setDays(e.target.checked ? days || 2 : 0)} />
                    In that stage for more than
                    <input
                        type="number"
                        min={1}
                        value={days || 2}
                        disabled={days === 0}
                        onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 1))}
                        className="h-[27px] w-[60px] rounded-md border bg-card px-1.5"
                    />
                    days
                </label>
            )}
            {needsNumber && (
                <label className="flex items-center gap-1.5 text-ink-2">
                    <input
                        type="number"
                        min={0}
                        value={n}
                        onChange={(e) => setN(e.target.value)}
                        className="h-[27px] w-[70px] rounded-md border bg-card px-1.5"
                    />
                    {def.kind === 'days' ? (op === 'older_than_days' ? 'days ago' : 'days') : ''}
                </label>
            )}
            {error && <p className="rounded-lg bg-warn-bg px-2.5 py-2 text-[12.5px] text-ink-2">{error}</p>}
            <div className="mt-0.5 flex items-center gap-1.5">
                {onRemove && (
                    <Lnk className="text-bad" onClick={onRemove}>
                        Remove
                    </Lnk>
                )}
                <span className="flex-1" />
                <Btn small onClick={onCancel}>
                    Cancel
                </Btn>
                <Btn small primary onClick={apply}>
                    Apply
                </Btn>
            </div>
        </div>
    );
}

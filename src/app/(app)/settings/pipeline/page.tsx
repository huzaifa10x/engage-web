'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { useSession } from '@/components/app/session';
import { Lnk } from '@/components/crm/ui';
import { LastChangedLine } from '@/components/settings/last-changed';
import { dropTarget, Grip, inlineInput, Lock, rowCls, SaveState, SetCard, SetPage, WarnBox } from '@/components/settings/set-ui';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { ApiError, errorMessage } from '@/lib/api';
import { P } from '@/lib/permissions';
import { keys, savePipeline, usePipeline } from '@/lib/queries';
import type { PipelineSettings } from '@/lib/types';
import { cn } from '@/lib/utils';

type StageRow = { key: string; id: string | null; name: string; deals: number };
type ReasonRow = { key: string; id: string | null; name: string; deals: number };
type Draft = {
    stages: StageRow[];
    won: string;
    lost: string;
    reasons: ReasonRow[];
    other: boolean;
    moves: Record<string, string>;
    reasonMoves: Record<string, string | null>;
    promote: string[];
};

let seq = 0;
const fromServer = (p: PipelineSettings): Draft => ({
    stages: p.stages.map((s) => ({ key: s.id, id: s.id, name: s.name, deals: s.deals })),
    won: p.won?.name ?? 'Won',
    lost: p.lost?.name ?? 'Lost',
    reasons: p.lost_reasons.map((r) => ({ key: r.id, id: r.id, name: r.name, deals: r.deals })),
    other: p.other,
    moves: {},
    reasonMoves: {},
    promote: [],
});
const move = <T,>(list: T[], i: number, by: number) => {
    const next = [...list];
    const [x] = next.splice(i, 1);
    next.splice(Math.max(0, Math.min(next.length, i + by)), 0, x!);

    return next;
};

/**
 * Settings › Contacts & CRM › Pipeline stages (handoff IV): the workspace's open stages in order,
 * then Won and Lost (fixed at the end, renamable), and the lost reasons, edited as one draft with
 * Save and Discard. Removing a stage that has deals asks where they go; save is blocked until
 * every one is mapped. Owners and Admins only.
 */
export default function PipelineStagesPage() {
    const { can } = useSession();
    const qc = useQueryClient();
    const pipeline = usePipeline(true);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [deleting, setDeleting] = useState<string | null>(null);
    const [target, setTarget] = useState('');
    const base = useMemo(() => (pipeline.data ? fromServer(pipeline.data) : null), [pipeline.data]);
    const d = draft ?? base;
    const dirty = draft !== null;
    useEffect(() => {
        window.onbeforeunload = dirty ? () => true : null;

        return () => {
            window.onbeforeunload = null;
        };
    }, [dirty]);

    if (!can(P.SettingsManage)) return <p className="text-muted-foreground">Only Owners and Admins manage pipeline stages.</p>;
    if (!pipeline.data || !d) return <Skeleton className="h-96" />;

    const edit = (fn: (x: Draft) => Draft) => setDraft(fn(d));
    const removed = pipeline.data.stages.filter((s) => !d.stages.some((r) => r.id === s.id));
    const removedReasons = pipeline.data.lost_reasons.filter((r) => !d.reasons.some((x) => x.id === r.id));
    const flow = [...d.stages.map((s) => s.name || '…'), d.won].join(' → ') + ` / ${d.lost}`;

    const save = async () => {
        setError(null);
        const names = [...d.stages.map((s) => s.name.trim()), d.won.trim(), d.lost.trim()];
        if (d.stages.length === 0) return setError('Keep at least one open stage.');
        if (names.some((n) => !n)) return setError('Every stage needs a name.');
        if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) return setError('Two stages have the same name.');
        const unmapped = removed.find((s) => s.deals > 0 && !d.moves[s.id]);
        if (unmapped) return setError(`Choose where the deals in “${unmapped.name}” go.`);
        setSaving(true);
        try {
            const saved = await savePipeline({
                stages: d.stages.map((s) => ({ id: s.id, name: s.name.trim() })),
                won: { name: d.won.trim() },
                lost: { name: d.lost.trim() },
                moves: d.moves,
                lost_reasons: d.reasons.map((r) => ({ id: r.id, name: r.name.trim() })),
                other: d.other,
                reason_moves: d.reasonMoves,
                promote: d.promote,
            });
            qc.setQueryData(['crm', 'pipeline'], saved);
            void qc.invalidateQueries({ queryKey: keys.stages });
            void qc.invalidateQueries({ queryKey: ['contacts'] });
            setDraft(null);
            toast.success('Pipeline saved. Columns, Move to buttons and menus use the new list.');
        } catch (e) {
            setError(e instanceof ApiError ? (Object.values(e.fields)[0]?.[0] ?? e.message) : errorMessage(e));
        } finally {
            setSaving(false);
        }
    };

    const reorder = (k: 'stages' | 'reasons') => (from: number, to: number) =>
        edit((x) => {
            const list = x[k] as (StageRow | ReasonRow)[];
            if (to < 0 || to >= list.length) return x;

            return { ...x, [k]: move(list, from, to - from) };
        });
    const moveStages = reorder('stages');
    const moveReasons = reorder('reasons');
    // Deals that will sit in each stage after saving (its own, plus those moved in from deleted stages).
    const count = (s: StageRow) => s.deals + removed.filter((r) => d.moves[r.id] === (s.id ?? s.name.trim())).reduce((n, r) => n + r.deals, 0);
    const plural = (n: number) => `${n} deal${n === 1 ? '' : 's'}`;
    const remove = (s: StageRow) => {
        if (d.stages.length === 1) return setError('Keep at least one open stage.');
        setError(null);
        if (!s.id || count(s) === 0) return edit((x) => ({ ...x, stages: x.stages.filter((r) => r.key !== s.key) }));
        setDeleting(s.key);
        setTarget('');
    };
    const removeGo = (s: StageRow) => {
        if (!target) return;
        edit((x) => {
            const moves = Object.fromEntries(Object.entries(x.moves).map(([k, v]) => [k, v === s.id ? target : v]));

            return { ...x, stages: x.stages.filter((r) => r.key !== s.key), moves: { ...moves, [s.id!]: target } };
        });
        setDeleting(null);
    };
    const chip = 'rounded border bg-card px-2 py-0.5 text-[12.5px] font-semibold';

    return (
        <SetPage
            dirty={dirty}
            title="Pipeline stages"
            description={
                <>
                    The steps a deal moves through. Deal chips, “Move to” buttons, pipeline columns and segments all use this list.
                    <LastChangedLine last={pipeline.data.last_changed.stages ?? pipeline.data.last_changed.lost_reasons} />
                </>
            }
            actions={
                <SaveState dirty={dirty} saving={saving} onDiscard={() => (setDraft(null), setError(null), setDeleting(null))} onSave={() => void save()} />
            }
        >
            <div className="flex max-w-[760px] flex-wrap items-center gap-1.5" aria-label="Preview">
                {d.stages.map((s) => (
                    <span key={s.key} className="contents">
                        <span className={chip}>{s.name.trim() || 'Unnamed'}</span>
                        <span className="text-muted-foreground">→</span>
                    </span>
                ))}
                <span className={cn(chip, 'border-transparent bg-good-bg text-good')}>{d.won || 'Won'}</span>
                <span className="text-muted-foreground">/</span>
                <span className={cn(chip, 'border-transparent bg-bad-bg text-bad')}>{d.lost || 'Lost'}</span>
            </div>

            <SetCard title="Open stages" note="Drag ⋮⋮ to reorder. A deal moves from top to bottom, then to Won or Lost.">
                <div className="flex flex-col gap-1.5">
                    {d.stages.map((s, i) => (
                        <div key={s.key} className="flex flex-col gap-1.5">
                            <div className={rowCls} {...dropTarget(i, moveStages)}>
                                <Grip index={i} label={s.name || 'stage'} onMove={moveStages} />
                                <input
                                    value={s.name}
                                    maxLength={40}
                                    placeholder="Stage name"
                                    aria-label={`Stage ${i + 1} name`}
                                    autoFocus={!s.id && !s.name}
                                    onChange={(e) =>
                                        edit((x) => ({ ...x, stages: x.stages.map((r) => (r.key === s.key ? { ...r, name: e.target.value } : r)) }))
                                    }
                                    className={inlineInput}
                                />
                                <span className="min-w-16 text-right text-[12.5px] text-muted-foreground">{plural(count(s))}</span>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-6 px-2 text-[12.5px]"
                                    onClick={() => remove(s)}
                                    aria-label={`Delete ${s.name}`}
                                >
                                    Delete
                                </Button>
                            </div>
                            {deleting === s.key && (
                                <WarnBox className="flex flex-wrap items-center gap-2">
                                    <b className="font-semibold">
                                        {count(s) === 1 ? '1 deal is' : `${count(s)} deals are`} in {s.name}.
                                    </b>
                                    Move {count(s) === 1 ? 'it' : 'them'} to
                                    <Select value={target} onValueChange={setTarget}>
                                        <SelectTrigger size="sm" className="w-44 bg-card" aria-label={`Move the deals in ${s.name} to`}>
                                            <SelectValue placeholder="Choose a stage" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {d.stages
                                                .filter((r) => r.key !== s.key && r.name.trim())
                                                .map((r) => (
                                                    <SelectItem key={r.key} value={r.id ?? r.name.trim()}>
                                                        {r.name}
                                                    </SelectItem>
                                                ))}
                                        </SelectContent>
                                    </Select>
                                    <Button size="sm" variant="destructive" disabled={!target} onClick={() => removeGo(s)}>
                                        Move deals and delete
                                    </Button>
                                    <Lnk onClick={() => setDeleting(null)}>Cancel</Lnk>
                                </WarnBox>
                            )}
                        </div>
                    ))}
                </div>
                <div>
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={d.stages.length >= 28}
                        onClick={() => edit((x) => ({ ...x, stages: [...x.stages, { key: `new-${++seq}`, id: null, name: '', deals: 0 }] }))}
                    >
                        + Add stage
                    </Button>
                </div>
            </SetCard>

            <SetCard title="Closing stages" note="Always at the end. You can rename them, but not move or delete them.">
                {(
                    [
                        ['won', d.won, pipeline.data.won?.deals ?? 0, 'Closes the deal as won'],
                        ['lost', d.lost, pipeline.data.lost?.deals ?? 0, 'Closes the deal as lost · asks for a reason'],
                    ] as const
                ).map(([k, name, deals, what]) => (
                    <div key={k} className={cn(rowCls, 'bg-muted/50')}>
                        <Lock />
                        <input
                            value={name}
                            maxLength={40}
                            aria-label={k === 'won' ? 'Won stage name' : 'Lost stage name'}
                            onChange={(e) => edit((x) => ({ ...x, [k]: e.target.value }))}
                            className={inlineInput}
                        />
                        <span className="text-[12px] whitespace-nowrap text-muted-foreground max-sm:hidden">{what}</span>
                        <span className="min-w-16 text-right text-[12.5px] text-muted-foreground">{plural(deals)}</span>
                    </div>
                ))}
            </SetCard>

            {removed.some((s) => s.deals > 0 && !d.moves[s.id]) && (
                <WarnBox>Some deals are in stages that won’t exist after saving. Discard and delete the stage again to choose where they go.</WarnBox>
            )}

            <SetCard
                title="Lost reasons"
                note={`Agents must pick one when a deal moves to ${d.lost}. The pipeline’s lost summary and the segment condition “Lost a deal because” use this list.`}
            >
                <div className="flex flex-col gap-1.5">
                    {d.reasons.map((r, i) => (
                        <div key={r.key} className={rowCls} {...dropTarget(i, moveReasons)}>
                            <Grip index={i} label={r.name || 'reason'} onMove={moveReasons} />
                            <input
                                value={r.name}
                                maxLength={80}
                                placeholder="Reason"
                                aria-label={`Lost reason ${i + 1}`}
                                autoFocus={!r.id && !r.name}
                                onChange={(e) => edit((x) => ({ ...x, reasons: x.reasons.map((y) => (y.key === r.key ? { ...y, name: e.target.value } : y)) }))}
                                className={inlineInput}
                            />
                            <span className="min-w-16 text-right text-[12.5px] text-muted-foreground">{plural(r.deals)}</span>
                            <Button
                                size="sm"
                                variant="outline"
                                className="h-6 px-2 text-[12.5px]"
                                aria-label={`Delete ${r.name}`}
                                onClick={() => edit((x) => ({ ...x, reasons: x.reasons.filter((y) => y.key !== r.key) }))}
                            >
                                Delete
                            </Button>
                        </div>
                    ))}
                    {/* Other is fixed at the end: switch it off, never move or delete it. */}
                    <div className={cn(rowCls, 'bg-muted/50 py-2')}>
                        <Lock />
                        <span className="min-w-0 flex-1 px-2 text-[14px] font-medium">
                            Other <span className="font-normal text-muted-foreground">· the agent types a reason</span>
                        </span>
                        <span className="min-w-16 text-right text-[12.5px] text-muted-foreground">
                            {plural(pipeline.data.typed_reasons.reduce((n, t) => n + t.deals, 0))}
                        </span>
                        <Switch checked={d.other} onCheckedChange={(v) => edit((x) => ({ ...x, other: v }))} aria-label="Allow Other" />
                    </div>
                </div>
                {removedReasons
                    .filter((r) => r.deals > 0)
                    .map((r) => (
                        <WarnBox key={r.id} className="flex flex-wrap items-center gap-2">
                            <span>
                                {plural(r.deals)} lost because “{r.name}”:
                            </span>
                            <Select
                                value={d.reasonMoves[r.id] ?? '__keep__'}
                                onValueChange={(v) => edit((x) => ({ ...x, reasonMoves: { ...x.reasonMoves, [r.id]: v === '__keep__' ? null : v } }))}
                            >
                                <SelectTrigger size="sm" className="w-60 bg-card" aria-label={`Deals lost because ${r.name}`}>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="__keep__">Keep it on those deals</SelectItem>
                                    {d.reasons
                                        .filter((y) => y.name.trim())
                                        .map((y) => (
                                            <SelectItem key={y.key} value={y.name.trim()}>
                                                Move them to “{y.name}”
                                            </SelectItem>
                                        ))}
                                </SelectContent>
                            </Select>
                        </WarnBox>
                    ))}
                <div className="flex flex-wrap items-center gap-4">
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() => edit((x) => ({ ...x, reasons: [...x.reasons, { key: `new-${++seq}`, id: null, name: '', deals: 0 }] }))}
                    >
                        + Add reason
                    </Button>
                </div>
                {pipeline.data.typed_reasons.length > 0 && (
                    <div className="mt-1 flex flex-col gap-1 border-t pt-3 text-[13px]">
                        <span className="text-[12px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">Typed by agents under Other</span>
                        {pipeline.data.typed_reasons.map((t) => {
                            const made = d.promote.includes(t.reason);

                            return (
                                <span key={t.reason} className="flex items-center gap-2">
                                    <span className="min-w-0 flex-1 truncate">
                                        {t.reason} <span className="text-muted-foreground">· {plural(t.deals)}</span>
                                    </span>
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        disabled={made}
                                        onClick={() =>
                                            edit((x) => ({
                                                ...x,
                                                promote: [...x.promote, t.reason],
                                                reasons: [...x.reasons, { key: `new-${++seq}`, id: null, name: t.reason, deals: t.deals }],
                                            }))
                                        }
                                    >
                                        {made ? 'Added' : 'Make it a reason'}
                                    </Button>
                                </span>
                            );
                        })}
                    </div>
                )}
            </SetCard>

            {error && <WarnBox className="border-bad/40 bg-bad-bg text-bad">{error}</WarnBox>}
        </SetPage>
    );
}

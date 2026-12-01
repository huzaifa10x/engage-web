'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/app/page-header';
import { useSession } from '@/components/app/session';
import { LastChangedLine } from '@/components/settings/last-changed';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { ApiError, errorMessage } from '@/lib/api';
import { P } from '@/lib/permissions';
import { keys, savePipeline, usePipeline } from '@/lib/queries';
import type { PipelineSettings } from '@/lib/types';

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

    return (
        <div className="mx-auto grid max-w-3xl gap-4 pb-20">
            <PageHeader
                title="Pipeline stages"
                description={
                    <>
                        Your own stages, in order. Won and Lost always come last. Agents must pick a lost reason when a deal moves to {d.lost}.
                        <LastChangedLine last={pipeline.data.last_changed.stages ?? pipeline.data.last_changed.lost_reasons} />
                    </>
                }
            />
            <p className="rounded-lg bg-muted px-3 py-2 text-[13px]" aria-label="Preview">
                {flow}
            </p>

            <Card className="gap-0 p-0">
                <ul className="divide-y">
                    {d.stages.map((s, i) => (
                        <li key={s.key} className="flex items-center gap-2 px-3 py-2">
                            <span className="w-6 text-center text-[12px] text-muted-foreground tabular-nums">{i + 1}</span>
                            <Input
                                value={s.name}
                                maxLength={40}
                                aria-label={`Stage ${i + 1} name`}
                                onChange={(e) => edit((x) => ({ ...x, stages: x.stages.map((r) => (r.key === s.key ? { ...r, name: e.target.value } : r)) }))}
                                className="h-9 flex-1"
                            />
                            <span className="w-16 text-right text-[12px] text-muted-foreground">{s.deals} deals</span>
                            <Button
                                size="icon-sm"
                                variant="ghost"
                                aria-label="Move up"
                                disabled={i === 0}
                                onClick={() => edit((x) => ({ ...x, stages: move(x.stages, i, -1) }))}
                            >
                                <ArrowUpIcon />
                            </Button>
                            <Button
                                size="icon-sm"
                                variant="ghost"
                                aria-label="Move down"
                                disabled={i === d.stages.length - 1}
                                onClick={() => edit((x) => ({ ...x, stages: move(x.stages, i, 1) }))}
                            >
                                <ArrowDownIcon />
                            </Button>
                            <Button
                                size="icon-sm"
                                variant="ghost"
                                aria-label={`Remove ${s.name}`}
                                disabled={d.stages.length === 1}
                                onClick={() => edit((x) => ({ ...x, stages: x.stages.filter((r) => r.key !== s.key) }))}
                            >
                                <Trash2Icon />
                            </Button>
                        </li>
                    ))}
                    {[
                        ['won', d.won, pipeline.data.won?.deals ?? 0],
                        ['lost', d.lost, pipeline.data.lost?.deals ?? 0],
                    ].map(([k, name, deals]) => (
                        <li key={k as string} className="flex items-center gap-2 bg-muted/40 px-3 py-2">
                            <span className="w-6 text-center text-[11px] font-semibold text-muted-foreground uppercase">{k === 'won' ? 'W' : 'L'}</span>
                            <Input
                                value={name as string}
                                maxLength={40}
                                aria-label={k === 'won' ? 'Won stage name' : 'Lost stage name'}
                                onChange={(e) => edit((x) => ({ ...x, [k as string]: e.target.value }))}
                                className="h-9 flex-1"
                            />
                            <span className="w-16 text-right text-[12px] text-muted-foreground">{deals as number} deals</span>
                            <span className="w-[104px] text-[11px] text-muted-foreground">Fixed at the end</span>
                        </li>
                    ))}
                </ul>
                <div className="border-t px-3 py-2">
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={d.stages.length >= 28}
                        onClick={() => edit((x) => ({ ...x, stages: [...x.stages, { key: `new-${++seq}`, id: null, name: '', deals: 0 }] }))}
                    >
                        <PlusIcon /> Add stage
                    </Button>
                </div>
            </Card>

            {removed.filter((s) => s.deals > 0).length > 0 && (
                <Card className="gap-2 border-warn/40 p-4 text-[13px]">
                    <b className="font-semibold">Where do their deals go?</b>
                    {removed
                        .filter((s) => s.deals > 0)
                        .map((s) => (
                            <label key={s.id} className="flex flex-wrap items-center gap-2">
                                <span className="min-w-40">
                                    {s.deals} deals in “{s.name}”
                                </span>
                                <Select value={d.moves[s.id] ?? ''} onValueChange={(v) => edit((x) => ({ ...x, moves: { ...x.moves, [s.id]: v } }))}>
                                    <SelectTrigger size="sm" className="w-52" aria-label={`Move the deals in ${s.name} to`}>
                                        <SelectValue placeholder="Choose a stage" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {d.stages
                                            .filter((r) => r.name.trim())
                                            .map((r) => (
                                                <SelectItem key={r.key} value={r.id ?? r.name.trim()}>
                                                    {r.name}
                                                </SelectItem>
                                            ))}
                                    </SelectContent>
                                </Select>
                            </label>
                        ))}
                </Card>
            )}

            <Card className="gap-3 p-4">
                <div>
                    <b className="block font-semibold">Lost reasons</b>
                    <span className="text-[13px] text-muted-foreground">
                        Agents must pick one when a deal moves to {d.lost}. Renaming updates the deals that use it.
                    </span>
                </div>
                <ul className="grid gap-1.5">
                    {d.reasons.map((r, i) => (
                        <li key={r.key} className="flex items-center gap-2">
                            <Input
                                value={r.name}
                                maxLength={80}
                                aria-label={`Lost reason ${i + 1}`}
                                onChange={(e) => edit((x) => ({ ...x, reasons: x.reasons.map((y) => (y.key === r.key ? { ...y, name: e.target.value } : y)) }))}
                                className="h-9 flex-1"
                            />
                            <span className="w-16 text-right text-[12px] text-muted-foreground">{r.deals} deals</span>
                            <Button
                                size="icon-sm"
                                variant="ghost"
                                aria-label="Move up"
                                disabled={i === 0}
                                onClick={() => edit((x) => ({ ...x, reasons: move(x.reasons, i, -1) }))}
                            >
                                <ArrowUpIcon />
                            </Button>
                            <Button
                                size="icon-sm"
                                variant="ghost"
                                aria-label={`Remove ${r.name}`}
                                onClick={() => edit((x) => ({ ...x, reasons: x.reasons.filter((y) => y.key !== r.key) }))}
                            >
                                <Trash2Icon />
                            </Button>
                        </li>
                    ))}
                </ul>
                {removedReasons
                    .filter((r) => r.deals > 0)
                    .map((r) => (
                        <label key={r.id} className="flex flex-wrap items-center gap-2 text-[13px]">
                            <span className="min-w-40">
                                {r.deals} deals lost because “{r.name}”
                            </span>
                            <Select
                                value={d.reasonMoves[r.id] ?? '__keep__'}
                                onValueChange={(v) => edit((x) => ({ ...x, reasonMoves: { ...x.reasonMoves, [r.id]: v === '__keep__' ? null : v } }))}
                            >
                                <SelectTrigger size="sm" className="w-56" aria-label={`Deals lost because ${r.name}`}>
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
                        </label>
                    ))}
                <div className="flex flex-wrap items-center gap-3">
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() => edit((x) => ({ ...x, reasons: [...x.reasons, { key: `new-${++seq}`, id: null, name: '', deals: 0 }] }))}
                    >
                        <PlusIcon /> Add reason
                    </Button>
                    <label className="flex items-center gap-2 text-[13px]">
                        <Switch checked={d.other} onCheckedChange={(v) => edit((x) => ({ ...x, other: v }))} /> Other (the agent types a reason)
                    </label>
                </div>
                {pipeline.data.typed_reasons.length > 0 && (
                    <div className="grid gap-1 border-t pt-3 text-[13px]">
                        <span className="text-muted-foreground">Typed by agents under Other</span>
                        {pipeline.data.typed_reasons.map((t) => {
                            const made = d.promote.includes(t.reason);

                            return (
                                <span key={t.reason} className="flex items-center gap-2">
                                    <span className="min-w-0 flex-1 truncate">
                                        {t.reason} · {t.deals} deals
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
            </Card>

            {error && (
                <p role="alert" className="text-[13px] text-bad">
                    {error}
                </p>
            )}
            {dirty && (
                <div className="sticky bottom-4 flex items-center justify-end gap-2 rounded-xl border bg-card p-3 shadow-lg">
                    <span className="mr-auto text-[13px] text-muted-foreground">Unsaved changes. Nothing changes until you save.</span>
                    <Button variant="outline" onClick={() => (setDraft(null), setError(null))}>
                        Discard
                    </Button>
                    <Button onClick={() => void save()} disabled={saving}>
                        {saving ? 'Saving…' : 'Save changes'}
                    </Button>
                </div>
            )}
        </div>
    );
}

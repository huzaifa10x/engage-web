'use client';

import { useQueryClient } from '@tanstack/react-query';
import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { DateField } from '@/components/app/date-field';
import { Field, FormError } from '@/components/app/field';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { api, ApiError, errorMessage } from '@/lib/api';
import {
    deleteCannedResponse,
    saveCannedResponse,
    updateInboxSettings,
    useCannedResponses,
    useInboxSettings,
    useMembers,
    usePhoneNumbers,
} from '@/lib/queries';
import type { CannedResponse, InboxSettings, WeekHours } from '@/lib/types';
import { confirmAction } from '@/components/ui/confirm';

const DAYS: [keyof InboxSettings['business_hours']['days'], string][] = [
    ['mon', 'Monday'],
    ['tue', 'Tuesday'],
    ['wed', 'Wednesday'],
    ['thu', 'Thursday'],
    ['fri', 'Friday'],
    ['sat', 'Saturday'],
    ['sun', 'Sunday'],
];

// UAE businesses differ: one click sets the days off, then adjust hours per day.
const WEEKENDS: [string, (keyof WeekHours)[]][] = [
    ['Saturday–Sunday off', ['sat', 'sun']],
    ['Friday–Saturday off', ['fri', 'sat']],
    ['Friday off', ['fri']],
    ['Sunday off', ['sun']],
];

const firstError = (e: unknown) => (e instanceof ApiError ? (Object.values(e.fields)[0]?.[0] ?? e.message) : errorMessage(e));

/** Seven days, each open or closed with its hours, plus weekend presets. */
function WeekEditor({ week, onChange, disabled }: { week: WeekHours; onChange: (w: WeekHours) => void; disabled: boolean }) {
    const setDay = (day: keyof WeekHours, patch: Partial<WeekHours['mon']>) => onChange({ ...week, [day]: { ...week[day], ...patch } });
    const weekend = (off: (keyof WeekHours)[]) => {
        const next = { ...week };
        for (const [key] of DAYS) next[key] = { ...next[key], open: !off.includes(key) };
        onChange(next);
    };
    const copyMonday = () => {
        const next = { ...week };
        for (const [key] of DAYS) next[key] = { ...week.mon };
        onChange(next);
    };
    const time = (label: string, value: string | null | undefined, patch: (v: string) => Partial<WeekHours['mon']>, key: keyof WeekHours) => (
        <Input type="time" className="w-28" aria-label={label} disabled={disabled} value={value ?? ''} onChange={(e) => setDay(key, patch(e.target.value))} />
    );

    return (
        <div className="grid gap-2">
            <div className="flex flex-wrap gap-1.5">
                {WEEKENDS.map(([label, off]) => (
                    <Button key={label} type="button" size="sm" variant="outline" disabled={disabled} onClick={() => weekend(off)}>
                        {label}
                    </Button>
                ))}
                <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={copyMonday}>
                    Copy Monday to every day
                </Button>
            </div>
            {DAYS.map(([key, label]) => {
                const d = week[key];
                const hasBreak = !!d.from2 && !!d.to2;

                return (
                    <div key={key} className="flex flex-wrap items-center gap-2 text-sm">
                        <label className="flex w-36 items-center gap-2">
                            <Switch checked={d.open} disabled={disabled} aria-label={`${label} open`} onCheckedChange={(open) => setDay(key, { open })} />
                            {label}
                        </label>
                        {d.open ? (
                            <>
                                {time(`${label} opens`, d.from, (v) => ({ from: v }), key)}
                                <span className="text-muted-foreground">to</span>
                                {time(`${label} closes`, d.to, (v) => ({ to: v }), key)}
                                {hasBreak ? (
                                    <>
                                        <span className="text-muted-foreground">and</span>
                                        {time(`${label} opens again`, d.from2, (v) => ({ from2: v }), key)}
                                        <span className="text-muted-foreground">to</span>
                                        {time(`${label} closes again`, d.to2, (v) => ({ to2: v }), key)}
                                        <Button
                                            type="button"
                                            size="icon-sm"
                                            variant="ghost"
                                            aria-label={`Remove ${label}'s second range`}
                                            disabled={disabled}
                                            onClick={() => setDay(key, { from2: null, to2: null })}
                                        >
                                            <Trash2Icon />
                                        </Button>
                                    </>
                                ) : (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        disabled={disabled}
                                        onClick={() => setDay(key, { from2: d.to < '16:00' ? '16:00' : d.to, to2: '21:00' })}
                                    >
                                        + Break
                                    </Button>
                                )}
                            </>
                        ) : (
                            <span className="text-muted-foreground">Closed</span>
                        )}
                    </div>
                );
            })}
            <p className="text-[12px] text-muted-foreground">UAE time. Closing must be after opening; past midnight isn’t supported.</p>
        </div>
    );
}

/** When the team is at work, and how new conversations are handed out. */
/** Saves inbox settings: the card's own fields on top of the latest saved values (two cards share the endpoint). */
function useSaveInboxSettings() {
    const qc = useQueryClient();

    return async (own: Partial<InboxSettings>, label: string) => {
        const base = { ...(qc.getQueryData<InboxSettings>(['inbox-settings']) ?? {}), ...own } as InboxSettings;
        qc.setQueryData(
            ['inbox-settings'],
            await updateInboxSettings({
                business_hours: base.business_hours,
                routing: base.routing,
                ...(base.can.business_hours ? { number_hours: base.number_hours, holidays: base.holidays } : {}),
                ...(base.away ? { away: base.away } : {}),
                ...(base.outside_hours ? { outside_hours: base.outside_hours } : {}),
                ...(base.alert_membership_id !== undefined ? { alert_membership_id: base.alert_membership_id } : {}),
                reply_target_minutes: base.reply_target_minutes,
                reply_warn_minutes: base.reply_warn_minutes,
                window_warning_minutes: base.window_warning_minutes,
            }),
        );
        // The reply promise is on only while business hours are set.
        void qc.invalidateQueries({ queryKey: ['reply-promise'] });
        toast.success(`${label} saved`);
    };
}

/** Settings › Business hours: opening hours, per-number hours and holidays. */
export function BusinessHoursCard({ canManage }: { canManage: boolean }) {
    const query = useInboxSettings();
    const saveSettings = useSaveInboxSettings();
    const [draft, setDraft] = useState<InboxSettings | null>(null);
    const [saving, setSaving] = useState(false);
    const value = draft ?? query.data ?? null;

    if (!value) return <Skeleton className="h-64" />;

    const hours = value.business_hours;
    const off = !canManage || !hours.enabled;

    const save = async () => {
        setSaving(true);
        try {
            await saveSettings({ business_hours: value.business_hours, number_hours: value.number_hours, holidays: value.holidays }, 'Business hours');
            setDraft(null);
        } catch (e) {
            toast.error(firstError(e));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card>
            <CardHeader>
                <div>
                    <CardTitle className="flex items-center gap-2">
                        Business hours
                        {hours.enabled && <Badge tone={value.open_now ? 'good' : 'grey'}>{value.open_now ? 'Open now' : 'Closed now'}</Badge>}
                        {hours.enabled && !value.open_now && value.next_open && (
                            <span className="text-[12.5px] font-normal text-muted-foreground">back {value.next_open}</span>
                        )}
                    </CardTitle>
                    <CardDescription>
                        Times are in your workspace time zone ({value.timezone.replace(/_/g, ' ')}). Outside these hours chats are tagged “Arrived after hours”,
                        the after-hours chatbot flow answers, and response times only count opening hours.
                    </CardDescription>
                </div>
                <Switch
                    checked={hours.enabled}
                    disabled={!canManage || !value.can.business_hours}
                    aria-label="Use business hours"
                    onCheckedChange={(enabled) => setDraft({ ...value, business_hours: { ...hours, enabled } })}
                />
            </CardHeader>
            <CardContent className="grid gap-4">
                {!value.can.business_hours && <p className="text-[13px] text-muted-foreground">Business hours are not included in your plan.</p>}
                <div className={hours.enabled ? '' : 'opacity-60'}>
                    <WeekEditor week={hours.days} disabled={off} onChange={(days) => setDraft({ ...value, business_hours: { ...hours, days } })} />
                </div>
                {value.can.business_hours && <NumberHours value={value} disabled={off} onChange={(number_hours) => setDraft({ ...value, number_hours })} />}
                {value.can.business_hours && <Holidays value={value} disabled={off} onChange={(holidays) => setDraft({ ...value, holidays })} />}
                {canManage && (
                    <div className="flex justify-end">
                        <Button onClick={save} disabled={saving || draft === null}>
                            {saving ? 'Saving…' : 'Save'}
                        </Button>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}

/** Settings › Inbox: automatic assignment and the reply timers. */
export function InboxRulesCard({ canManage }: { canManage: boolean }) {
    const query = useInboxSettings();
    const saveSettings = useSaveInboxSettings();
    const [draft, setDraft] = useState<InboxSettings | null>(null);
    const [saving, setSaving] = useState(false);
    const value = draft ?? query.data ?? null;

    if (!value) return <Skeleton className="h-64" />;

    const save = async () => {
        setSaving(true);
        try {
            await saveSettings(
                {
                    routing: value.routing,
                    reply_target_minutes: value.reply_target_minutes,
                    reply_warn_minutes: value.reply_warn_minutes,
                    window_warning_minutes: value.window_warning_minutes,
                },
                'Inbox settings',
            );
            setDraft(null);
        } catch (e) {
            toast.error(firstError(e));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card>
            <CardHeader>
                <div>
                    <CardTitle>Assignment and timers</CardTitle>
                    <CardDescription>Who gets new conversations, and when the waiting timer on a chat turns amber and red.</CardDescription>
                </div>
            </CardHeader>
            <CardContent className="grid gap-4">
                {/* Automatic, no manual mode (handoff II.3): the server decides, every screen shows the result. */}
                <p className="rounded-md bg-muted px-3 py-2 text-[13px]">
                    New chats are assigned automatically: a returning customer to their contact owner if available, otherwise to the available agent with the
                    fewest chats waiting. Nobody available: they wait in Unassigned and go to the first agent who becomes available. Anyone can reply sooner;
                    the first reply claims the chat.
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="Waiting timer turns amber after (minutes)" htmlFor="reply-warn" hint="The live “Waiting …” timer on chats that need a reply.">
                        <Input
                            id="reply-warn"
                            type="number"
                            min={0}
                            max={1440}
                            disabled={!canManage}
                            value={value.reply_warn_minutes}
                            onChange={(e) => setDraft({ ...value, reply_warn_minutes: Math.max(0, Number(e.target.value) || 0) })}
                        />
                    </Field>
                    <Field
                        label="Reply target (minutes, in opening hours)"
                        htmlFor="reply-target"
                        hint="The timer turns red after this; Insights › Messages & Team shows the share answered within it."
                    >
                        <Input
                            id="reply-target"
                            type="number"
                            min={1}
                            max={1440}
                            disabled={!canManage}
                            value={value.reply_target_minutes}
                            onChange={(e) => setDraft({ ...value, reply_target_minutes: Math.max(1, Number(e.target.value) || 1) })}
                        />
                    </Field>
                    <Field
                        label="Warn before the 24 h window closes (minutes)"
                        htmlFor="window-warning"
                        hint="Chats that still need a reply show “Reply before window closes”. After the window only a paid template reaches the customer."
                    >
                        <Input
                            id="window-warning"
                            type="number"
                            min={15}
                            max={720}
                            disabled={!canManage}
                            value={value.window_warning_minutes}
                            onChange={(e) => setDraft({ ...value, window_warning_minutes: Math.max(15, Number(e.target.value) || 15) })}
                        />
                    </Field>
                </div>
                {canManage && (
                    <div className="flex justify-end">
                        <Button onClick={save} disabled={saving || draft === null}>
                            {saving ? 'Saving…' : 'Save'}
                        </Button>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}

/** Different hours for some WhatsApp numbers (e.g. a sales line open later). */
function NumberHours({ value, disabled, onChange }: { value: InboxSettings; disabled: boolean; onChange: (v: InboxSettings['number_hours']) => void }) {
    const numbers = usePhoneNumbers().data ?? [];
    const custom = Object.keys(value.number_hours);
    const free = numbers.filter((n) => !custom.includes(n.id));
    if (numbers.length < 2 && custom.length === 0) return null;

    return (
        <div className="grid gap-3 rounded-md border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <p className="text-[13.5px] font-semibold">Different hours for a number</p>
                    <p className="text-[12.5px] text-muted-foreground">Numbers without their own hours use the hours above.</p>
                </div>
                {free.length > 0 && (
                    <Select value="" onValueChange={(id) => onChange({ ...value.number_hours, [id]: value.business_hours.days })} disabled={disabled}>
                        <SelectTrigger size="sm" className="w-56" aria-label="Add hours for a number">
                            <SelectValue placeholder="Add hours for a number…" />
                        </SelectTrigger>
                        <SelectContent>
                            {free.map((n) => (
                                <SelectItem key={n.id} value={n.id}>
                                    {[n.display_phone_number, n.verified_name].filter(Boolean).join(' · ')}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                )}
            </div>
            {custom.map((id) => {
                const n = numbers.find((x) => x.id === id);

                return (
                    <div key={id} className="grid gap-2 border-t pt-3">
                        <div className="flex items-center justify-between">
                            <p className="font-mono text-[13px]">
                                {n ? [n.display_phone_number, n.verified_name].filter(Boolean).join(' · ') : 'Removed number'}
                            </p>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={disabled}
                                onClick={() => {
                                    const next = { ...value.number_hours };
                                    delete next[id];
                                    onChange(next);
                                }}
                            >
                                Use the workspace hours
                            </Button>
                        </div>
                        <WeekEditor week={value.number_hours[id]} disabled={disabled} onChange={(w) => onChange({ ...value.number_hours, [id]: w })} />
                    </div>
                );
            })}
        </div>
    );
}

/** Holidays and special hours (handoff II.5): name, from and to dates, closed or one time range (e.g. Ramadan). */
function Holidays({ value, disabled, onChange }: { value: InboxSettings; disabled: boolean; onChange: (v: InboxSettings['holidays']) => void }) {
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [name, setName] = useState('');
    const [closed, setClosed] = useState(true);
    const [openFrom, setOpenFrom] = useState('10:00');
    const [openTo, setOpenTo] = useState('16:00');
    const today = new Date().toISOString().slice(0, 10);
    const add = () => {
        if (!from) return;
        const end = to && to >= from ? to : from;
        onChange(
            [...value.holidays, { from, to: end, name: name.trim(), closed, open_from: closed ? null : openFrom, open_to: closed ? null : openTo }].sort(
                (a, b) => a.from.localeCompare(b.from),
            ),
        );
        setFrom('');
        setTo('');
        setName('');
    };

    return (
        <div className="grid gap-2 rounded-md border p-3">
            <div>
                <p className="text-[13.5px] font-semibold">Holidays and special hours</p>
                <p className="text-[12.5px] text-muted-foreground">
                    They replace the weekly hours on those dates and apply to every number. Islamic holidays move with the moon sighting: add them when
                    announced.
                </p>
            </div>
            {value.holidays.length === 0 && <p className="text-[12.5px] text-muted-foreground">No holidays or special hours added.</p>}
            <ul className="grid gap-1">
                {value.holidays.map((h, i) => (
                    <li key={`${h.from}-${i}`} className={`flex items-center gap-3 text-[13px] ${h.to < today ? 'text-muted-foreground' : ''}`}>
                        <span className="w-52 font-mono">
                            {h.from}
                            {h.to !== h.from ? ` – ${h.to}` : ''}
                        </span>
                        <span className="flex-1">
                            {h.name || 'Special hours'} · {h.closed ? 'Closed' : `${h.open_from}–${h.open_to}`}
                        </span>
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remove ${h.name || h.from}`}
                            disabled={disabled}
                            onClick={() => onChange(value.holidays.filter((_, j) => j !== i))}
                        >
                            <Trash2Icon />
                        </Button>
                    </li>
                ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
                <Input
                    className="w-48"
                    placeholder="UAE National Day"
                    aria-label="Name"
                    value={name}
                    disabled={disabled}
                    maxLength={60}
                    onChange={(e) => setName(e.target.value)}
                />
                <DateField className="w-40" aria-label="From" value={from} disabled={disabled} onChange={setFrom} />
                <span className="text-muted-foreground">to</span>
                <DateField className="w-40" aria-label="To" value={to} disabled={disabled} onChange={setTo} />
                <label className="flex items-center gap-2 text-[13px]">
                    <Switch checked={closed} disabled={disabled} onCheckedChange={setClosed} /> Closed all day
                </label>
                {!closed && (
                    <>
                        <Input
                            type="time"
                            className="w-28"
                            aria-label="Opens"
                            value={openFrom}
                            disabled={disabled}
                            onChange={(e) => setOpenFrom(e.target.value)}
                        />
                        <span className="text-muted-foreground">to</span>
                        <Input
                            type="time"
                            className="w-28"
                            aria-label="Closes"
                            value={openTo}
                            disabled={disabled}
                            onChange={(e) => setOpenTo(e.target.value)}
                        />
                    </>
                )}
                <Button type="button" variant="outline" size="sm" disabled={disabled || !from} onClick={add}>
                    <PlusIcon /> Add
                </Button>
            </div>
        </div>
    );
}

/** Saved replies the team inserts from the message box. */
export function CannedResponsesCard({ canManage, limit }: { canManage: boolean; limit: number | null }) {
    const qc = useQueryClient();
    const responses = useCannedResponses();
    const [editing, setEditing] = useState<CannedResponse | 'new' | null>(null);
    const [shortcut, setShortcut] = useState('');
    const [body, setBody] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const list = responses.data ?? [];
    const refresh = () => qc.invalidateQueries({ queryKey: ['canned-responses'] });

    const open = (item: CannedResponse | 'new') => {
        setEditing(item);
        setShortcut(item === 'new' ? '' : item.shortcut);
        setBody(item === 'new' ? '' : item.body);
        setError(null);
    };

    const save = async () => {
        setSaving(true);
        setError(null);
        try {
            await saveCannedResponse(editing === 'new' || editing === null ? null : editing.id, { shortcut: shortcut.trim(), body: body.trim() });
            setEditing(null);
            void refresh();
        } catch (e) {
            setError(firstError(e));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card>
            <CardHeader>
                <div>
                    <CardTitle>Canned responses</CardTitle>
                    <CardDescription>
                        Saved replies for common questions. In the inbox, press the lightning button next to the message box to insert one.
                        {limit !== null && ` ${list.length} of ${limit} used.`}
                    </CardDescription>
                </div>
                {canManage && (
                    <Button variant="outline" onClick={() => open('new')} disabled={limit !== null && list.length >= limit}>
                        <PlusIcon /> Add
                    </Button>
                )}
            </CardHeader>
            <CardContent className="grid gap-2">
                {responses.isLoading && <Skeleton className="h-12" />}
                {!responses.isLoading && list.length === 0 && <p className="text-[13px] text-muted-foreground">No saved replies yet.</p>}
                {list.map((r) => (
                    <div key={r.id} className="flex items-start gap-3 rounded-md border px-3 py-2">
                        <div className="min-w-0 flex-1">
                            <p className="font-mono text-[12.5px] font-semibold text-brand-600">/{r.shortcut}</p>
                            <p className="line-clamp-2 text-[13px] text-muted-foreground">{r.body}</p>
                        </div>
                        {canManage && (
                            <>
                                <Button variant="ghost" size="icon-sm" aria-label={`Edit ${r.shortcut}`} onClick={() => open(r)}>
                                    <PencilIcon />
                                </Button>
                                <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Delete ${r.shortcut}`}
                                    onClick={async () => {
                                        if (!(await confirmAction({ title: `Delete the saved reply “/${r.shortcut}”?`, destructive: true }))) return;
                                        await deleteCannedResponse(r.id).catch((e: unknown) => toast.error(errorMessage(e)));
                                        void refresh();
                                    }}
                                >
                                    <Trash2Icon />
                                </Button>
                            </>
                        )}
                    </div>
                ))}
            </CardContent>

            <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>{editing === 'new' ? 'New canned response' : 'Edit canned response'}</DialogTitle>
                        <DialogDescription>Emoji and line breaks are kept exactly as you type them.</DialogDescription>
                    </DialogHeader>
                    <FormError message={error} />
                    <Field label="Shortcut" htmlFor="cr-shortcut" hint="Lowercase letters, numbers, dashes. Example: opening-hours">
                        <Input
                            id="cr-shortcut"
                            value={shortcut}
                            maxLength={40}
                            onChange={(e) => setShortcut(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                        />
                    </Field>
                    <Field label="Reply" htmlFor="cr-body">
                        <textarea
                            id="cr-body"
                            value={body}
                            maxLength={4096}
                            onChange={(e) => setBody(e.target.value)}
                            className="field-sizing-content min-h-28 w-full resize-y rounded-md border border-input bg-card px-3 py-2 text-sm leading-5 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20"
                        />
                    </Field>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setEditing(null)}>
                            Cancel
                        </Button>
                        <Button onClick={save} disabled={saving || !shortcut.trim() || !body.trim()}>
                            {saving ? 'Saving…' : 'Save'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </Card>
    );
}

/**
 * Outside business hours (handoff II.5): the away message, what happens to new chats, and who hears
 * about chats whose window closes before you open.
 */
export function AfterHoursCard({ canManage }: { canManage: boolean }) {
    const query = useInboxSettings();
    const saveSettings = useSaveInboxSettings();
    const members = useMembers(canManage);
    const [draft, setDraft] = useState<InboxSettings | null>(null);
    const [saving, setSaving] = useState(false);
    const value = draft ?? query.data ?? null;
    if (!value) return <Skeleton className="h-64" />;
    const away = value.away ?? { enabled: true, text: '' };
    const save = async () => {
        setSaving(true);
        try {
            await saveSettings(
                { away: value.away, outside_hours: value.outside_hours, alert_membership_id: value.alert_membership_id ?? null },
                'Outside business hours',
            );
            setDraft(null);
        } catch (e) {
            toast.error(firstError(e));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card>
            <CardHeader>
                <div>
                    <CardTitle>Outside business hours</CardTitle>
                    <CardDescription>What customers get and what happens to new chats while you’re closed.</CardDescription>
                </div>
            </CardHeader>
            <CardContent className="grid gap-4 text-[13px]">
                <label className="flex items-center justify-between gap-3">
                    <span>
                        <b className="block font-semibold">Away message</b>
                        <span className="text-muted-foreground">
                            Once per customer per closed period, inside the window they just opened (no template). Not sent if a teammate wrote to them in the
                            last 30 minutes. It doesn’t count as a reply.
                        </span>
                    </span>
                    <Switch checked={away.enabled} disabled={!canManage} onCheckedChange={(enabled) => setDraft({ ...value, away: { ...away, enabled } })} />
                </label>
                <textarea
                    value={away.text}
                    disabled={!canManage || !away.enabled}
                    rows={3}
                    maxLength={1000}
                    aria-label="Away message"
                    onChange={(e) => setDraft({ ...value, away: { ...away, text: e.target.value } })}
                    className="rounded-md border bg-transparent px-3 py-2 text-[16px] sm:text-[13px]"
                />
                <p className="-mt-2 text-[12px] text-muted-foreground">
                    {'{first_name}'}, {'{opens_at}'} (“tomorrow at 09:00”, “on Friday 4 Dec at 09:00”) and {'{hours}'} are filled in for each customer.
                </p>
                <Field label="New chats while closed" htmlFor="outside-hours" className="sm:max-w-md">
                    <Select
                        value={value.outside_hours ?? 'hold'}
                        disabled={!canManage}
                        onValueChange={(v) => setDraft({ ...value, outside_hours: v as 'hold' | 'available' })}
                    >
                        <SelectTrigger id="outside-hours">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="hold">Hold until you open (recommended)</SelectItem>
                            <SelectItem value="available">Keep assigning to anyone set to Available (on-call cover)</SelectItem>
                        </SelectContent>
                    </Select>
                </Field>
                <Field
                    label="Alert when a window closes before you open"
                    htmlFor="alert-person"
                    className="sm:max-w-md"
                    hint="They get one bell entry and push, even in their quiet hours. Nobody chosen: the chat is still labelled “Closes before you open”."
                >
                    <Select
                        value={value.alert_membership_id ?? '__none__'}
                        disabled={!canManage}
                        onValueChange={(v) => setDraft({ ...value, alert_membership_id: v === '__none__' ? null : v })}
                    >
                        <SelectTrigger id="alert-person">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="__none__">Nobody</SelectItem>
                            {(members.data?.data ?? [])
                                .filter((m) => m.status === 'active')
                                .map((m) => (
                                    <SelectItem key={m.id} value={m.id}>
                                        {m.user?.name ?? 'Teammate'}
                                    </SelectItem>
                                ))}
                        </SelectContent>
                    </Select>
                </Field>
                {canManage && (
                    <div className="flex justify-end">
                        <Button onClick={save} disabled={saving || draft === null}>
                            {saving ? 'Saving…' : 'Save'}
                        </Button>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}

type CheckResult = { open: boolean; away_message: string | null; assigned_at: string | null; opens_label: string | null; window_survives: boolean };

/** Settings › Business hours › Check a time: open or closed, the exact away message, when it is assigned, whether the window survives. */
export function CheckTimeCard() {
    const [at, setAt] = useState('');
    const [result, setResult] = useState<CheckResult | null>(null);
    const check = async () => {
        if (!at) return;
        try {
            // The picked time is UAE time.
            const iso = `${at}:00+04:00`;
            setResult((await api<{ data: CheckResult }>(`tenant/inbox-settings/check?at=${encodeURIComponent(iso)}`)).data);
        } catch (e) {
            toast.error(firstError(e));
        }
    };
    const uae = (iso: string) =>
        new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

    return (
        <Card>
            <CardHeader>
                <div>
                    <CardTitle>Check a time</CardTitle>
                    <CardDescription>Pick a date and time (UAE time) to see what a customer writing then would get.</CardDescription>
                </div>
            </CardHeader>
            <CardContent className="grid gap-3 text-[13px]">
                <div className="flex flex-wrap items-center gap-2">
                    <Input type="datetime-local" className="w-60" aria-label="Date and time, UAE time" value={at} onChange={(e) => setAt(e.target.value)} />
                    <Button variant="outline" onClick={() => void check()} disabled={!at}>
                        Check
                    </Button>
                </div>
                {result && (
                    <div className="grid gap-1 rounded-md border p-3">
                        <b className="font-semibold">{result.open ? 'Open' : `Closed · opens ${result.opens_label ?? 'soon'}`}</b>
                        {result.away_message && <p className="rounded-md bg-muted px-3 py-2">{result.away_message}</p>}
                        {result.assigned_at && <span>Assigned {result.open ? 'straight away' : `at ${uae(result.assigned_at)}`}</span>}
                        {!result.open && (
                            <span className={result.window_survives ? '' : 'font-semibold text-bad'}>
                                {result.window_survives
                                    ? 'Their 24-hour window lasts until you open.'
                                    : 'Their window closes before you open: a template will be needed.'}
                            </span>
                        )}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}

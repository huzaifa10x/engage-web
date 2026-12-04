'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { DateField } from '@/components/app/date-field';
import { useSession } from '@/components/app/session';
import { Lnk } from '@/components/crm/ui';
import { LastChangedLine } from '@/components/settings/last-changed';
import { ReplyPromiseCard } from '@/components/settings/reply-promise-card';
import { SaveState, SetCard, SetPage, WarnBox } from '@/components/settings/set-ui';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { api, ApiError, errorMessage } from '@/lib/api';
import { P } from '@/lib/permissions';
import { useInboxSettings, useMembers, usePhoneNumbers } from '@/lib/queries';
import type { InboxSettings, WeekHours } from '@/lib/types';
import { cn } from '@/lib/utils';

import { useSaveInboxSettings } from './inbox-cards';

const DAYS: [keyof WeekHours, string][] = [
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
const DEFAULT = '__workspace__';

/** "+ Add a break": split a long day around lunch (09:00–21:00 → 09:00–13:00 and 16:00–21:00), or add an evening range after a short one. */
const splitDay = (d: WeekHours['mon']): Partial<WeekHours['mon']> =>
    d.from < '13:00' && d.to > '16:00'
        ? { to: '13:00', from2: '16:00', to2: d.to }
        : d.to < '16:00'
          ? { from2: '16:00', to2: '21:00' }
          : { from2: d.to, to2: d.to < '22:00' ? '23:00' : '23:59' };

/** Today's day and time in the workspace time zone, for "Open now · closes at 21:00". */
function closesAt(week: WeekHours, tz: string): string | null {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(
        new Date(),
    );
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    const day = get('weekday').toLowerCase().slice(0, 3) as keyof WeekHours;
    const now = `${get('hour')}:${get('minute')}`;
    const d = week[day];
    if (!d?.open) return null;
    if (d.from <= now && now < d.to) return d.to;
    if (d.from2 && d.to2 && d.from2 <= now && now < d.to2) return d.to2;

    return null;
}

/**
 * Settings › Inbox › Business hours (prototype): weekly hours with breaks, per-number hours,
 * holidays and special hours, and what happens while closed, edited as one draft with Save and
 * Discard in the header. Then Check a time and the reply promise. UAE time. Owners and Admins only.
 */
export function BusinessHoursScreen() {
    const { can } = useSession();
    const manage = can(P.SettingsManage);
    const query = useInboxSettings();
    const save = useSaveInboxSettings();
    const [draft, setDraft] = useState<InboxSettings | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const dirty = draft !== null;
    useEffect(() => {
        window.onbeforeunload = dirty ? () => true : null;

        return () => {
            window.onbeforeunload = null;
        };
    }, [dirty]);
    const value = draft ?? query.data ?? null;
    if (!value) return <Skeleton className="h-96" />;

    const hours = value.business_hours;
    const allowed = value.can.business_hours;
    const off = !manage || !allowed || !hours.enabled;
    const set = (patch: Partial<InboxSettings>) => {
        setError(null);
        setDraft({ ...value, ...patch });
    };
    const onSave = async () => {
        setSaving(true);
        setError(null);
        try {
            await save(
                {
                    business_hours: value.business_hours,
                    number_hours: value.number_hours,
                    holidays: value.holidays,
                    away: value.away,
                    outside_hours: value.outside_hours,
                    alert_membership_id: value.alert_membership_id ?? null,
                },
                'Business hours',
            );
            setDraft(null);
        } catch (e) {
            setError(firstError(e));
        } finally {
            setSaving(false);
        }
    };
    const closes = hours.enabled && value.open_now ? closesAt(hours.days, value.timezone) : null;

    return (
        <SetPage
            dirty={dirty}
            title="Business hours"
            description={
                <>
                    When your team answers. Outside these hours customers get one away message, and new chats wait instead of going to someone who is off.
                    Reply-time reports count opening hours only.
                    <LastChangedLine last={value.last_changed} />
                </>
            }
            actions={
                <>
                    {manage && <SaveState dirty={dirty} saving={saving} onDiscard={() => (setDraft(null), setError(null))} onSave={() => void onSave()} />}
                    <label className="ml-2 flex items-center gap-2 font-medium">
                        <Switch
                            checked={hours.enabled}
                            disabled={!manage || !allowed}
                            onCheckedChange={(enabled) => set({ business_hours: { ...hours, enabled } })}
                        />
                        Use business hours
                    </label>
                </>
            }
        >
            {!allowed ? (
                <WarnBox>Business hours are not included in your plan. Chats are handled the same way at any time of day.</WarnBox>
            ) : !hours.enabled ? (
                <p className="flex items-center gap-2 text-[13.5px] font-semibold">
                    <span className="size-2 rounded-full bg-muted-foreground/50" /> Business hours are off: every chat is handled as if you’re open.
                </p>
            ) : (
                <p className="flex items-center gap-2 text-[13.5px] font-semibold">
                    <span className={cn('size-2 rounded-full', value.open_now ? 'bg-good' : 'bg-bad')} />
                    {value.open_now ? `Open now${closes ? ` · closes at ${closes}` : ''}` : `Closed now${value.next_open ? ` · opens ${value.next_open}` : ''}`}
                    {dirty && <span className="font-normal text-muted-foreground">(saved hours)</span>}
                </p>
            )}
            {error && <WarnBox className="border-bad/40 bg-bad-bg text-bad">{error}</WarnBox>}

            <SetCard
                title="Weekly hours"
                note={`${value.timezone === 'Asia/Dubai' ? 'UAE time' : value.timezone.replace(/_/g, ' ')}. Add a break for split shifts.`}
                className={cn(!hours.enabled && allowed && 'opacity-70')}
            >
                <WeeklyHours value={value} disabled={off} onChange={set} />
            </SetCard>

            {allowed && (
                <SetCard
                    title="Holidays and special hours"
                    note="Closed days, or different hours for a date range such as Ramadan. They replace the weekly hours on those dates, for every number."
                >
                    <Holidays value={value} disabled={off} onChange={(holidays) => set({ holidays })} />
                </SetCard>
            )}

            <SetCard title="While you’re closed" note="What customers get and what happens to new chats outside business hours.">
                <ClosedRules value={value} disabled={!manage} onChange={set} />
            </SetCard>

            <CheckTime />
            <div className="max-w-[760px]">
                <ReplyPromiseCard canManage={manage} />
            </div>
        </SetPage>
    );
}

/** The week, with a tab per WhatsApp number when there are several: a number uses the workspace hours until it gets its own. */
function WeeklyHours({ value, disabled, onChange }: { value: InboxSettings; disabled: boolean; onChange: (p: Partial<InboxSettings>) => void }) {
    const numbers = usePhoneNumbers().data ?? [];
    const [tab, setTab] = useState(DEFAULT);
    const tabs = numbers.length > 1 || Object.keys(value.number_hours).length > 0;
    const own = tab !== DEFAULT ? value.number_hours[tab] : undefined;
    const name = (n: (typeof numbers)[number]) => n.verified_name || n.display_phone_number || 'WhatsApp number';
    const setNumber = (id: string, w: WeekHours | null) => {
        const next = { ...value.number_hours };
        if (w) next[id] = w;
        else delete next[id];
        onChange({ number_hours: next });
    };

    return (
        <>
            {tabs && (
                <div role="tablist" aria-label="Hours for" className="flex w-fit max-w-full flex-wrap gap-0.5 rounded-lg bg-muted p-0.5">
                    {[
                        { id: DEFAULT, label: 'All numbers', note: '' },
                        ...numbers.map((n) => ({ id: n.id, label: name(n), note: value.number_hours[n.id] ? '' : 'same hours' })),
                    ].map((t) => (
                        <button
                            key={t.id}
                            type="button"
                            role="tab"
                            aria-selected={tab === t.id}
                            onClick={() => setTab(t.id)}
                            className={cn(
                                'rounded-md px-3 py-1 text-[13px] font-medium text-muted-foreground',
                                tab === t.id && 'bg-card text-foreground shadow-sm',
                            )}
                        >
                            {t.label}
                            {t.note && <span className="font-normal text-muted-foreground"> · {t.note}</span>}
                        </button>
                    ))}
                </div>
            )}
            {tab === DEFAULT ? (
                <WeekEditor
                    week={value.business_hours.days}
                    disabled={disabled}
                    onChange={(days) => onChange({ business_hours: { ...value.business_hours, days } })}
                />
            ) : own ? (
                <>
                    <WeekEditor week={own} disabled={disabled} onChange={(w) => setNumber(tab, w)} />
                    <div>
                        <Lnk className="text-[13px]" onClick={() => !disabled && setNumber(tab, null)}>
                            Use the hours for all numbers instead
                        </Lnk>
                    </div>
                </>
            ) : (
                <div className="flex flex-wrap items-center gap-3 py-2 text-[13px]">
                    <span className="text-muted-foreground">This number uses the hours for all numbers.</span>
                    <Button size="sm" variant="outline" disabled={disabled} onClick={() => setNumber(tab, value.business_hours.days)}>
                        Give it its own hours
                    </Button>
                </div>
            )}
        </>
    );
}

function WeekEditor({ week, onChange, disabled }: { week: WeekHours; onChange: (w: WeekHours) => void; disabled: boolean }) {
    const setDay = (day: keyof WeekHours, patch: Partial<WeekHours['mon']>) => onChange({ ...week, [day]: { ...week[day], ...patch } });
    const time = (label: string, v: string | null | undefined, key: keyof WeekHours, patch: (v: string) => Partial<WeekHours['mon']>) => (
        <Input
            type="time"
            className="h-8 w-[110px] text-[13px]"
            aria-label={label}
            disabled={disabled}
            value={v ?? ''}
            onChange={(e) => setDay(key, patch(e.target.value))}
        />
    );

    return (
        <div className="flex flex-col">
            {DAYS.map(([key, label]) => {
                const d = week[key];
                const split = !!d.from2 && !!d.to2;

                return (
                    <div key={key} className="flex min-h-[50px] flex-wrap items-center gap-x-3 gap-y-1.5 border-b py-2 text-[13.5px]">
                        <span className="w-24 font-medium">{label}</span>
                        <Switch checked={d.open} disabled={disabled} aria-label={`${label} open`} onCheckedChange={(open) => setDay(key, { open })} />
                        {!d.open ? (
                            <span className="text-muted-foreground">Closed</span>
                        ) : (
                            <>
                                <span className="flex items-center gap-1.5">
                                    {time(`${label} opens`, d.from, key, (v) => ({ from: v }))}–{time(`${label} closes`, d.to, key, (v) => ({ to: v }))}
                                </span>
                                {split ? (
                                    <span className="flex items-center gap-1.5">
                                        <span className="text-[12.5px] text-muted-foreground">break, then</span>
                                        {time(`${label} opens again`, d.from2, key, (v) => ({ from2: v }))}–
                                        {time(`${label} closes again`, d.to2, key, (v) => ({ to2: v }))}
                                        <button
                                            type="button"
                                            disabled={disabled}
                                            aria-label={`Remove ${label}'s break`}
                                            title="Remove the break"
                                            className="rounded px-1 text-muted-foreground hover:text-foreground"
                                            onClick={() => setDay(key, { from2: null, to2: null })}
                                        >
                                            ×
                                        </button>
                                    </span>
                                ) : (
                                    !disabled && (
                                        <Lnk className="text-[13px]" onClick={() => setDay(key, splitDay(d))}>
                                            + Add a break
                                        </Lnk>
                                    )
                                )}
                            </>
                        )}
                    </div>
                );
            })}
            {!disabled && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2.5 text-[13px]">
                    <Lnk onClick={() => onChange(Object.fromEntries(DAYS.map(([k]) => [k, { ...week.mon }])) as WeekHours)}>Copy Monday to every day</Lnk>
                    <span className="text-muted-foreground">Quick set:</span>
                    {WEEKENDS.map(([label, off]) => (
                        <Lnk
                            key={label}
                            onClick={() => onChange(Object.fromEntries(DAYS.map(([k]) => [k, { ...week[k], open: !off.includes(k) }])) as WeekHours)}
                        >
                            {label}
                        </Lnk>
                    ))}
                </div>
            )}
            <p className="pt-2 text-[12px] text-muted-foreground">Closing must be after opening; past midnight isn’t supported.</p>
        </div>
    );
}

function Holidays({ value, disabled, onChange }: { value: InboxSettings; disabled: boolean; onChange: (v: InboxSettings['holidays']) => void }) {
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [name, setName] = useState('');
    const [closed, setClosed] = useState(true);
    const [openFrom, setOpenFrom] = useState('10:00');
    const [openTo, setOpenTo] = useState('16:00');
    const today = new Date().toISOString().slice(0, 10);
    const fmt = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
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
        <>
            {value.holidays.length === 0 && <p className="text-[13px] text-muted-foreground">No holidays or special hours added.</p>}
            {value.holidays.length > 0 && (
                <div className="flex flex-col">
                    {value.holidays.map((h, i) => (
                        <div
                            key={`${h.from}-${i}`}
                            className={cn(
                                'grid grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,1fr)_auto] items-center gap-3 border-b px-1 py-2.5 text-[13.5px]',
                                h.to < today && 'text-muted-foreground',
                            )}
                        >
                            <b className="truncate font-semibold">{h.name || 'Special hours'}</b>
                            <span>
                                {fmt(h.from)}
                                {h.to !== h.from ? ` to ${fmt(h.to)}` : ''}
                            </span>
                            <span>{h.closed ? 'Closed' : `${h.open_from}–${h.open_to}`}</span>
                            {!disabled ? <Lnk onClick={() => onChange(value.holidays.filter((_, j) => j !== i))}>Remove</Lnk> : <span />}
                        </div>
                    ))}
                </div>
            )}
            {!disabled && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Input
                        className="h-8 w-48 text-[13px]"
                        placeholder="Name, e.g. Eid Al Adha"
                        aria-label="Name"
                        value={name}
                        maxLength={60}
                        onChange={(e) => setName(e.target.value)}
                    />
                    <DateField className="w-36" aria-label="From" value={from} onChange={setFrom} />
                    <span className="text-muted-foreground">to</span>
                    <DateField className="w-36" aria-label="To" value={to} onChange={setTo} />
                    <label className="flex items-center gap-2 text-[13px]">
                        <Switch checked={closed} onCheckedChange={setClosed} /> Closed all day
                    </label>
                    {!closed && (
                        <span className="flex items-center gap-1.5">
                            <Input
                                type="time"
                                className="h-8 w-[110px] text-[13px]"
                                aria-label="Opens"
                                value={openFrom}
                                onChange={(e) => setOpenFrom(e.target.value)}
                            />
                            –
                            <Input
                                type="time"
                                className="h-8 w-[110px] text-[13px]"
                                aria-label="Closes"
                                value={openTo}
                                onChange={(e) => setOpenTo(e.target.value)}
                            />
                        </span>
                    )}
                    <Button type="button" variant="outline" size="sm" disabled={!from} onClick={add}>
                        Add
                    </Button>
                </div>
            )}
            <p className="text-[12px] text-muted-foreground">Islamic holidays move with the moon sighting: add them when they’re announced.</p>
        </>
    );
}

function ClosedRules({ value, disabled, onChange }: { value: InboxSettings; disabled: boolean; onChange: (p: Partial<InboxSettings>) => void }) {
    const members = useMembers(!disabled);
    const away = value.away ?? { enabled: true, text: '' };
    const lbl = 'text-[13.5px] font-semibold';

    return (
        <div className="flex flex-col gap-4 text-[13px]">
            <div className="flex flex-col gap-1.5">
                <label className="flex items-start justify-between gap-3">
                    <span>
                        <span className={cn(lbl, 'block')}>Away message</span>
                        <span className="text-muted-foreground">
                            Once per customer per closed period, inside the window they just opened (no template). Not sent if a teammate wrote to them in the
                            last 30 minutes. It doesn’t count as a reply.
                        </span>
                    </span>
                    <Switch checked={away.enabled} disabled={disabled} onCheckedChange={(enabled) => onChange({ away: { ...away, enabled } })} />
                </label>
                <textarea
                    value={away.text}
                    disabled={disabled || !away.enabled}
                    rows={3}
                    maxLength={1000}
                    aria-label="Away message"
                    onChange={(e) => onChange({ away: { ...away, text: e.target.value } })}
                    className="rounded-md border bg-transparent px-3 py-2 text-[16px] disabled:opacity-60 sm:text-[13px]"
                />
                <span className="text-[12px] text-muted-foreground">
                    {'{first_name}'}, {'{opens_at}'} (“tomorrow at 09:00”) and {'{hours}'} are filled in for each customer.
                </span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5">
                    <span className={lbl}>New chats while closed</span>
                    <Select
                        value={value.outside_hours ?? 'hold'}
                        disabled={disabled}
                        onValueChange={(v) => onChange({ outside_hours: v as 'hold' | 'available' })}
                    >
                        <SelectTrigger aria-label="New chats while closed">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="hold">Hold until you open (recommended)</SelectItem>
                            <SelectItem value="available">Keep assigning to anyone Available (on-call)</SelectItem>
                        </SelectContent>
                    </Select>
                </label>
                <label className="flex flex-col gap-1.5">
                    <span className={lbl}>Alert when a window closes before you open</span>
                    <Select
                        value={value.alert_membership_id ?? '__none__'}
                        disabled={disabled}
                        onValueChange={(v) => onChange({ alert_membership_id: v === '__none__' ? null : v })}
                    >
                        <SelectTrigger aria-label="Who gets the alert">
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
                    <span className="text-[12px] text-muted-foreground">One bell entry and push, even in their quiet hours.</span>
                </label>
            </div>
        </div>
    );
}

type CheckResult = { open: boolean; away_message: string | null; assigned_at: string | null; opens_label: string | null; window_survives: boolean };

/** Check a time: open or closed, the exact away message, when it is assigned, whether the window survives (saved hours). */
function CheckTime() {
    const [at, setAt] = useState('');
    const [result, setResult] = useState<CheckResult | null>(null);
    const check = async () => {
        if (!at) return;
        try {
            setResult((await api<{ data: CheckResult }>(`tenant/inbox-settings/check?at=${encodeURIComponent(`${at}:00+04:00`)}`)).data);
        } catch (e) {
            toast.error(firstError(e));
        }
    };
    const uae = (iso: string) =>
        new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

    return (
        <SetCard title="Check a time" note="Pick a date and time (UAE time) to see what a customer writing then would get. Uses the saved hours.">
            <div className="flex flex-wrap items-center gap-2">
                <Input
                    type="datetime-local"
                    className="h-8 w-60 text-[13px]"
                    aria-label="Date and time, UAE time"
                    value={at}
                    onChange={(e) => setAt(e.target.value)}
                />
                <Button size="sm" variant="outline" onClick={() => void check()} disabled={!at}>
                    Check
                </Button>
            </div>
            {result && (
                <div className="flex flex-col gap-1 rounded-lg bg-muted/60 px-3 py-2.5 text-[13px]">
                    <b className="font-semibold">{result.open ? 'Open' : `Closed · opens ${result.opens_label ?? 'soon'}`}</b>
                    {result.away_message && <p className="rounded-md border bg-card px-3 py-2">{result.away_message}</p>}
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
        </SetCard>
    );
}

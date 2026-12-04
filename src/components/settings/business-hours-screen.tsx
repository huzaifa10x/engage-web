'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { DateField } from '@/components/app/date-field';
import { useSession } from '@/components/app/session';
import { Lnk } from '@/components/crm/ui';
import { LastChangedLine } from '@/components/settings/last-changed';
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
const firstError = (e: unknown) => (e instanceof ApiError ? (Object.values(e.fields)[0]?.[0] ?? e.message) : errorMessage(e));
const SHORT: Record<keyof WeekHours, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };

/** The week in words, as the server writes it for {hours} and the /hours saved reply: "every day, 09:00–21:00". */
function hoursLine(week: WeekHours): string {
    const label = (d: WeekHours['mon']) => (!d.open ? 'closed' : `${d.from}–${d.to}${d.from2 && d.to2 ? `, ${d.from2}–${d.to2}` : ''}`);
    const groups: { from: keyof WeekHours; to: keyof WeekHours; label: string }[] = [];
    for (const [k] of DAYS) {
        const l = label(week[k]);
        const last = groups[groups.length - 1];
        if (last && last.label === l) last.to = k;
        else groups.push({ from: k, to: k, label: l });
    }
    const line = groups.map((g) => `${g.from === g.to ? SHORT[g.from] : `${SHORT[g.from]}–${SHORT[g.to]}`} ${g.label}`).join(', ');

    return line.startsWith('Mon–Sun ') ? `every day, ${line.slice(8)}` : line;
}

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
 * holidays and special hours, the away message and new chats outside hours, edited as one draft with
 * Save and Discard in the header. Then Check a time. UAE time. Owners and Admins only.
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
                <p className="text-[12.5px] text-muted-foreground">
                    The <b className="text-foreground">/hours</b> saved reply updates to match: “We are open {hoursLine(hours.days)} (
                    {value.timezone === 'Asia/Dubai' ? 'UAE time' : value.timezone.replace(/_/g, ' ')}).”
                </p>
            </SetCard>

            {allowed && (
                <SetCard
                    title="Holidays and special hours"
                    note="Closed days, or different hours for a date range such as Ramadan. They replace the weekly hours on those dates, for every number."
                >
                    <Holidays value={value} disabled={off} onChange={(holidays) => set({ holidays })} />
                </SetCard>
            )}

            <AwayMessage value={value} disabled={!manage} onChange={set} />
            <NewChats value={value} disabled={!manage} onChange={set} />
            <CheckTime value={value} />
        </SetPage>
    );
}

/**
 * The week, with a tab per WhatsApp number when there are several (prototype). The first number's tab edits
 * the workspace hours; another number shows "same hours" until it is given its own, which editing it does.
 */
function WeeklyHours({ value, disabled, onChange }: { value: InboxSettings; disabled: boolean; onChange: (p: Partial<InboxSettings>) => void }) {
    const numbers = usePhoneNumbers().data ?? [];
    const [picked, setPicked] = useState<string | null>(null);
    const tab = picked ?? numbers[0]?.id ?? null;
    const first = numbers[0]?.id ?? null;
    const own = tab !== null ? value.number_hours[tab] : undefined;
    const name = (n: (typeof numbers)[number]) => n.verified_name || n.display_phone_number || 'WhatsApp number';
    const setNumber = (id: string, w: WeekHours | null) => {
        const next = { ...value.number_hours };
        if (w) next[id] = w;
        else delete next[id];
        onChange({ number_hours: next });
    };
    const week = own ?? value.business_hours.days;
    const edit = (w: WeekHours) =>
        tab === null || (tab === first && !own) ? onChange({ business_hours: { ...value.business_hours, days: w } }) : setNumber(tab, w);

    return (
        <>
            {numbers.length > 1 && (
                <div role="tablist" aria-label="Hours for" className="flex w-fit max-w-full flex-wrap gap-0.5 rounded-lg bg-muted p-0.5">
                    {numbers.map((n) => (
                        <button
                            key={n.id}
                            type="button"
                            role="tab"
                            aria-selected={tab === n.id}
                            onClick={() => setPicked(n.id)}
                            className={cn(
                                'rounded-md px-3 py-1 text-[13px] font-medium text-muted-foreground',
                                tab === n.id && 'bg-card text-foreground shadow-sm',
                            )}
                        >
                            {name(n)}
                            {n.id !== first && !value.number_hours[n.id] && <span className="font-normal text-muted-foreground"> · same hours</span>}
                        </button>
                    ))}
                </div>
            )}
            <WeekEditor week={week} disabled={disabled} onChange={edit} />
            {tab !== null && tab !== first && own && !disabled && (
                <div>
                    <Lnk className="text-[13px]" onClick={() => setNumber(tab, null)}>
                        Use the same hours as {numbers[0] ? name(numbers[0]) : 'the first number'}
                    </Lnk>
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
                <div className="px-1.5 pt-2.5 text-[13.5px]">
                    <Lnk onClick={() => onChange(Object.fromEntries(DAYS.map(([k]) => [k, { ...week.mon }])) as WeekHours)}>Copy Monday to every day</Lnk>
                </div>
            )}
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
            {value.holidays.length > 0 && (
                <div className="flex flex-col">
                    {value.holidays.map((h, i) => (
                        <div
                            key={`${h.from}-${i}`}
                            className={cn(
                                'grid grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,1fr)_auto] items-center gap-3 border-b px-3 py-2.5 text-[13.5px]',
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
                        className="h-8 w-44 text-[13px]"
                        placeholder="Name, e.g. Eid al-Fitr"
                        aria-label="Name"
                        value={name}
                        maxLength={60}
                        onChange={(e) => setName(e.target.value)}
                    />
                    <DateField className="w-[132px]" aria-label="From" value={from} onChange={setFrom} />
                    <span className="text-muted-foreground">to</span>
                    <DateField className="w-[132px]" aria-label="To" value={to} onChange={setTo} />
                    <Select value={closed ? 'closed' : 'special'} onValueChange={(v) => setClosed(v === 'closed')}>
                        <SelectTrigger size="sm" className="w-28 text-[13px]" aria-label="Closed or special hours">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="closed">Closed</SelectItem>
                            <SelectItem value="special">Special hours</SelectItem>
                        </SelectContent>
                    </Select>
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
            <p className="text-[12.5px] text-muted-foreground">Eid and Ramadan dates depend on the moon sighting, so add them once they’re announced.</p>
        </>
    );
}

/** "tomorrow at 09:00": the next opening after the end of today's hours, for the preview. */
function nextOpening(week: WeekHours): string {
    const order = DAYS.map(([k]) => k);
    const today = (new Date().getDay() + 6) % 7;
    for (let i = 1; i <= 7; i++) {
        const k = order[(today + i) % 7]!;
        if (week[k].open) return i === 1 ? `tomorrow at ${week[k].from}` : `on ${DAYS[(today + i) % 7]![1]} at ${week[k].from}`;
    }

    return 'when you next open';
}

/** Away message (prototype): the switch, the text with its variables, the rules, and a chat preview beside it. */
function AwayMessage({ value, disabled, onChange }: { value: InboxSettings; disabled: boolean; onChange: (p: Partial<InboxSettings>) => void }) {
    const away = value.away ?? { enabled: true, text: '' };
    const [ref, setRef] = useState<HTMLTextAreaElement | null>(null);
    const insert = (v: string) => {
        const at = ref?.selectionStart ?? away.text.length;
        onChange({ away: { ...away, text: away.text.slice(0, at) + v + away.text.slice(ref?.selectionEnd ?? at) } });
    };
    const zone = value.timezone === 'Asia/Dubai' ? 'UAE time' : value.timezone.replace(/_/g, ' ');
    const preview = away.text
        .replaceAll('{first_name}', 'Sara')
        .replaceAll('{opens_at}', nextOpening(value.business_hours.days))
        .replaceAll('{hours}', hoursLine(value.business_hours.days));

    return (
        <SetCard title="Away message" note="A normal reply inside the window the customer just opened, so no template is needed.">
            <label className="flex items-center gap-2 text-[13px]">
                <Switch checked={away.enabled} disabled={disabled} onCheckedChange={(enabled) => onChange({ away: { ...away, enabled } })} />
                Send an away message outside business hours
            </label>
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
                <div className="flex flex-col gap-2">
                    <textarea
                        ref={setRef}
                        value={away.text}
                        disabled={disabled || !away.enabled}
                        rows={4}
                        maxLength={1000}
                        aria-label="Away message"
                        onChange={(e) => onChange({ away: { ...away, text: e.target.value } })}
                        className="rounded-md border bg-transparent px-2.5 py-2 text-[16px] disabled:opacity-60 sm:text-[13.5px]"
                    />
                    <div className="flex flex-wrap gap-1.5">
                        {['{first_name}', '{opens_at}', '{hours}'].map((v) => (
                            <button
                                key={v}
                                type="button"
                                disabled={disabled || !away.enabled}
                                onClick={() => insert(v)}
                                className="rounded-md border bg-background px-2 py-0.5 font-mono text-[12px] hover:border-foreground/40"
                            >
                                {v}
                            </button>
                        ))}
                    </div>
                    <ul className="list-disc pl-5 text-[12.5px] text-muted-foreground">
                        <li>Sent once per closed period. If the customer writes again before you open, nothing more is sent.</li>
                        <li>Not sent if a teammate messaged the customer in the last 30 minutes.</li>
                        <li>It doesn’t extend the 24-hour window. Only the customer writing does.</li>
                    </ul>
                </div>
                <div className="flex flex-col gap-2.5 self-start rounded-[10px] bg-[#EFEAE2] p-3 text-[13px]">
                    <span className="max-w-[85%] self-start rounded-lg bg-card px-2.5 py-1.5 shadow-sm">Hi, are you open?</span>
                    <span className={cn('max-w-[85%] self-end rounded-lg bg-[#D9FDD3] px-2.5 py-1.5 shadow-sm', !away.enabled && 'opacity-50')}>
                        {preview || '—'}
                    </span>
                    <span className="self-end text-[11.5px] text-muted-foreground">Preview: a customer writes after closing ({zone})</span>
                </div>
            </div>
        </SetCard>
    );
}

/** New chats outside hours (prototype): hold until you open, or keep assigning; who is alerted when a window would close first. */
function NewChats({ value, disabled, onChange }: { value: InboxSettings; disabled: boolean; onChange: (p: Partial<InboxSettings>) => void }) {
    const members = useMembers(!disabled);
    const mode = value.outside_hours ?? 'hold';
    const choice = (k: 'hold' | 'available', title: React.ReactNode, note: string) => (
        <label
            className={cn(
                'flex cursor-pointer items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-[13px]',
                mode === k && 'border-primary bg-[#F7FCEB]',
                disabled && 'cursor-default',
            )}
        >
            <input
                type="radio"
                name="outside-hours"
                className="mt-1 accent-info"
                checked={mode === k}
                disabled={disabled}
                onChange={() => onChange({ outside_hours: k })}
            />
            <span>
                <span className="block">{title}</span>
                <span className="text-muted-foreground">{note}</span>
            </span>
        </label>
    );

    return (
        <SetCard title="New chats outside hours">
            {choice(
                'hold',
                <>
                    <b className="font-semibold">Hold them until you open</b> · recommended
                </>,
                'Nobody is assigned overnight. At opening time they go out oldest first: to the contact owner if available, otherwise the available agent with the fewest chats waiting.',
            )}
            {choice(
                'available',
                <b className="font-semibold">Keep assigning to anyone set to Available</b>,
                'For on-call cover. Agents set to Away get nothing.',
            )}
            <label className="flex flex-wrap items-center gap-2 pt-1 text-[13.5px]">
                If a waiting chat’s 24-hour window will close before you open, alert
                <Select
                    value={value.alert_membership_id ?? '__none__'}
                    disabled={disabled}
                    onValueChange={(v) => onChange({ alert_membership_id: v === '__none__' ? null : v })}
                >
                    <SelectTrigger size="sm" className="w-40" aria-label="Who gets the alert">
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
            </label>
            <p className="text-[12.5px] text-muted-foreground">
                Reply-time reports count business hours only, so an overnight wait doesn’t count against the team. Agents can still reply after hours, and a
                reply takes the chat as usual.
            </p>
        </SetCard>
    );
}

type CheckResult = { open: boolean; away_message: string | null; assigned_at: string | null; opens_label: string | null; window_survives: boolean };

const uae = (iso: string) =>
    new Date(iso)
        .toLocaleString('en-GB', {
            timeZone: 'Asia/Dubai',
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23',
        })
        .replace(',', '');

/** Today at 22:30 UAE time, as a datetime-local value: a time most businesses are closed. */
const tonight = () => `${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' })}T22:30`;

/** Check a time (prototype): what a customer writing then gets, from the saved hours. Updates as you change the time or number. */
function CheckTime({ value }: { value: InboxSettings }) {
    const numbers = usePhoneNumbers().data ?? [];
    const members = useMembers(true);
    const [at, setAt] = useState(tonight);
    const [num, setNum] = useState<string | null>(null);
    const number = num ?? numbers[0]?.id ?? null;
    const [result, setResult] = useState<CheckResult | null>(null);
    // Uses the saved hours: check again after each save, not on every edit of the draft.
    const saved = useInboxSettings().dataUpdatedAt;
    useEffect(() => {
        if (!at) return;
        let live = true;
        const q = new URLSearchParams({ at: `${at}:00+04:00` });
        if (number) q.set('phone_number_id', number);
        api<{ data: CheckResult }>(`tenant/inbox-settings/check?${q.toString()}`)
            .then((r) => live && setResult(r.data))
            .catch((e: unknown) => live && toast.error(firstError(e)));

        return () => {
            live = false;
        };
    }, [at, number, saved]);
    const alert = (members.data?.data ?? []).find((m) => m.id === value.alert_membership_id)?.user?.name;
    const windowEnds = at ? uae(new Date(new Date(`${at}:00+04:00`).getTime() + 86_400_000).toISOString()) : '';

    return (
        <SetCard title="Check a time" note="What happens if a customer writes at this time?">
            <div className="flex flex-wrap items-center gap-2">
                <Input
                    type="datetime-local"
                    className="h-8 w-56 text-[13px]"
                    aria-label="Date and time, UAE time"
                    value={at}
                    onChange={(e) => setAt(e.target.value)}
                />
                {numbers.length > 1 && (
                    <Select value={number ?? ''} onValueChange={setNum}>
                        <SelectTrigger size="sm" className="w-48 text-[13px]" aria-label="WhatsApp number">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {numbers.map((n) => (
                                <SelectItem key={n.id} value={n.id}>
                                    {n.verified_name || n.display_phone_number || 'WhatsApp number'}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                )}
            </div>
            {result && (
                <ul className="list-disc pl-5 text-[13.5px]">
                    <li>
                        <b className="font-semibold">{result.open ? 'Open.' : 'Closed.'}</b>
                        {!result.open && result.assigned_at && value.outside_hours !== 'available' && ` Opens ${uae(result.assigned_at)}.`}
                    </li>
                    {result.away_message && <li>Away message: “{result.away_message}”</li>}
                    {result.open ? (
                        <li>The chat is assigned straight away, as usual.</li>
                    ) : value.outside_hours === 'available' ? (
                        <li>The chat is assigned straight away to someone set to Available.</li>
                    ) : (
                        result.assigned_at && <li>The chat waits in Unassigned and is assigned at {uae(result.assigned_at)}, oldest first.</li>
                    )}
                    {!result.open && !result.window_survives && value.outside_hours !== 'available' && (
                        <li>
                            <span className="text-bad">The 24-hour window ends {windowEnds}, before you open.</span>{' '}
                            {alert ? `${alert} gets an alert so someone can reply in time.` : 'Nobody is set to get an alert.'} After that only a template can
                            be sent.
                        </li>
                    )}
                </ul>
            )}
        </SetCard>
    );
}

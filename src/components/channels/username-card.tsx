'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangleIcon, CheckIcon, Loader2Icon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { Badge, type Tone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { confirmAction } from '@/components/ui/confirm';
import { Skeleton } from '@/components/ui/skeleton';
import { api, ApiError, errorMessage } from '@/lib/api';
import { relative } from '@/lib/format';

/** What Meta's refusal lets us offer (server: BusinessUsernames::explain). */
type UsernameAction =
    | 'suggestions'
    | 'messaging_limit'
    | 'link_account'
    | 'force_transfer'
    | 'locked'
    | 'release_reserved'
    | 'not_registered'
    | 'retry_later'
    | 'connection'
    | null;

type UsernameState = {
    phone_number_id: string;
    username: string | null;
    status: 'none' | 'reserved' | 'approved' | 'revoked' | string;
    checked_at: string | null;
    changes_left: number;
    changes_left_reserved: number;
    coexistence: boolean;
    error: { code: number | null; message: string; action: UsernameAction } | null;
    customer_view: string[];
    /** The latest change made in engageX (also in the settings log). */
    last_change?: { username: string; by: string | null; at: string } | null;
    can_edit: boolean;
    secured?: boolean;
};

type Problem = { message: string; action: UsernameAction; username: string };

const STATUS: Record<string, { label: string; tone: Tone; hint: string }> = {
    none: { label: 'None', tone: 'grey', hint: 'This number has no WhatsApp username yet.' },
    reserved: {
        label: 'Reserved',
        tone: 'info',
        hint: 'Secured for this number. It becomes visible to customers when WhatsApp rolls usernames out in your country.',
    },
    approved: { label: 'Approved', tone: 'good', hint: 'Customers can find and message this number by its @username.' },
    revoked: {
        label: 'Revoked',
        tone: 'bad',
        hint: 'WhatsApp removed this username. Customers no longer see it. Choose another one.',
    },
};

const LIMIT = 2;
const LIMIT_RESERVED = 10;

/** Mirrors BusinessUsernames::invalid on the server, so the message shows while typing. */
export function usernameProblem(raw: string): string | null {
    const u = raw.trim().replace(/^@/, '').toLowerCase();
    if (u.length < 3 || u.length > 35) return 'Use 3 to 35 characters.';
    if (!/^[a-z0-9._]+$/.test(u)) return 'Use only a–z, 0–9, full stops (.) and underscores (_).';
    if (!/[a-z]/.test(u)) return 'Include at least one letter.';
    if (u.startsWith('.') || u.endsWith('.')) return 'A username can’t start or end with a full stop.';
    if (u.includes('..')) return 'A username can’t have two full stops in a row.';
    if (u.startsWith('www.')) return 'A username can’t start with www.';
    if (/\.(com|net|org|ae|io|co|info|biz|me|app|shop|store|online|site|xyz)$/.test(u)) return 'A username can’t end with a domain such as .com or .ae.';

    return null;
}

/**
 * Settings › Numbers › a number's WhatsApp @username. Everyone who sees the number sees the card;
 * workspace Owners and Admins change it (each change is in the settings log). Meta allows 2 changes
 * in 14 days (10 when claiming a name Meta reserved for the business).
 */
export function UsernameCard({ numberId }: { numberId: string }) {
    const qc = useQueryClient();
    const key = ['phone-numbers', numberId, 'username'];
    const q = useQuery({
        queryKey: key,
        queryFn: () => api<{ data: UsernameState }>(`phone-numbers/${numberId}/username`).then((r) => r.data),
    });
    const d = q.data;
    const suggestions = useQuery({
        queryKey: [...key, 'suggestions'],
        queryFn: () => api<{ data: string[]; error?: Problem | null }>(`phone-numbers/${numberId}/username/suggestions`),
        enabled: Boolean(d?.can_edit) && d?.status !== 'approved' && !d?.coexistence,
    });
    const [value, setValue] = useState('');
    const [busy, setBusy] = useState<string | null>(null);
    const [problem, setProblem] = useState<Problem | null>(null);
    const [serverCheck, setServerCheck] = useState<{ for: string; error: string | null } | null>(null);

    // Live check: the local rules at once, then the server's (same rules) after a pause.
    const typed = value.trim().replace(/^@/, '').toLowerCase();
    const localError = typed ? usernameProblem(typed) : null;
    useEffect(() => {
        if (!typed || localError) return;
        const t = setTimeout(() => {
            void api<{ data: { valid: boolean; error: string | null } }>(`phone-numbers/${numberId}/username/check`, {
                method: 'POST',
                body: { username: typed },
            })
                .then((r) => setServerCheck({ for: typed, error: r.data.error }))
                .catch(() => undefined);
        }, 400);

        return () => clearTimeout(t);
    }, [typed, localError, numberId]);
    const formatError = localError ?? (serverCheck?.for === typed ? serverCheck.error : null);

    if (!d) return q.isError ? <p className="text-[13px] text-bad">{errorMessage(q.error)}</p> : <Skeleton className="h-28" />;

    const st = STATUS[d.status] ?? { label: d.status, tone: 'grey' as Tone, hint: '' };
    const locked = d.coexistence;
    const canEdit = d.can_edit && !locked;

    const submit = async (username: string, reserved: boolean, forceTransfer = false) => {
        const left = reserved ? d.changes_left_reserved : d.changes_left;
        if (left <= 0)
            return setProblem({
                message: `This number has used its username changes for now. WhatsApp allows ${reserved ? LIMIT_RESERVED : LIMIT} changes in 14 days.`,
                action: null,
                username,
            });
        setBusy(username);
        setProblem(null);
        try {
            const r = await api<{ data: UsernameState }>(`phone-numbers/${numberId}/username`, {
                method: 'POST',
                body: { username, reserved, force_transfer: forceTransfer },
            });
            qc.setQueryData(key, r.data);
            setValue('');
            toast.success(r.data.status === 'approved' ? `@${username} is now this number’s username` : `Secured @${username} for this number`);
        } catch (e) {
            const action = e instanceof ApiError ? ((e.details?.action as UsernameAction) ?? null) : null;
            setProblem({ message: errorMessage(e), action, username });
            if (action === 'force_transfer') void askTransfer(username);
        } finally {
            setBusy(null);
        }
    };

    // 147005: another number in the portfolio has it; moving it takes it from that number.
    const askTransfer = async (username: string) => {
        const ok = await confirmAction({
            title: `Move @${username} to this number?`,
            body: 'Another number in your business portfolio has this username. It loses it, and customers see it on this number instead.',
            confirm: `Move @${username} to this number`,
        });
        if (ok) void submit(username, false, true);
    };

    const release = async () => {
        const ok = await confirmAction({
            title: `Release @${d.username ?? ''}?`,
            body: 'This number stops using the username, and someone else may take it.',
            confirm: 'Release',
            destructive: true,
        });
        if (!ok) return;
        setBusy('release');
        try {
            const r = await api<{ data: UsernameState }>(`phone-numbers/${numberId}/username`, { method: 'DELETE' });
            qc.setQueryData(key, r.data);
            setProblem(null);
            toast.success('Username released');
        } catch (e) {
            toast.error(errorMessage(e));
        } finally {
            setBusy(null);
        }
    };

    const list = suggestions.data?.data ?? [];

    return (
        <div className="grid gap-4 text-[13px]" role="region" aria-label="WhatsApp username">
            <div className="flex flex-wrap items-center gap-2">
                <span className={d.username ? 'font-mono text-[15px] font-semibold' : 'text-[15px] font-semibold'}>
                    {d.username ? `@${d.username}` : 'No username'}
                </span>
                <Badge tone={st.tone}>{st.label}</Badge>
                {d.status === 'reserved' && (
                    <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-good">
                        <CheckIcon className="size-3.5" /> Secured
                    </span>
                )}
                <span className="ml-auto text-[12px] text-muted-foreground">
                    {d.last_change
                        ? `Last changed by ${d.last_change.by ?? 'a teammate'} ${relative(d.last_change.at)}`
                        : d.checked_at
                          ? `Checked ${relative(d.checked_at)}`
                          : ''}
                </span>
            </div>
            <p className="text-muted-foreground">{st.hint}</p>
            {d.status === 'revoked' && (
                <div role="alert" className="flex gap-2 rounded-lg border border-bad/30 bg-bad-bg px-3 py-2 text-ink-2">
                    <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-bad" />
                    WhatsApp revoked @{d.username}. Customers who saved it can still message your number, but they no longer see the username.
                </div>
            )}
            {locked && (
                <p className="rounded-lg border bg-muted/40 px-3 py-2 text-muted-foreground">
                    This number is also on the WhatsApp Business app, so its username is managed there.
                </p>
            )}
            {d.error && <p className="text-[12.5px] text-warn">{d.error.message}</p>}

            {canEdit && (
                <>
                    {list.length > 0 && d.status !== 'approved' && (
                        <div className="grid gap-1.5">
                            <span className="font-semibold">Reserved for your business</span>
                            <div className="flex flex-wrap gap-1.5">
                                {list.map((s) => (
                                    <span key={s} className="inline-flex items-center gap-1.5 rounded-full border bg-card py-0.5 pr-0.5 pl-2.5">
                                        <span className="font-mono">@{s}</span>
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            className="h-6 px-2 text-[12px]"
                                            disabled={busy !== null}
                                            onClick={() => void submit(s, true)}
                                        >
                                            {busy === s ? <Loader2Icon className="animate-spin" /> : 'Claim'}
                                        </Button>
                                    </span>
                                ))}
                            </div>
                            <span className="text-[12px] text-muted-foreground">
                                {d.changes_left_reserved} of {LIMIT_RESERVED} claims left in the next 14 days
                            </span>
                        </div>
                    )}

                    <form
                        className="grid gap-1.5"
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (!typed || formatError) return;
                            void submit(typed, false);
                        }}
                    >
                        <label htmlFor={`un-${numberId}`} className="font-semibold">
                            {d.username ? 'Change username' : 'Choose a username'}
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex h-9 min-w-0 flex-1 items-center rounded-md border bg-card focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/20">
                                <span className="pl-2.5 text-muted-foreground">@</span>
                                <input
                                    id={`un-${numberId}`}
                                    value={value}
                                    onChange={(e) => setValue(e.target.value.replace(/^@/, ''))}
                                    autoComplete="off"
                                    spellCheck={false}
                                    maxLength={35}
                                    placeholder="yourbusiness"
                                    aria-invalid={Boolean(formatError)}
                                    aria-describedby={`un-${numberId}-help`}
                                    className="h-full min-w-0 flex-1 bg-transparent px-1 font-mono outline-none"
                                />
                            </div>
                            <Button type="submit" size="sm" disabled={!typed || Boolean(formatError) || busy !== null || d.changes_left <= 0}>
                                {busy === typed && <Loader2Icon className="animate-spin" />}
                                Request
                            </Button>
                        </div>
                        <span id={`un-${numberId}-help`} className={formatError ? 'text-[12px] text-bad' : 'text-[12px] text-muted-foreground'}>
                            {formatError ??
                                (d.changes_left > 0
                                    ? `${d.changes_left} ${d.changes_left === 1 ? 'change' : 'changes'} left in the next 14 days · 3–35 characters: a–z, 0–9, . and _`
                                    : `No changes left: WhatsApp allows ${LIMIT} changes in 14 days.`)}
                        </span>
                    </form>

                    {problem && (
                        <div role="alert" className="grid gap-2 rounded-lg border border-warn/40 bg-warn-bg px-3 py-2 text-ink-2">
                            <p>{problem.message}</p>
                            <div className="flex flex-wrap gap-2">
                                {problem.action === 'link_account' && (
                                    <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void submit(problem.username, false)}>
                                        Try again
                                    </Button>
                                )}
                                {problem.action === 'force_transfer' && (
                                    <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void askTransfer(problem.username)}>
                                        Move @{problem.username} to this number
                                    </Button>
                                )}
                                {problem.action === 'release_reserved' && d.username && (
                                    <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void release()}>
                                        Release @{d.username}
                                    </Button>
                                )}
                                {problem.action === 'suggestions' && list.length === 0 && (
                                    <Button size="sm" variant="outline" onClick={() => void suggestions.refetch()}>
                                        Show reserved names
                                    </Button>
                                )}
                            </div>
                        </div>
                    )}

                    {d.username && d.status !== 'revoked' && problem?.action !== 'release_reserved' && (
                        <button
                            type="button"
                            className="justify-self-start text-[12.5px] text-bad underline-offset-2 hover:underline"
                            onClick={() => void release()}
                        >
                            Release @{d.username}
                        </button>
                    )}
                </>
            )}
            {!d.can_edit && !locked && <p className="text-[12px] text-muted-foreground">Only workspace Owners and Admins can change the username.</p>}

            <div className="grid gap-1">
                <span className="font-semibold">How customers see your business</span>
                <ol className="grid list-decimal gap-0.5 pl-5 text-muted-foreground">
                    {d.customer_view.map((v) => (
                        <li key={v}>{v}</li>
                    ))}
                </ol>
                <span className="text-[12px] text-muted-foreground">WhatsApp shows the first one it has.</span>
            </div>
        </div>
    );
}

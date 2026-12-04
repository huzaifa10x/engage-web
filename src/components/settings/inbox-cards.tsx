'use client';

import { useQueryClient } from '@tanstack/react-query';
import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';

import { Field, FormError } from '@/components/app/field';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, errorMessage } from '@/lib/api';
import { deleteCannedResponse, saveCannedResponse, updateInboxSettings, useCannedResponses, useInboxSettings } from '@/lib/queries';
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

/** When the team is at work, and how new conversations are handed out. */
/** Saves inbox settings: the card's own fields on top of the latest saved values (two cards share the endpoint). */
export function useSaveInboxSettings() {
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
                        {limit !== null && ` ${list.filter((r) => !r.generated).length} of ${limit} used.`}
                    </CardDescription>
                </div>
                {canManage && (
                    <Button variant="outline" onClick={() => open('new')} disabled={limit !== null && list.filter((r) => !r.generated).length >= limit}>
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
                        {r.generated && (
                            <Link href="/settings/hours" className="text-[12.5px] whitespace-nowrap text-info hover:underline">
                                From Business hours
                            </Link>
                        )}
                        {canManage && !r.generated && (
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

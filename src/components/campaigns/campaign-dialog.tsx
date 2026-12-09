'use client';

import { useQueryClient } from '@tanstack/react-query';
import { DownloadIcon, EyeIcon, Loader2Icon, UploadIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';

import { DateTimeField } from '@/components/app/date-field';
import { Field, FormError } from '@/components/app/field';
import { abForm, AbTestSettings, emptyAb, type AbState } from '@/components/campaigns/ab-test-settings';
import { CategoryChangeWarning, CostEstimateBox } from '@/components/campaigns/cost-estimate';
import { describeRule, FieldFilter, type FieldFilterValue } from '@/components/contacts/field-filter';
import { emptySelection, selectionError, TemplatePicker, type TemplateSelection } from '@/components/templates/template-picker';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ApiError, errorMessage } from '@/lib/api';
import { clockTime, isoToZoned, workspaceDates, zonedToIso } from '@/lib/format';
import {
    importContacts,
    keys,
    launchCampaign,
    previewCampaign,
    saveCampaign,
    useCampaignAudience,
    useContactFields,
    usePhoneNumbers,
    useSegments,
    useTags,
    useTemplates,
} from '@/lib/queries';
import { downloadSampleCsv } from '@/lib/sample-csv';
import type { Campaign, CampaignForm, CampaignObjective, CampaignAudience, CampaignPreview } from '@/lib/types';

const ALL = '__all__';

const OBJECTIVES: [CampaignObjective, string][] = [
    ['promo', 'Promotion / offer'],
    ['announcement', 'Announcement'],
    ['re_engagement', 'Re-engagement'],
    ['reminder', 'Reminder'],
    ['update', 'Update / notice'],
    ['other', 'Other'],
];

const CATEGORIES: [string, string, string][] = [
    ['MARKETING', 'Marketing', 'Offers, news, re-engagement. Goes to everyone not opted out; you confirm those with no consent record.'],
    ['UTILITY', 'Utility', 'Order updates, reminders, account notices about something the customer did.'],
    ['AUTHENTICATION', 'Authentication', 'One-time passcodes only.'],
];

const textarea =
    'field-sizing-content min-h-16 w-full resize-y rounded-md border border-input bg-card px-3 py-2 text-sm leading-5 outline-none placeholder:text-faint focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20';

/** One hour from now, as a wall-clock time in the workspace's time zone (for the DateTimeField). */
const inAnHour = () => isoToZoned(new Date(Date.now() + 3_600_000).toISOString());

function Section({ step, title, children }: { step: string; title: string; children: React.ReactNode }) {
    return (
        <section className="grid gap-4 border-t pt-4 first:border-t-0 first:pt-0">
            <h3 className="text-[13px] font-semibold tracking-wide text-ink-2 uppercase">
                <span className="mr-2 text-muted-foreground">{step}</span>
                {title}
            </h3>
            {children}
        </section>
    );
}

/**
 * Create or edit a campaign: setup → audience → message → timing. The audience box shows both
 * gates (who matches, who may be messaged) and every limit that could hold the send back.
 */
export function CampaignDialog({
    open,
    onOpenChange,
    campaign,
    canSend,
    segment,
}: {
    /** A new campaign to a segment (Segments › Send campaign). */
    segment?: string | null;
    open: boolean;
    onOpenChange: (o: boolean) => void;
    campaign?: Campaign | null;
    canSend: boolean;
}) {
    const qc = useQueryClient();
    const numbers = (usePhoneNumbers().data ?? []).filter((n) => n.status === 'connected');
    const segments = useSegments(open);
    const tags = useTags(open);
    const csvRef = useRef<HTMLInputElement>(null);

    const [loaded, setLoaded] = useState<string | null | undefined>(undefined);
    const [name, setName] = useState('');
    const [notes, setNotes] = useState('');
    const [objective, setObjective] = useState<CampaignObjective | null>(null);
    const [numberId, setNumberId] = useState<string | null>(null);
    const [segmentId, setSegmentId] = useState<string | null>(null);
    const [tag, setTag] = useState<string | null>(null);
    const [fieldFilter, setFieldFilter] = useState<FieldFilterValue | null>(null);
    const fields = useContactFields(open).data ?? [];
    const [uploading, setUploading] = useState(false);
    const [uploadNote, setUploadNote] = useState<string | null>(null);
    const [csvConsent, setCsvConsent] = useState(false);
    // Soft consent (Batch 7): contacts with no consent record are sent to once the sender ticks the confirmation.
    const [consentConfirmed, setConsentConfirmed] = useState(false);
    const [selection, setSelection] = useState<TemplateSelection>(emptySelection);
    const [restore, setRestore] = useState<Campaign | null>(null); // draft whose template still has to be looked up
    const [ab, setAb] = useState<AbState>(emptyAb);
    const [previews, setPreviews] = useState<CampaignPreview[] | null>(null);
    const [previewing, setPreviewing] = useState(false);
    const [when, setWhen] = useState<'now' | 'later'>('now');
    const [at, setAt] = useState(inAnHour);
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState<'save' | 'launch' | null>(null);
    // Audit APP-004: one review step before anything is sent or scheduled.
    const [reviewing, setReviewing] = useState(false);

    if (open && loaded !== (campaign?.id ?? null)) {
        setLoaded(campaign?.id ?? null);
        setName(campaign?.name ?? '');
        setNotes(campaign?.notes ?? '');
        setObjective(campaign?.objective ?? null);
        setNumberId(campaign?.phone_number?.id ?? null);
        setSegmentId(campaign?.segment_id ?? segment ?? null);
        setTag(campaign?.audience_tag ?? null);
        setFieldFilter(campaign?.audience_filter ?? null);
        setSelection(emptySelection);
        setRestore(campaign ?? null);
        setPreviews(null);
        setUploadNote(null);
        setCsvConsent(false);
        setConsentConfirmed(false);
        setAb(
            campaign?.ab_test
                ? {
                      ...emptyAb,
                      enabled: true,
                      kind: campaign.ab_test.kind,
                      goal: campaign.ab_test.goal,
                      minSample: campaign.ab_test.min_sample,
                      testPercent: campaign.ab_test.test_percent,
                      autoSendWinner: campaign.ab_test.auto_send_winner,
                      delayHours: campaign.ab_test.b_delay_hours ?? emptyAb.delayHours,
                  }
                : emptyAb,
        );
        setWhen('now');
        setError(null);
    }
    if (!open && loaded !== undefined) setLoaded(undefined);

    const from = numbers.find((n) => n.id === numberId) ?? numbers[0] ?? null;
    const templates = useTemplates({ waba_account_id: from?.waba_account_id ?? null }, open && from !== null);

    // Editing a draft: put its template and values back once the template list has loaded.
    if (restore && templates.data) {
        const template = templates.data.data.find((t) => t.id === restore.template.id) ?? null;
        setSelection(
            template
                ? { template, header: restore.variables.header, body: restore.variables.body, buttons: restore.variables.buttons ?? {}, media: null }
                : emptySelection,
        );
        // Variant B of an A/B test, with its values.
        const b = restore.ab_test?.b;
        const templateB = b ? (templates.data.data.find((t) => t.id === b.message_template_id) ?? null) : null;
        if (b && templateB) {
            setAb((prev) => ({
                ...prev,
                selection: { template: templateB, header: b.variables.header, body: b.variables.body, buttons: b.variables.buttons ?? {}, media: null },
            }));
        }
        setRestore(null);
    }

    const audience = useCampaignAudience(
        {
            segment_id: segmentId,
            audience_tag: tag,
            template_id: selection.template?.id ?? null,
            phone_number_id: from?.id ?? null,
            filter: fieldFilter ? JSON.stringify(fieldFilter) : null,
        },
        open,
    );
    const a = audience.data;
    // Meta decides a template's category when it approves it: the campaign follows the chosen template.
    const category = selection.template?.category ?? null;
    const marketing = category === 'MARKETING';
    const overPlan = Boolean(a && a.reach_limit !== null && a.reach_used + a.eligible > a.reach_limit);
    // Meta's daily messaging limit (enforced by the platform): what fits now, the rest follows as room frees up.
    const dailyLeft = a && a.messaging_limit !== null ? (a.messaging_remaining ?? Math.max(0, a.messaging_limit - (a.messaging_used ?? 0))) : null;
    const overTier = Boolean(a && dailyLeft !== null && a.eligible > dailyLeft);
    const redQuality = marketing && a?.quality_rating === 'RED';
    const unknownConsent = marketing ? (a?.consent?.unknown ?? 0) : 0;
    const needsConfirmation = unknownConsent > 0;
    const needsMedia = ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(selection.template?.variables.header_format ?? '');
    const variables = () => ({
        header: (selection.template?.variables.header ?? []).map((_, i) => selection.header[i] ?? ''),
        body: (selection.template?.variables.body ?? []).map((_, i) => selection.body[i] ?? ''),
        buttons: selection.buttons,
    });

    const uploadCsv = async (file: File | undefined) => {
        if (!file) return;
        setUploading(true);
        setError(null);
        try {
            const label = `Upload ${new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '.')}`;
            const result = await importContacts(file, [label], csvConsent);
            setTag(label);
            setSegmentId(null);
            setUploadNote(`${file.name}: ${result.created} added, ${result.updated} already existed, ${result.skipped} skipped. They are tagged “${label}”.`);
            void qc.invalidateQueries({ queryKey: keys.tags });
            void qc.invalidateQueries({ queryKey: keys.contactsAll });
        } catch (e) {
            setError(errorMessage(e));
        } finally {
            setUploading(false);
            if (csvRef.current) csvRef.current.value = '';
        }
    };

    const preview = async () => {
        if (!selection.template) return;
        setPreviewing(true);
        try {
            const v = variables();
            setPreviews(
                await previewCampaign({
                    template_id: selection.template.id,
                    segment_id: segmentId,
                    audience_tag: tag,
                    filter: fieldFilter,
                    variables: { header: v.header, body: v.body },
                }),
            );
        } catch (e) {
            toast.error(errorMessage(e));
        } finally {
            setPreviewing(false);
        }
    };

    const submit = async (launch: boolean) => {
        setError(null);
        if (!name.trim()) return setError('Give the campaign a name.');
        if (!from) return setError('Connect a WhatsApp number first.');
        // An edited draft keeps its stored header file unless a new one is attached.
        const problem = selectionError(
            needsMedia && campaign?.media_id && !selection.media ? { ...selection, media: { id: campaign.media_id } as never } : selection,
        );
        if (problem) return setError(problem);
        const t = selection.template;
        if (!t) return;
        if (ab.enabled && ab.kind !== 'send_time') {
            const bNeedsMedia = ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(ab.selection.template?.variables.header_format ?? '');
            const storedB = campaign?.ab_test?.b?.media_id;
            const bProblem = selectionError(
                bNeedsMedia && storedB && !ab.selection.media ? { ...ab.selection, media: { id: storedB } as never } : ab.selection,
            );
            if (bProblem) return setError(`Variant B: ${bProblem}`);
        }
        const abTest = abForm(ab);
        if (abTest && abTest.media_id === null && ab.kind !== 'send_time') abTest.media_id = campaign?.ab_test?.b?.media_id ?? null;

        const form: CampaignForm = {
            name: name.trim(),
            phone_number_id: from.id,
            template_id: t.id,
            segment_id: segmentId,
            audience_tag: tag,
            filter: fieldFilter,
            notes: notes.trim() || null,
            objective,
            media_id: selection.media?.id ?? campaign?.media_id ?? null,
            variables: variables(),
            ab_test: abTest,
        };

        setPending(launch ? 'launch' : 'save');
        try {
            const saved = await saveCampaign(campaign?.id ?? null, form);
            if (launch) {
                await launchCampaign(saved.id, when === 'later' ? zonedToIso(at) : null, needsConfirmation && consentConfirmed);
                toast.success(
                    when === 'later' ? 'Campaign scheduled' : a?.quiet_until ? 'Campaign queued; it starts when quiet hours end' : 'Campaign started',
                );
            } else {
                toast.success('Draft saved');
            }
            void qc.invalidateQueries({ queryKey: keys.campaigns });
            onOpenChange(false);
        } catch (e) {
            void qc.invalidateQueries({ queryKey: keys.campaigns }); // the draft may have been saved before launch failed
            const first = e instanceof ApiError ? Object.values(e.fields)[0]?.[0] : undefined;
            setError(first ?? errorMessage(e));
        } finally {
            setPending(null);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
                <DialogHeader>
                    <DialogTitle>{campaign ? 'Edit campaign' : 'New campaign'}</DialogTitle>
                    <DialogDescription>
                        Send an approved template to a segment of your contacts. Messages are queued and sent at a safe speed.
                    </DialogDescription>
                </DialogHeader>
                <FormError message={error} />

                <Section step="A" title="Setup">
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Campaign name" htmlFor="cp-name" hint="Only your team sees this">
                            <Input id="cp-name" value={name} maxLength={120} placeholder="Summer offer – VIPs" onChange={(e) => setName(e.target.value)} />
                        </Field>
                        <Field label="Objective" htmlFor="cp-objective" hint="For your reports">
                            <Select value={objective ?? ALL} onValueChange={(v) => setObjective(v === ALL ? null : (v as CampaignObjective))}>
                                <SelectTrigger id="cp-objective">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={ALL}>Not set</SelectItem>
                                    {OBJECTIVES.map(([key, label]) => (
                                        <SelectItem key={key} value={key}>
                                            {label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </Field>
                        <Field
                            label="Send from"
                            htmlFor="cp-from"
                            hint={
                                a?.max_mps
                                    ? `Up to ${a.max_mps} messages per second${a.quality_rating ? ` · quality ${a.quality_rating.toLowerCase()}` : ''}`
                                    : undefined
                            }
                        >
                            <Select
                                value={from?.id}
                                onValueChange={(id) => {
                                    setNumberId(id);
                                    setSelection(emptySelection);
                                    setPreviews(null);
                                }}
                            >
                                <SelectTrigger id="cp-from">
                                    <SelectValue placeholder="Choose a number" />
                                </SelectTrigger>
                                <SelectContent>
                                    {numbers.map((n) => (
                                        <SelectItem key={n.id} value={n.id}>
                                            {n.verified_name ?? n.display_phone_number}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </Field>
                    </div>
                    <Field label="Internal notes (optional)" htmlFor="cp-notes">
                        <textarea id="cp-notes" className={textarea} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} />
                    </Field>
                </Section>

                <Section step="B" title="Audience">
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Segment" htmlFor="cp-segment">
                            <Select value={segmentId ?? ALL} onValueChange={(v) => setSegmentId(v === ALL ? null : v)}>
                                <SelectTrigger id="cp-segment">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={ALL}>All contacts</SelectItem>
                                    {(segments.data ?? []).map((s) => (
                                        <SelectItem key={s.id} value={s.id}>
                                            {s.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </Field>
                        <Field label="Only contacts tagged" htmlFor="cp-tag" hint="Combined with the segment (both must match)">
                            <Select value={tag ?? ALL} onValueChange={(v) => setTag(v === ALL ? null : v)}>
                                <SelectTrigger id="cp-tag">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={ALL}>Any tag</SelectItem>
                                    {tag && !(tags.data ?? []).some((t) => t.name === tag) && <SelectItem value={tag}>{tag}</SelectItem>}
                                    {(tags.data ?? []).map((t) => (
                                        <SelectItem key={t.id} value={t.name}>
                                            {t.name} ({t.contacts})
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </Field>
                    </div>
                    {fields.length > 0 && (
                        <div className="-mt-1 flex flex-wrap items-center gap-2 text-[12.5px]">
                            <FieldFilter fields={fields} value={fieldFilter} onChange={setFieldFilter} label="Filter by custom fields" />
                            {fieldFilter ? (
                                <>
                                    <span className="text-muted-foreground">{fieldFilter.match === 'any' ? 'Any of:' : 'And:'}</span>
                                    {fieldFilter.rules.map((r, i) => (
                                        <Badge key={i} tone="brand">
                                            {describeRule(r, fields)}
                                        </Badge>
                                    ))}
                                </>
                            ) : (
                                <span className="text-muted-foreground">Narrow the audience by your contact fields, e.g. City is Dubai.</span>
                            )}
                        </div>
                    )}
                    <div className="rounded-md border border-dashed p-3">
                        <input ref={csvRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => uploadCsv(e.target.files?.[0])} />
                        <div className="flex flex-wrap items-center gap-3">
                            <Button type="button" variant="outline" size="sm" onClick={() => csvRef.current?.click()} disabled={uploading}>
                                {uploading ? <Loader2Icon className="animate-spin" /> : <UploadIcon />} Upload a CSV list
                            </Button>
                            <Button type="button" variant="ghost" size="sm" onClick={() => downloadSampleCsv()}>
                                <DownloadIcon /> Download sample CSV
                            </Button>
                            <div className="flex items-start gap-2">
                                <Checkbox id="cp-csv-consent" checked={csvConsent} onCheckedChange={(v) => setCsvConsent(v === true)} className="mt-0.5" />
                                <Label htmlFor="cp-csv-consent" className="text-[12.5px] leading-snug font-normal text-muted-foreground">
                                    Everyone in the file agreed to receive marketing from us on WhatsApp (recorded as opted in)
                                </Label>
                            </div>
                        </div>
                        <p className="mt-2 text-[12.5px] text-muted-foreground">
                            {uploadNote ??
                                'Needs a “phone” column; name, email and tags are optional. Existing contacts are matched by number, never duplicated.'}
                        </p>
                    </div>

                    {a && marketing && a.matched > a.eligible && (
                        <div role="alert" className="rounded-md border border-warn/30 bg-warn-bg px-3 py-2.5 text-[13px] leading-relaxed text-ink-2">
                            <p className="font-semibold">
                                {(a.matched - a.eligible).toLocaleString()} {a.matched - a.eligible === 1 ? 'person' : 'people'} won’t receive this marketing
                                message
                            </p>
                            <ul className="mt-1 grid gap-0.5 text-[12.5px]">
                                {a.excluded.opted_out > 0 && (
                                    <li>{a.excluded.opted_out.toLocaleString()} opted out (replied STOP or were opted out by your team)</li>
                                )}
                                {a.excluded.stopped_marketing > 0 && (
                                    <li>{a.excluded.stopped_marketing.toLocaleString()} stopped marketing messages from you in WhatsApp</li>
                                )}
                                {a.excluded.frequency_cap > 0 && (
                                    <li>{a.excluded.frequency_cap.toLocaleString()} already received the weekly maximum of marketing messages</li>
                                )}
                                {(a.excluded.other_number ?? 0) > 0 && (
                                    <li>
                                        {(a.excluded.other_number ?? 0).toLocaleString()} are customers of another of your numbers and never opted in to this
                                        one
                                    </li>
                                )}
                                {(a.excluded.other_portfolio ?? 0) > 0 && (
                                    <li>
                                        {(a.excluded.other_portfolio ?? 0).toLocaleString()} are known only by WhatsApp username in another business portfolio
                                    </li>
                                )}
                                {a.excluded.no_number > 0 && <li>{a.excluded.no_number.toLocaleString()} have no WhatsApp number</li>}
                            </ul>
                            <p className="mt-1 text-[12.5px] text-muted-foreground">
                                Everyone else in the audience receives it, including contacts whose consent is Unknown.
                            </p>
                        </div>
                    )}

                    <div
                        className={`rounded-md border px-3 py-2.5 text-[13px] ${overPlan || redQuality ? 'border-bad/30 bg-bad-bg' : overTier ? 'border-warn/30 bg-warn-bg' : 'bg-muted'}`}
                        aria-live="polite"
                    >
                        {!a ? (
                            <span className="text-muted-foreground">Working out the audience…</span>
                        ) : (
                            <div className="grid gap-1">
                                <p>
                                    <span className="font-semibold">{a.matched.toLocaleString()}</span> match ·{' '}
                                    <span className="font-semibold">{a.eligible.toLocaleString()}</span> eligible
                                    {a.matched > a.eligible && (
                                        <span className="text-muted-foreground">
                                            {' '}
                                            ({(a.matched - a.eligible).toLocaleString()} excluded:{' '}
                                            {a.category === 'MARKETING' ? 'see the list above' : excludedText(a)})
                                        </span>
                                    )}
                                </p>
                                {/* WhatsApp usernames: who has a phone, who is reached by username only (their WhatsApp user ID). */}
                                {a.split && a.split.username_only > 0 && (
                                    <p className="text-muted-foreground">
                                        {a.split.has_phone.toLocaleString()} with a phone number · {a.split.username_only.toLocaleString()} by WhatsApp username
                                        only
                                    </p>
                                )}
                                {(a.excluded.needs_phone ?? 0) > 0 && (
                                    <p className="font-medium text-warn">
                                        Needs a phone number: {(a.excluded.needs_phone ?? 0).toLocaleString()}{' '}
                                        {a.excluded.needs_phone === 1 ? 'customer uses' : 'customers use'} a WhatsApp username and authentication templates need
                                        a phone number. They’re left out.
                                    </p>
                                )}
                                {(a.excluded.other_portfolio ?? 0) > 0 && a.category !== 'MARKETING' && (
                                    <p className="font-medium text-warn">
                                        {(a.excluded.other_portfolio ?? 0).toLocaleString()} known only by WhatsApp username in another business portfolio can’t
                                        be reached from this number. They’re left out.
                                    </p>
                                )}
                                {a.frequency_cap > 0 && (
                                    <p className="text-muted-foreground">
                                        Frequency cap: at most {a.frequency_cap} marketing message{a.frequency_cap === 1 ? '' : 's'} per contact per 7 days.
                                    </p>
                                )}
                                {a.reach_limit !== null && (
                                    <p className={overPlan ? 'font-medium text-bad' : 'text-muted-foreground'}>
                                        {overPlan
                                            ? `This would exceed your plan’s monthly campaign reach (${a.reach_used.toLocaleString()} of ${a.reach_limit.toLocaleString()} used). Choose a smaller audience or upgrade.`
                                            : `Plan reach this month: ${a.reach_used.toLocaleString()} of ${a.reach_limit.toLocaleString()} used.`}
                                    </p>
                                )}
                                {a.messaging_limit !== null && dailyLeft !== null && (
                                    <div className={overTier ? 'font-medium' : 'text-muted-foreground'}>
                                        <p>
                                            Daily limit: {a.messaging_limit.toLocaleString()} new conversations per 24 hours (Meta’s limit for your business,
                                            shared by all its numbers) · {(a.messaging_used ?? 0).toLocaleString()} used · {dailyLeft.toLocaleString()} left.
                                        </p>
                                        {overTier && (
                                            <p className="mt-0.5">
                                                {dailyLeft === 0
                                                    ? `The limit is used up. The campaign waits and starts by itself${a.messaging_available_at ? ` around ${new Date(a.messaging_available_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : ' as room frees up'}`
                                                    : `${dailyLeft.toLocaleString()} go out now; the other ${(a.eligible - dailyLeft).toLocaleString()} follow automatically as room frees up`}
                                                , at most {a.messaging_limit.toLocaleString()} every 24 hours. Contacts who wrote to you in the last 24 hours
                                                don’t count.
                                            </p>
                                        )}
                                    </div>
                                )}
                                {marketing && a.quality_rating === 'YELLOW' && (
                                    <p className="font-medium">This number’s quality rating is Yellow. Send to your most engaged contacts only.</p>
                                )}
                                {redQuality && (
                                    <p className="font-medium text-bad">
                                        This number’s quality rating is Red. Marketing campaigns cannot be sent until Meta raises it.
                                    </p>
                                )}
                            </div>
                        )}
                    </div>
                    {a && marketing && a.consent && (
                        <div className="grid gap-2 rounded-md border px-3 py-2.5 text-[13px]" role="region" aria-label="Marketing consent">
                            <p>
                                <span className="font-semibold">{a.consent.opted_in.toLocaleString()} opted in</span> ·{' '}
                                <span className={a.consent.unknown > 0 ? 'font-semibold text-warn' : ''}>
                                    {a.consent.unknown.toLocaleString()} unknown consent
                                </span>{' '}
                                · {a.consent.opted_out.toLocaleString()} opted out (excluded)
                            </p>
                            {needsConfirmation && (
                                <div role="alert" className="grid gap-2 rounded-md border border-warn/30 bg-warn-bg px-3 py-2 text-ink-2">
                                    <p>
                                        {unknownConsent.toLocaleString()} contacts have no consent record. Send marketing only to people who agreed to hear from
                                        your business.
                                    </p>
                                    <label className="flex items-start gap-2 font-medium">
                                        <input
                                            type="checkbox"
                                            className="mt-0.5"
                                            checked={consentConfirmed}
                                            onChange={(e) => setConsentConfirmed(e.target.checked)}
                                        />
                                        I confirm these contacts agreed to receive messages from my business
                                    </label>
                                </div>
                            )}
                        </div>
                    )}
                    {a?.category_change && <CategoryChangeWarning change={a.category_change} />}
                    {a?.cost_estimate && <CostEstimateBox estimate={a.cost_estimate} excludedOptedOut={a.excluded.opted_out + a.excluded.stopped_marketing} />}
                </Section>

                <Section step="C" title="Message">
                    <TemplatePicker
                        wabaAccountId={from?.waba_account_id ?? null}
                        value={selection}
                        onChange={(v) => {
                            setSelection(v);
                            setPreviews(null);
                        }}
                    />
                    {category && (
                        <p
                            className={`-mt-2 rounded-md px-3 py-2 text-[12.5px] ${marketing ? 'bg-muted text-muted-foreground' : 'border border-warn/30 bg-warn-bg'}`}
                        >
                            Category: <span className="font-semibold">{CATEGORIES.find(([key]) => key === category)?.[1] ?? category}</span> (set by Meta when
                            it approved the template). {CATEGORIES.find(([key]) => key === category)?.[2]}
                            {!marketing &&
                                ` Only use a ${category.toLowerCase()} template for its real purpose: promotional content on a non-marketing template breaks WhatsApp’s policy and lowers your number’s quality rating.`}
                            {marketing &&
                                from &&
                                (from.marketing_messages_status === 'onboarded'
                                    ? ' Sends through Meta’s Marketing Messages API, with optimised delivery.'
                                    : ' Sends through the Cloud API. Enable the Marketing Messages API in Channels for optimised delivery.')}
                        </p>
                    )}
                    {selection.template && selection.template.variables.body.length + selection.template.variables.header.length > 0 && (
                        <p className="-mt-2 rounded-md bg-muted px-3 py-2 text-[12.5px] text-muted-foreground">
                            Personalise a variable with a contact field: <code>{'{{first_name}}'}</code>, <code>{'{{name}}'}</code>, <code>{'{{phone}}'}</code>,{' '}
                            <code>{'{{username}}'}</code>, <code>{'{{email}}'}</code> or a custom field like <code>{'{{attr.city}}'}</code>. Add a fallback
                            after a bar, e.g. <code>{'{{first_name|there}}'}</code>. A contact with an empty value and no fallback is skipped — nobody ever
                            receives a raw placeholder.
                        </p>
                    )}
                    {needsMedia && campaign?.media_id && !selection.media && (
                        <p className="-mt-2 text-[12.5px] text-muted-foreground">
                            The header file saved with this draft will be used unless you choose a new one.
                        </p>
                    )}
                    {selection.template && (
                        <div className="grid gap-2">
                            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={preview} disabled={previewing}>
                                {previewing ? <Loader2Icon className="animate-spin" /> : <EyeIcon />} Preview with real recipients
                            </Button>
                            {previews !== null &&
                                (previews.length === 0 ? (
                                    <p className="text-[12.5px] text-muted-foreground">Nobody in this audience is eligible yet.</p>
                                ) : (
                                    <div className="grid gap-2 sm:grid-cols-3">
                                        {previews.map((p) => (
                                            <div key={p.contact.id} className={`rounded-lg p-2.5 ${p.skipped ? 'bg-warn-bg' : 'bg-[#efeae2]'}`}>
                                                <p className="mb-1.5 truncate text-[12px] font-medium text-ink-2">
                                                    {p.contact.display_name} {p.skipped && '· would be skipped'}
                                                </p>
                                                <div className="rounded-lg rounded-tl-sm bg-card px-2.5 py-2 text-[13px] shadow-[0_1px_1px_rgba(15,23,42,.08)]">
                                                    {p.header && <p className="mb-1 font-semibold">{p.header}</p>}
                                                    <p className="break-words whitespace-pre-wrap">{p.body}</p>
                                                    {p.footer && <p className="mt-1 text-[11.5px] text-muted-foreground">{p.footer}</p>}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ))}
                        </div>
                    )}
                </Section>

                <Section step="D" title="A/B test">
                    <AbTestSettings value={ab} onChange={setAb} wabaAccountId={from?.waba_account_id ?? null} category={category} audience={a} />
                </Section>

                {canSend && (
                    <Section step="E" title="Timing and pacing">
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="When" htmlFor="cp-when">
                                <Select value={when} onValueChange={(v) => setWhen(v as 'now' | 'later')}>
                                    <SelectTrigger id="cp-when">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="now">Send now</SelectItem>
                                        <SelectItem value="later">Schedule for later</SelectItem>
                                    </SelectContent>
                                </Select>
                            </Field>
                            {when === 'later' && (
                                <Field
                                    label="Date and time"
                                    htmlFor="cp-at"
                                    hint={`In the workspace’s time zone (${(workspaceDates().timezone ?? '').replace(/_/g, ' ')})`}
                                >
                                    <DateTimeField id="cp-at" aria-label="Send" value={at} onChange={setAt} />
                                </Field>
                            )}
                        </div>
                        {marketing && a?.quiet_hours && (
                            <p className="-mt-1 text-[12.5px] text-muted-foreground">
                                Quiet hours: marketing is not sent between {a.quiet_hours.start} and {a.quiet_hours.end} ({a.quiet_hours.timezone}).
                                {a.quiet_until && when === 'now' ? ` It is quiet time now, so sending starts at ${clockTime(a.quiet_until)}.` : ''} Change this
                                in Consent & Privacy.
                            </p>
                        )}
                    </Section>
                )}

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button variant="outline" onClick={() => submit(false)} disabled={pending !== null}>
                        {pending === 'save' ? 'Saving…' : 'Save draft'}
                    </Button>
                    {canSend && (
                        <Button
                            onClick={() => setReviewing(true)}
                            disabled={
                                pending !== null ||
                                !selection.template ||
                                !a ||
                                a.eligible === 0 ||
                                overPlan ||
                                redQuality ||
                                (needsConfirmation && !consentConfirmed)
                            }
                        >
                            {pending === 'launch' ? 'Starting…' : when === 'later' ? 'Review and schedule' : 'Review and send'}
                        </Button>
                    )}
                </DialogFooter>
                {a && from && selection.template && (
                    <AlertDialog open={reviewing} onOpenChange={setReviewing}>
                        <AlertDialogContent className="sm:max-w-lg">
                            <AlertDialogHeader>
                                <AlertDialogTitle>Check before {when === 'later' ? 'scheduling' : 'sending'}</AlertDialogTitle>
                                <AlertDialogDescription>Nothing goes out until you confirm.</AlertDialogDescription>
                            </AlertDialogHeader>
                            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13.5px]">
                                <dt className="text-muted-foreground">From</dt>
                                <dd className="font-semibold">
                                    {from.verified_name ?? 'WhatsApp number'} · <span className="font-mono text-[12.5px]">{from.display_phone_number}</span>
                                </dd>
                                <dt className="text-muted-foreground">Template</dt>
                                <dd className="font-semibold">
                                    {selection.template.name} · {selection.template.language}
                                    {a.category ? ` · ${a.category.toLowerCase()}` : ''}
                                </dd>
                                <dt className="text-muted-foreground">When</dt>
                                <dd className="font-semibold">
                                    {when === 'later'
                                        ? new Date(zonedToIso(at)).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
                                        : a.quiet_until
                                          ? `When quiet hours end (${new Date(a.quiet_until).toLocaleTimeString(undefined, { timeStyle: 'short' })})`
                                          : 'Now'}
                                    {ab.enabled ? ' · A/B test' : ''}
                                </dd>
                                <dt className="text-muted-foreground">Recipients</dt>
                                <dd>
                                    <b className="font-semibold">{a.eligible.toLocaleString()}</b> of {a.matched.toLocaleString()} in the audience
                                    {a.split && a.split.username_only > 0 && (
                                        <span className="block text-[12.5px] text-muted-foreground">
                                            {a.split.has_phone.toLocaleString()} has phone · {a.split.username_only.toLocaleString()} username only
                                        </span>
                                    )}
                                </dd>
                                {a.matched > a.eligible && (
                                    <>
                                        <dt className="text-muted-foreground">Excluded</dt>
                                        <dd>
                                            {[
                                                [a.excluded.opted_out, 'opted out'],
                                                [a.excluded.stopped_marketing, 'stopped marketing'],
                                                [a.excluded.frequency_cap, 'weekly cap reached'],
                                                [a.excluded.no_consent_record ?? 0, 'no opt-in recorded'],
                                                [a.excluded.other_number ?? 0, 'customers of another number'],
                                                [a.excluded.needs_phone ?? 0, 'need a phone number'],
                                                [a.excluded.other_portfolio ?? 0, 'another business portfolio'],
                                                [a.excluded.no_number, 'no WhatsApp number'],
                                            ]
                                                .filter(([n]) => (n as number) > 0)
                                                .map(([n, why]) => `${(n as number).toLocaleString()} ${why}`)
                                                .join(' · ')}
                                        </dd>
                                    </>
                                )}
                                {a.cost_estimate && (
                                    <>
                                        <dt className="text-muted-foreground">Meta cost</dt>
                                        <dd>
                                            about <b className="font-semibold">USD {a.cost_estimate.total.toFixed(2)}</b>, billed by Meta to your account
                                        </dd>
                                    </>
                                )}
                            </dl>
                            <AlertDialogFooter>
                                <AlertDialogCancel className="max-sm:h-12">Back</AlertDialogCancel>
                                <AlertDialogAction
                                    className="max-sm:h-12"
                                    onClick={() => {
                                        setReviewing(false);
                                        void submit(true);
                                    }}
                                >
                                    {when === 'later'
                                        ? `Schedule for ${a.eligible.toLocaleString()} ${a.eligible === 1 ? 'person' : 'people'}`
                                        : ab.enabled && ab.testPercent === 20
                                          ? `Start the test (${a.eligible.toLocaleString()} people)`
                                          : `Send to ${a.eligible.toLocaleString()} ${a.eligible === 1 ? 'person' : 'people'}`}
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                )}
            </DialogContent>
        </Dialog>
    );
}

/** Why people are left out of a non-marketing campaign, in words. */
function excludedText(a: CampaignAudience): string {
    return (
        (
            [
                [a.excluded.needs_phone ?? 0, 'need a phone number'],
                [a.excluded.other_portfolio ?? 0, 'another business portfolio'],
                [a.excluded.no_number, 'no WhatsApp number'],
            ] as [number, string][]
        )
            .filter(([n]) => n > 0)
            .map(([n, why]) => `${n.toLocaleString()} ${why}`)
            .join(' · ') || 'no WhatsApp number'
    );
}

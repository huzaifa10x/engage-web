'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ArrowDownIcon, ArrowUpIcon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/app/page-header';
import { useSession } from '@/components/app/session';
import { typeLabel } from '@/components/contacts/contact-field-dialog';
import { LastChangedLine } from '@/components/settings/last-changed';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { confirmAction } from '@/components/ui/confirm';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { errorMessage } from '@/lib/api';
import { P } from '@/lib/permissions';
import { createContactField, deleteContactField, keys, reorderContactFields, updateContactField, useContactFieldsInfo } from '@/lib/queries';
import type { ContactField, ContactFieldType } from '@/lib/types';

/** The five types of the handoff (VI.3), plus the Enterprise ones when the plan has them. */
const ORDER: ContactFieldType[] = ['text', 'number', 'date', 'select', 'boolean', 'email', 'url', 'phone', 'multi_select'];
const LABEL: Partial<Record<ContactFieldType, string>> = { select: 'Dropdown', boolean: 'Yes / No' };
const label = (t: ContactFieldType) => LABEL[t] ?? typeLabel(t);

/**
 * Settings › Contacts & CRM › Contact fields (handoff VI.3): name, type, group, required, Show in
 * Inbox and how many contacts have a value; reorder; a side panel to add or edit. The type is fixed
 * after saving. Owners and Admins only.
 */
export default function ContactFieldsPage() {
    const { can } = useSession();
    const qc = useQueryClient();
    const info = useContactFieldsInfo(true);
    const [editing, setEditing] = useState<ContactField | 'new' | null>(null);
    const fields = [...(info.data?.data ?? [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const refresh = () => void qc.invalidateQueries({ queryKey: keys.contactFields });

    if (!can(P.SettingsManage)) return <p className="text-muted-foreground">Only Owners and Admins manage contact fields.</p>;
    if (!info.data) return <Skeleton className="h-96" />;

    const reorder = async (i: number, by: number) => {
        const ids = fields.map((f) => f.id);
        const [x] = ids.splice(i, 1);
        ids.splice(i + by, 0, x!);
        try {
            await reorderContactFields(ids);
            refresh();
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };
    const toggleInbox = async (f: ContactField, on: boolean) => {
        try {
            await updateContactField(f.id, { label: f.label, show_in_inbox: on });
            refresh();
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };

    return (
        <div className="mx-auto grid max-w-4xl gap-4 pb-16">
            <PageHeader
                title="Contact fields"
                description={
                    <>
                        What you keep on each customer. Fields set to Show in Inbox appear in the chat panel; required fields that are empty show as Missing
                        (they never block saving).
                        <LastChangedLine last={info.data.meta.last_changed} />
                    </>
                }
                actions={
                    <Button onClick={() => setEditing('new')}>
                        <PlusIcon /> Add field
                    </Button>
                }
            />
            <Card className="gap-0 overflow-x-auto p-0">
                <table className="w-full min-w-[640px] text-[13px]">
                    <thead className="border-b text-left text-[12px] text-muted-foreground">
                        <tr>
                            <th className="px-3 py-2 font-medium">Name</th>
                            <th className="px-3 py-2 font-medium">Type</th>
                            <th className="px-3 py-2 font-medium">Group</th>
                            <th className="px-3 py-2 font-medium">Required</th>
                            <th className="px-3 py-2 font-medium">Show in Inbox</th>
                            <th className="px-3 py-2 text-right font-medium">Contacts</th>
                            <th className="w-20 px-3 py-2" />
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        {fields.length === 0 && (
                            <tr>
                                <td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">
                                    No fields yet. Add the details you ask every customer, like their preferred car or pickup area.
                                </td>
                            </tr>
                        )}
                        {fields.map((f, i) => (
                            <tr key={f.id} className="cursor-pointer hover:bg-muted/40" onClick={() => setEditing(f)}>
                                <td className="px-3 py-2 font-semibold">{f.label}</td>
                                <td className="px-3 py-2">{label(f.type)}</td>
                                <td className="px-3 py-2 text-muted-foreground">{f.group ?? '—'}</td>
                                <td className="px-3 py-2">{f.required ? 'Yes' : '—'}</td>
                                <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                                    <Switch
                                        checked={!!f.show_in_inbox}
                                        onCheckedChange={(v) => void toggleInbox(f, v)}
                                        aria-label={`Show ${f.label} in Inbox`}
                                    />
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums">{f.contacts ?? 0}</td>
                                <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                                    <span className="flex justify-end">
                                        <Button size="icon-sm" variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => void reorder(i, -1)}>
                                            <ArrowUpIcon />
                                        </Button>
                                        <Button
                                            size="icon-sm"
                                            variant="ghost"
                                            aria-label="Move down"
                                            disabled={i === fields.length - 1}
                                            onClick={() => void reorder(i, 1)}
                                        >
                                            <ArrowDownIcon />
                                        </Button>
                                    </span>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </Card>
            <FieldPanel
                field={editing}
                types={ORDER.filter((t) => info.data.meta.types.includes(t))}
                groups={[...new Set(fields.map((f) => f.group).filter((g): g is string => !!g))]}
                onClose={() => setEditing(null)}
                onSaved={refresh}
            />
        </div>
    );
}

function FieldPanel({
    field,
    types,
    groups,
    onClose,
    onSaved,
}: {
    field: ContactField | 'new' | null;
    types: ContactFieldType[];
    groups: string[];
    onClose: () => void;
    onSaved: () => void;
}) {
    const isNew = field === 'new';
    const f = field !== 'new' ? field : null;
    const [loaded, setLoaded] = useState<string | null>(null);
    const [name, setName] = useState('');
    const [type, setType] = useState<ContactFieldType>('text');
    const [options, setOptions] = useState('');
    const [group, setGroup] = useState('');
    const [help, setHelp] = useState('');
    const [required, setRequired] = useState(false);
    const [inbox, setInbox] = useState(false);
    const [busy, setBusy] = useState(false);
    const key = field === null ? null : isNew ? 'new' : f!.id;
    if (key !== loaded) {
        setLoaded(key);
        setName(f?.label ?? '');
        setType(f?.type ?? 'text');
        setOptions((f?.options ?? []).join('\n'));
        setGroup(f?.group ?? '');
        setHelp(f?.help ?? '');
        setRequired(!!f?.required);
        setInbox(!!f?.show_in_inbox);
    }
    const choices = type === 'select' || type === 'multi_select';

    const save = async () => {
        setBusy(true);
        const body = {
            label: name.trim(),
            options: choices
                ? options
                      .split('\n')
                      .map((o) => o.trim())
                      .filter(Boolean)
                : null,
            group: group.trim() || null,
            help: help.trim() || null,
            required,
            show_in_inbox: inbox,
        };
        try {
            if (isNew) await createContactField({ ...body, type });
            else await updateContactField(f!.id, body);
            toast.success(isNew ? 'Field added' : 'Field saved');
            onSaved();
            onClose();
        } catch (e) {
            toast.error(errorMessage(e));
        } finally {
            setBusy(false);
        }
    };
    const remove = async () => {
        if (!f) return;
        const ok = await confirmAction({
            title: `Delete “${f.label}”?`,
            body: `${f.contacts ?? 0} contacts have a value${f.segments ? ` and ${f.segments} saved segments use it` : ''}. Values already stored are kept on the contacts.`,
            destructive: true,
            confirm: 'Delete field',
        });
        if (!ok) return;
        try {
            await deleteContactField(f.id);
            onSaved();
            onClose();
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };

    return (
        <Sheet open={field !== null} onOpenChange={(o) => !o && onClose()}>
            <SheetContent className="sm:max-w-md">
                <SheetHeader className="border-b px-5 pt-5 pb-3">
                    <SheetTitle>{isNew ? 'Add field' : 'Edit field'}</SheetTitle>
                    <SheetDescription>
                        {isNew ? 'The type can’t change after saving, so stored values stay valid.' : `Type: ${label(type)} (fixed)`}
                    </SheetDescription>
                </SheetHeader>
                <div className="grid flex-1 content-start gap-4 overflow-y-auto px-5 py-4 text-[13px]">
                    <div className="grid gap-1.5">
                        <Label htmlFor="f-name">Name</Label>
                        <Input id="f-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
                    </div>
                    {isNew && (
                        <div className="grid gap-1.5">
                            <Label>Type</Label>
                            <Select value={type} onValueChange={(v) => setType(v as ContactFieldType)}>
                                <SelectTrigger aria-label="Type">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {types.map((t) => (
                                        <SelectItem key={t} value={t}>
                                            {label(t)}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                    {choices && (
                        <div className="grid gap-1.5">
                            <Label htmlFor="f-options">Options, one per line</Label>
                            <textarea
                                id="f-options"
                                value={options}
                                onChange={(e) => setOptions(e.target.value)}
                                rows={5}
                                className="rounded-md border bg-transparent px-3 py-2 text-[16px] sm:text-[13px]"
                            />
                            {!isNew && <span className="text-[12px] text-muted-foreground">Removing an option clears it from the contacts that have it.</span>}
                        </div>
                    )}
                    <div className="grid gap-1.5">
                        <Label htmlFor="f-group">Group</Label>
                        <Input
                            id="f-group"
                            value={group}
                            maxLength={60}
                            list="field-groups"
                            onChange={(e) => setGroup(e.target.value)}
                            placeholder="e.g. Rental details"
                        />
                        <datalist id="field-groups">
                            {groups.map((g) => (
                                <option key={g} value={g} />
                            ))}
                        </datalist>
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="f-help">Help text</Label>
                        <Input
                            id="f-help"
                            value={help}
                            maxLength={200}
                            onChange={(e) => setHelp(e.target.value)}
                            placeholder="Shown on hover on the contact record"
                        />
                    </div>
                    <label className="flex items-center justify-between gap-3">
                        <span>
                            <b className="block font-semibold">Required</b>
                            <span className="text-muted-foreground">An empty value shows as Missing. It never blocks saving.</span>
                        </span>
                        <Switch checked={required} onCheckedChange={setRequired} />
                    </label>
                    <label className="flex items-center justify-between gap-3">
                        <span>
                            <b className="block font-semibold">Show in Inbox</b>
                            <span className="text-muted-foreground">In the chat panel, in field order: the first 6, then Show more.</span>
                        </span>
                        <Switch checked={inbox} onCheckedChange={setInbox} />
                    </label>
                </div>
                <div className="flex gap-2 border-t px-5 py-3">
                    {!isNew && (
                        <Button variant="ghost" className="mr-auto text-bad" onClick={() => void remove()}>
                            Delete
                        </Button>
                    )}
                    <Button variant="outline" className={isNew ? 'ml-auto' : ''} onClick={onClose}>
                        Cancel
                    </Button>
                    <Button onClick={() => void save()} disabled={busy || !name.trim()}>
                        {busy ? 'Saving…' : 'Save'}
                    </Button>
                </div>
            </SheetContent>
        </Sheet>
    );
}

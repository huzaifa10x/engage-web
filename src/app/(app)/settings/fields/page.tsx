'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';

import { useSession } from '@/components/app/session';
import { typeLabel } from '@/components/contacts/contact-field-dialog';
import { LastChangedLine } from '@/components/settings/last-changed';
import { dropTarget, Grip, SetPage } from '@/components/settings/set-ui';
import { Button } from '@/components/ui/button';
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
    // The new order while it saves, so a dragged row doesn't jump back.
    const [order, setOrder] = useState<string[] | null>(null);
    const fields = [...(info.data?.data ?? [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const refresh = () => void qc.invalidateQueries({ queryKey: keys.contactFields });

    if (!can(P.SettingsManage)) return <p className="text-muted-foreground">Only Owners and Admins manage contact fields.</p>;
    if (!info.data) return <Skeleton className="h-96" />;

    const list = order ? order.map((id) => fields.find((f) => f.id === id)).filter((f): f is ContactField => !!f) : fields;
    const total = info.data.meta.contacts;
    const inInbox = list.filter((f) => f.show_in_inbox).length;
    const reorder = async (from: number, to: number) => {
        if (to < 0 || to >= list.length) return;
        const ids = list.map((f) => f.id);
        const [x] = ids.splice(from, 1);
        ids.splice(to, 0, x!);
        setOrder(ids);
        try {
            await reorderContactFields(ids);
            await qc.invalidateQueries({ queryKey: keys.contactFields });
        } catch (e) {
            toast.error(errorMessage(e));
        } finally {
            setOrder(null);
        }
    };
    const toggleInbox = async (f: ContactField, on: boolean) => {
        try {
            await updateContactField(f.id, { label: f.label, show_in_inbox: on });
            refresh();
            toast.success(`${f.label} ${on ? 'now shows' : 'no longer shows'} in the Inbox panel.`);
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };
    const th = 'px-3 py-2.5 text-[11px] font-semibold tracking-[0.06em] uppercase';

    return (
        <SetPage
            title="Contact fields"
            description={
                <>
                    Extra details you keep about each customer. Agents fill them in on the contact record; the ones you choose also show in the Inbox.
                    <LastChangedLine last={info.data.meta.last_changed} />
                </>
            }
            actions={<Button onClick={() => setEditing('new')}>+ Add field</Button>}
        >
            <div className="overflow-x-auto rounded-[10px] border bg-card">
                <table className="w-full min-w-[720px] text-[13.5px]">
                    <thead className="border-b text-left text-muted-foreground">
                        <tr>
                            <th className="w-10" />
                            <th className={th}>Field</th>
                            <th className={th}>Type</th>
                            <th className={th}>Group</th>
                            <th className={th}>Required</th>
                            <th className={th}>Show in Inbox</th>
                            <th className={th}>Contacts with a value</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        {list.length === 0 && (
                            <tr>
                                <td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">
                                    No fields yet. Add the details you ask every customer, like their preferred car or pickup area.
                                </td>
                            </tr>
                        )}
                        {list.map((f, i) => (
                            <tr
                                key={f.id}
                                className="cursor-pointer hover:bg-muted/40 data-[over]:bg-[#f3fadf]"
                                onClick={() => setEditing(f)}
                                {...dropTarget(i, (from, to) => void reorder(from, to))}
                            >
                                <td className="py-2.5 pl-3" onClick={(e) => e.stopPropagation()}>
                                    <Grip index={i} label={f.label} onMove={(from, to) => void reorder(from, to)} />
                                </td>
                                <td className="px-3 py-2.5">
                                    <b className="font-semibold">{f.label}</b>
                                    {f.help && <span className="block text-[12.5px] text-muted-foreground">{f.help}</span>}
                                </td>
                                <td className="px-3 py-2.5">
                                    {label(f.type)}
                                    {(f.type === 'select' || f.type === 'multi_select') && (
                                        <span className="text-muted-foreground"> · {(f.options ?? []).length} options</span>
                                    )}
                                </td>
                                <td className="px-3 py-2.5">{f.group ?? <span className="text-muted-foreground">—</span>}</td>
                                <td className="px-3 py-2.5">{f.required ? 'Yes' : <span className="text-muted-foreground">No</span>}</td>
                                <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                                    <Switch
                                        checked={!!f.show_in_inbox}
                                        onCheckedChange={(v) => void toggleInbox(f, v)}
                                        aria-label={`Show ${f.label} in Inbox`}
                                    />
                                </td>
                                <td className="px-3 py-2.5 text-muted-foreground tabular-nums">
                                    {f.contacts ?? 0}
                                    {total !== undefined ? ` of ${total}` : ''}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <p className="text-[12.5px] text-muted-foreground">
                Click a field to edit it. Drag ⋮⋮ to change the order on contact records and in the Inbox. {inInbox} field{inInbox === 1 ? ' is' : 's are'}{' '}
                shown in the Inbox: the first 6 are visible, the rest under “Show more”.
            </p>
            <FieldPanel
                field={editing}
                types={ORDER.filter((t) => info.data.meta.types.includes(t))}
                groups={[...new Set(fields.map((f) => f.group).filter((g): g is string => !!g))]}
                total={total}
                onClose={() => setEditing(null)}
                onSaved={refresh}
            />
        </SetPage>
    );
}

function FieldPanel({
    field,
    types,
    groups,
    total,
    onClose,
    onSaved,
}: {
    field: ContactField | 'new' | null;
    types: ContactFieldType[];
    groups: string[];
    total?: number;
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
    const [newGroup, setNewGroup] = useState(false);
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
        setGroup(f?.group ?? groups[0] ?? '');
        setNewGroup(false);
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
            <SheetContent className="sm:max-w-md" hideClose>
                <SheetHeader className="flex-row items-start justify-between gap-3 border-b px-5 pt-5 pb-3">
                    <div className="grid gap-0.5">
                        <SheetTitle className="text-[16px]">{isNew ? 'New field' : 'Edit field'}</SheetTitle>
                        <SheetDescription>
                            {isNew ? 'Added to every contact record' : `${f?.contacts ?? 0}${total !== undefined ? ` of ${total}` : ''} contacts have a value`}
                        </SheetDescription>
                    </div>
                    <Button size="sm" variant="outline" onClick={onClose}>
                        Close
                    </Button>
                </SheetHeader>
                <div className="grid flex-1 content-start gap-3 overflow-y-auto px-5 py-4 text-[13px]">
                    <div className="grid gap-1.5">
                        <Label htmlFor="f-name">Field name</Label>
                        <Input id="f-name" autoFocus value={name} maxLength={60} placeholder="For example: Budget" onChange={(e) => setName(e.target.value)} />
                    </div>
                    <div className="grid gap-1.5">
                        <Label>Type</Label>
                        <Select value={type} onValueChange={(v) => setType(v as ContactFieldType)} disabled={!isNew}>
                            <SelectTrigger aria-label="Type" className="disabled:bg-muted">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {(isNew ? types : [type]).map((t) => (
                                    <SelectItem key={t} value={t}>
                                        {label(t)}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <p className="text-[12.5px] text-muted-foreground">
                        {isNew
                            ? 'Dropdown and Yes / No fields can be used in contact filters and segments.'
                            : 'The type can’t change after a field is saved, so existing values stay valid.'}
                    </p>
                    {choices && (
                        <div className="grid gap-1.5">
                            <Label htmlFor="f-options">Options, one per line</Label>
                            <textarea
                                id="f-options"
                                value={options}
                                onChange={(e) => setOptions(e.target.value)}
                                rows={6}
                                className="rounded-md border bg-transparent px-2 py-1.5 text-[16px] sm:text-[13.5px]"
                            />
                            <span className="text-[12.5px] text-muted-foreground">Removing an option clears it from contacts that use it.</span>
                        </div>
                    )}
                    <div className="grid gap-1.5">
                        <Label>Group</Label>
                        <Select
                            value={newGroup ? '__new' : group}
                            onValueChange={(v) => {
                                setNewGroup(v === '__new');
                                setGroup(v === '__new' ? '' : v);
                            }}
                        >
                            <SelectTrigger aria-label="Group">
                                <SelectValue placeholder="Choose a group" />
                            </SelectTrigger>
                            <SelectContent>
                                {groups.map((g) => (
                                    <SelectItem key={g} value={g}>
                                        {g}
                                    </SelectItem>
                                ))}
                                <SelectItem value="__new">New group…</SelectItem>
                            </SelectContent>
                        </Select>
                        {newGroup && (
                            <Input
                                value={group}
                                maxLength={60}
                                autoFocus
                                aria-label="New group name"
                                onChange={(e) => setGroup(e.target.value)}
                                placeholder="Group name, for example Preferences"
                            />
                        )}
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="f-help">Help text (optional)</Label>
                        <Input
                            id="f-help"
                            value={help}
                            maxLength={200}
                            onChange={(e) => setHelp(e.target.value)}
                            placeholder="Shown to agents when they hover the field"
                        />
                    </div>
                    <label className="flex items-center gap-2">
                        <input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} className="size-4 accent-foreground" />
                        Required: mark contacts where it’s empty as Missing
                    </label>
                    <label className="flex items-center gap-2">
                        <input type="checkbox" checked={inbox} onChange={(e) => setInbox(e.target.checked)} className="size-4 accent-foreground" />
                        Show in Inbox
                    </label>
                    <div className="mt-1 flex gap-2">
                        {!isNew && (
                            <Button variant="outline" size="sm" className="text-bad" onClick={() => void remove()}>
                                Delete field
                            </Button>
                        )}
                        <span className="flex-1" />
                        <Button variant="outline" size="sm" onClick={onClose}>
                            Cancel
                        </Button>
                        <Button size="sm" onClick={() => void save()} disabled={busy || !name.trim() || (newGroup && !group.trim())}>
                            {busy ? 'Saving…' : isNew ? 'Add field' : 'Save'}
                        </Button>
                    </div>
                </div>
            </SheetContent>
        </Sheet>
    );
}

'use client';

import { useEffect, useState } from 'react';

import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { fmtPhone } from '@/lib/inbox';
import { useContacts } from '@/lib/queries';
import type { Contact } from '@/lib/types';

import { Btn, field } from './ui';

/** "New deal: choose a contact" / "Add follow-up: choose a contact" (prototype), with search. */
export function ContactPicker({
    title,
    open,
    onOpenChange,
    onPick,
}: {
    title: string;
    open: boolean;
    onOpenChange: (o: boolean) => void;
    onPick: (c: Contact) => void;
}) {
    const [search, setSearch] = useState('');
    const [q, setQ] = useState('');
    const [picked, setPicked] = useState<Contact | null>(null);
    useEffect(() => {
        const t = setTimeout(() => setQ(search.trim()), 200);
        return () => clearTimeout(t);
    }, [search]);
    const rows = useContacts({ q: q || undefined, sort: 'name' }).data?.pages.flatMap((p) => p.data) ?? [];

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                </DialogHeader>
                <input
                    autoFocus
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search name or number"
                    aria-label="Search contacts"
                    className={field}
                />
                <div className="max-h-72 overflow-y-auto rounded-md border" role="listbox" aria-label="Contacts">
                    {rows.length === 0 && <p className="p-3 text-[13px] text-muted-foreground">No contacts found.</p>}
                    {rows.slice(0, 50).map((c) => (
                        <button
                            key={c.id}
                            type="button"
                            role="option"
                            aria-selected={picked?.id === c.id}
                            onClick={() => setPicked(c)}
                            onDoubleClick={() => onPick(c)}
                            className={`flex w-full items-center justify-between gap-2 border-b border-line-2 px-3 py-2 text-left text-[13px] last:border-b-0 hover:bg-background ${picked?.id === c.id ? 'bg-brand-50' : ''}`}
                        >
                            <b className="font-semibold">{c.display_name}</b>
                            <span className="text-[12px] text-muted-foreground">{c.phone ? fmtPhone(c.phone) : c.email}</span>
                        </button>
                    ))}
                </div>
                <div className="flex justify-end gap-2">
                    <Btn onClick={() => onOpenChange(false)}>Cancel</Btn>
                    <Btn primary disabled={!picked} onClick={() => picked && onPick(picked)}>
                        Next
                    </Btn>
                </div>
            </DialogContent>
        </Dialog>
    );
}

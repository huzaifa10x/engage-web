'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { toast } from 'sonner';

import { PageHeader } from '@/components/app/page-header';
import { useSession } from '@/components/app/session';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { api, errorMessage } from '@/lib/api';
import { fmtPhone } from '@/lib/inbox';
import { P } from '@/lib/permissions';

type ContactCard = { id: string; name: string | null; phone: string | null; email: string | null; created_at: string | null };
/** phone_conflict: a WhatsApp username customer shared a phone that already belongs to a different contact. */
const REASON: Record<Review['reason'], string> = {
    invalid_number: 'Number can’t be converted',
    possible_duplicate: 'Might be the same person',
    phone_conflict: 'Same phone, different WhatsApp user: a manager should check',
};

type Review = {
    id: string;
    reason: 'invalid_number' | 'possible_duplicate' | 'phone_conflict';
    detail: string | null;
    contact: ContactCard;
    other: ContactCard | null;
};

/**
 * Contacts to review, opened from Settings › Data (handoff VI.1, VIII.2). The phone clean-up merges
 * exact duplicates by itself; what it couldn't be sure of waits here: a number that can't be
 * converted to international format, or two contacts that look like the same person.
 */
export default function ContactsToReviewPage() {
    const { can } = useSession();
    const qc = useQueryClient();
    const reviews = useQuery({
        queryKey: ['contacts', 'reviews'],
        queryFn: () => api<{ data: Review[] }>('contacts/reviews').then((r) => r.data),
        enabled: can(P.SettingsManage),
    });
    const act = async (r: Review, how: 'merge' | 'keep') => {
        try {
            await api(`contacts/reviews/${r.id}/${how}`, { method: 'POST' });
            toast.success(how === 'merge' ? 'Merged into the older contact, with their chats, deals and history' : 'Kept as it is');
            void qc.invalidateQueries({ queryKey: ['contacts'] });
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };
    if (!can(P.SettingsManage)) return <p className="text-muted-foreground">Only Owners and Admins review contacts.</p>;
    const person = (c: ContactCard) => (
        <Link href={`/contacts/${c.id}`} className="block min-w-0 rounded-md border px-3 py-2 hover:bg-muted/50">
            <b className="block truncate font-semibold">{c.name ?? 'No name'}</b>
            <span className="block truncate text-muted-foreground">
                {c.phone ? fmtPhone(c.phone) : 'No number'}
                {c.email ? ` · ${c.email}` : ''}
            </span>
        </Link>
    );

    return (
        <div className="mx-auto grid max-w-3xl gap-4 pb-16">
            <PageHeader
                title="Contacts to review"
                description="One number, one customer. Exact duplicates were merged automatically; these need a person to decide. Merging keeps the older contact and moves chats, deals, follow-ups, notes, tags and history."
            />
            {!reviews.data ? (
                <Skeleton className="h-48" />
            ) : reviews.data.length === 0 ? (
                <Card className="p-8 text-center text-[13px] text-muted-foreground">Nothing to review. Every contact has one valid number.</Card>
            ) : (
                <ul className="grid gap-3">
                    {reviews.data.map((r) => (
                        <li key={r.id}>
                            <Card className="gap-3 p-4 text-[13px]">
                                <b className="font-semibold">{REASON[r.reason] ?? 'Might be the same person'}</b>
                                {r.detail && <span className="-mt-2 text-muted-foreground">{r.detail}</span>}
                                <div className={r.other ? 'grid gap-2 sm:grid-cols-2' : ''}>
                                    {person(r.contact)}
                                    {r.other && person(r.other)}
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {r.other && <Button onClick={() => void act(r, 'merge')}>Merge them</Button>}
                                    <Button variant="outline" onClick={() => void act(r, 'keep')}>
                                        {r.other ? 'Not the same person' : 'Keep as it is'}
                                    </Button>
                                    {!r.other && (
                                        <Button variant="ghost" asChild>
                                            <Link href={`/contacts/${r.contact.id}`}>Fix the number</Link>
                                        </Button>
                                    )}
                                </div>
                            </Card>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

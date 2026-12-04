'use client';

import { useParams, useRouter } from 'next/navigation';

import { Forbidden } from '@/components/app/page-header';
import { useSession } from '@/components/app/session';
import { FullRecord } from '@/components/contacts/contact-record';
import { ContactScreen } from '@/components/crm/contact-screen';
import { usePhone } from '@/components/mobile/kit';
import { Skeleton } from '@/components/ui/skeleton';
import { P } from '@/lib/permissions';
import { useContact } from '@/lib/queries';

/** A contact's record: the prototype's two-column record on a computer, the phone record unchanged. */
export default function ContactRecordPage() {
    const { id } = useParams<{ id: string }>();
    const router = useRouter();
    const { can } = useSession();
    const phone = usePhone();
    const contact = useContact(id ?? null);

    if (!can(P.ContactsView)) return <Forbidden />;
    if (contact.isError) return <p className="p-8 text-center text-sm text-muted-foreground">This contact was not found, or it was deleted.</p>;
    if (!contact.data)
        return (
            <div className="grid gap-3">
                <Skeleton className="h-32" />
                <Skeleton className="h-80" />
            </div>
        );

    return phone ? <FullRecord contact={contact.data} onReview={(other) => router.push(`/contacts/${other}`)} /> : <ContactScreen contact={contact.data} />;
}

'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';

import { Forbidden } from '@/components/app/page-header';
import { useSession } from '@/components/app/session';
import { ContactsScreen } from '@/components/crm/contacts-screen';
import { usePhone } from '@/components/mobile/kit';
import { MobileContacts } from '@/components/mobile/mobile-contacts';
import { P } from '@/lib/permissions';

/** Contacts & CRM › Contacts. Old links: ?tab=deals → Pipeline, ?tab=sync → Settings › CRM sync. */
function ContactsArea() {
    const { can } = useSession();
    const params = useSearchParams();
    const router = useRouter();
    const phone = usePhone();
    const tab = params.get('tab') ?? (params.get('view') === 'pipeline' ? 'deals' : null);
    const moved = tab === 'deals' ? '/pipeline' : tab === 'sync' ? '/settings/crm-sync' : null;
    useEffect(() => {
        if (moved) router.replace(moved);
    }, [moved, router]);
    if (moved) return null;
    if (!can(P.ContactsView)) return <Forbidden />;
    if (phone) return <MobileContacts view="people" />;

    return <ContactsScreen />;
}

export default function ContactsPage() {
    return (
        <Suspense>
            <ContactsArea />
        </Suspense>
    );
}

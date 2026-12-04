'use client';

import { Forbidden } from '@/components/app/page-header';
import { useSession } from '@/components/app/session';
import { PipelineScreen } from '@/components/crm/pipeline-screen';
import { usePhone } from '@/components/mobile/kit';
import { MobileContacts } from '@/components/mobile/mobile-contacts';
import { P } from '@/lib/permissions';

/** Contacts & CRM › Pipeline: the board on a computer, the phone's Pipeline view unchanged. */
export default function PipelinePage() {
    const { can } = useSession();
    const phone = usePhone();
    if (!can(P.ContactsView)) return <Forbidden />;

    return phone ? <MobileContacts view="pipeline" /> : <PipelineScreen />;
}

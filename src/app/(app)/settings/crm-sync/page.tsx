'use client';

import { Forbidden, PageHeader } from '@/components/app/page-header';
import { useSession } from '@/components/app/session';
import { CrmSyncTab } from '@/components/contacts/crm-sync-tab';
import { P } from '@/lib/permissions';

/** CRM sync with HubSpot, opened from Integrations (was Contacts › Fields & sync). */
export default function CrmSyncPage() {
    const { can } = useSession();
    if (!can(P.ContactsView)) return <Forbidden />;

    return (
        <>
            <PageHeader title="CRM sync" description="Keep contacts and deals in step with HubSpot, and choose which fields travel each way." />
            <CrmSyncTab />
        </>
    );
}

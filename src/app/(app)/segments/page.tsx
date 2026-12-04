'use client';

import { Forbidden } from '@/components/app/page-header';
import { useSession } from '@/components/app/session';
import { SegmentsScreen } from '@/components/crm/segments-screen';
import { P } from '@/lib/permissions';

export default function SegmentsPage() {
    const { can } = useSession();
    if (!can(P.ContactsView)) return <Forbidden />;

    return <SegmentsScreen />;
}

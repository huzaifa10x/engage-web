'use client';

import { useParams, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

import { Forbidden } from '@/components/app/page-header';
import { useSession } from '@/components/app/session';
import { SegmentScreen } from '@/components/crm/segments-screen';
import { P } from '@/lib/permissions';

function Segment() {
    const { id } = useParams<{ id: string }>();
    const params = useSearchParams();
    const { can } = useSession();
    if (!can(P.ContactsView)) return <Forbidden />;

    return <SegmentScreen key={`${id}-${params.get('edit')}`} id={id} editing={params.get('edit') === '1' && can(P.ContactsUpdate)} />;
}

export default function SegmentPage() {
    return (
        <Suspense>
            <Segment />
        </Suspense>
    );
}

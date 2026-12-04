'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

import { Forbidden } from '@/components/app/page-header';
import { useSession } from '@/components/app/session';
import { SegmentBuilder } from '@/components/crm/segments-screen';
import { P } from '@/lib/permissions';
import type { SegmentRule } from '@/lib/types';

/** New segment, optionally prefilled from the Contacts filters or a suggestion (?name=, ?rules=). */
function NewSegment() {
    const params = useSearchParams();
    const { can } = useSession();
    if (!can(P.ContactsUpdate)) return <Forbidden />;
    let rules: SegmentRule[] = [];
    try {
        const parsed: unknown = JSON.parse(params.get('rules') ?? '[]');
        if (Array.isArray(parsed)) rules = parsed.filter((r): r is SegmentRule => !!r && typeof r === 'object' && typeof (r as SegmentRule).field === 'string');
    } catch {
        rules = [];
    }

    return <SegmentBuilder initial={{ name: params.get('name') ?? '', rules }} />;
}

export default function NewSegmentPage() {
    return (
        <Suspense>
            <NewSegment />
        </Suspense>
    );
}

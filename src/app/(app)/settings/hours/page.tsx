'use client';

import { PageHeader } from '@/components/app/page-header';
import { useSession } from '@/components/app/session';
import { AfterHoursCard, BusinessHoursCard, CheckTimeCard } from '@/components/settings/inbox-cards';
import { LastChangedLine } from '@/components/settings/last-changed';
import { ReplyPromiseCard } from '@/components/settings/reply-promise-card';
import { P } from '@/lib/permissions';
import { useInboxSettings } from '@/lib/queries';

/**
 * Settings › Inbox › Business hours (handoff II.5): weekly hours with breaks, per-number hours,
 * holidays and special hours, the away message, what happens to new chats while closed, the alert
 * person, and Check a time. UAE time. Owners and Admins only.
 */
export default function BusinessHoursPage() {
    const { can } = useSession();
    const settings = useInboxSettings();
    const manage = can(P.SettingsManage);

    return (
        <div className="mx-auto grid max-w-4xl gap-4 pb-16">
            <PageHeader
                title="Business hours"
                description={
                    <>
                        While you’re closed, customers get one away message, new chats wait until opening and go out oldest first, and chats whose window closes
                        before you open are flagged. Reply-time reports count opening hours only.
                        <LastChangedLine last={settings.data?.last_changed} />
                    </>
                }
            />
            <BusinessHoursCard canManage={manage} />
            <AfterHoursCard canManage={manage} />
            <CheckTimeCard />
            <ReplyPromiseCard canManage={manage} />
        </div>
    );
}

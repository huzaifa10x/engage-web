'use client';

import Link from 'next/link';

import { useContactFunnel, useCrmSync, useEnquiryBoard } from '@/lib/queries';
import { cn } from '@/lib/utils';

export type CrmTab = 'contacts' | 'deals' | 'sync';

/** Contacts & CRM: the header with its three tabs, around whichever tab (or a full record) is open. */
export function CrmShell({ tab, children }: { tab: CrmTab; children: React.ReactNode }) {
    const funnel = useContactFunnel();
    const board = useEnquiryBoard({});
    const sync = useCrmSync();
    const provider = sync.data?.provider ?? 'none';
    const tabs: [CrmTab, string, number | null, string][] = [
        ['contacts', 'Contacts', funnel.data?.all ?? null, '/contacts'],
        ['deals', 'Deals pipeline', board.data?.stats.open_count ?? null, '/contacts?tab=deals'],
        ['sync', 'Fields & sync', null, '/contacts?tab=sync'],
    ];

    return (
        <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b bg-card px-6 pt-4">
                <div className="pb-2">
                    <h1 className="text-[17px] font-semibold tracking-tight">
                        {tab === 'deals' ? 'Pipeline' : tab === 'sync' ? 'Fields & sync' : 'Contacts'}
                        {tabs.find(([k]) => k === tab)?.[2] != null && (
                            <span className="ml-2 text-[13px] font-normal text-muted-foreground tabular-nums">{tabs.find(([k]) => k === tab)?.[2]}</span>
                        )}
                    </h1>
                    <span className="text-[12px] text-muted-foreground">
                        Same records as the Team Inbox · {provider === 'none' ? 'No CRM connected' : 'HubSpot connected'}
                    </span>
                </div>
                {/* Contacts and Pipeline are in the Contacts & CRM submenu (handoff VII.1): no tabs on the page. */}
                <nav className="flex items-center gap-3 pb-2 text-[13px]" aria-label="Contacts & CRM">
                    {tabs
                        .filter(([k]) => k !== tab && k === 'sync')
                        .map(([k, l, , href]) => (
                            <Link key={k} href={href} scroll={false} className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                                {l}
                            </Link>
                        ))}
                    {tab === 'sync' && (
                        <Link href="/contacts" scroll={false} className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                            Back to Contacts
                        </Link>
                    )}
                </nav>
            </div>
            <div className="min-h-0 min-w-0 flex-1 px-4 pt-4 pb-16 sm:px-6">{children}</div>
        </div>
    );
}
